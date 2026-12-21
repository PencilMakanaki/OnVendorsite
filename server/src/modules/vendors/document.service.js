import mongoose from 'mongoose';
import { Application } from './application.model.js';
import { VendorDocument } from './document.model.js';
import { recordAudit } from '../audit/audit.service.js';
import { getDocumentVault } from '../../providers/storage/index.js';
import { newStorageKey } from '../../providers/storage/local-vault.js';
import { detectFileFormat, hashContent } from './file-type.js';
import { CONTENT_TYPES, DOCUMENT_KINDS, KIND_NAMES, slotsFor } from './document.constants.js';
import { EDITABLE_STATUSES } from './application.constants.js';

// Removes encrypted files from the vault. A failure is logged and never stops the request:
// it leaves an encrypted orphan file that a cleanup job will one day remove (decision 113).
async function discard(storageKeys, reason) {
  const vault = getDocumentVault();
  for (const storageKey of storageKeys) {
    try {
      await vault.delete(storageKey);
    } catch (error) {
      console.error(
        `An encrypted file could not be deleted from the vault (${reason}, ${storageKey}):`,
        error.message
      );
    }
  }
}

// A real write to the application, so a submit running at the same moment conflicts with it
// and one of them is retried (decision 117).
async function stillEditable(application, session) {
  const result = await Application.updateOne(
    {
      _id: application._id,
      vendorId: application.vendorId,
      live: true,
      status: { $in: EDITABLE_STATUSES },
    },
    { $set: { updatedAt: new Date() } },
    { session }
  );
  return result.matchedCount === 1;
}

const toView = (document) => ({
  id: String(document._id),
  kind: document.kind,
  label: DOCUMENT_KINDS[document.kind].label,
  format: document.format,
  contentType: document.contentType,
  size: document.size,
  uploadedAt: document.createdAt,
});

function buildListing(documents) {
  const ordered = [...documents].sort(
    (a, b) => KIND_NAMES.indexOf(a.kind) - KIND_NAMES.indexOf(b.kind) || a.slot.localeCompare(b.slot)
  );
  return {
    documents: ordered.map(toView),
    requirements: KIND_NAMES.map((kind) => ({
      kind,
      label: DOCUMENT_KINDS[kind].label,
      formats: [...DOCUMENT_KINDS[kind].formats],
      max: DOCUMENT_KINDS[kind].max,
      required: DOCUMENT_KINDS[kind].required,
      uploaded: ordered.filter((document) => document.kind === kind).length,
    })),
  };
}

export async function listDocuments(applicationId) {
  if (!applicationId) return buildListing([]);
  return buildListing(await VendorDocument.find({ applicationId }));
}

// The live application, or else the most recent one (decision 117).
export async function findApplicationForDocuments(vendorId) {
  const live = await Application.findOne({ vendorId, live: true }).select('_id vendorId status');
  if (live) return live;
  return Application.findOne({ vendorId }).sort({ createdAt: -1 }).select('_id vendorId status');
}

// Returns { status: 'ok', document } or 'invalid_file', 'wrong_format', 'too_many',
// 'not_editable' or 'busy'.
export async function uploadDocument({ vendor, application, kind, buffer, ip }) {
  const rule = DOCUMENT_KINDS[kind];
  const format = detectFileFormat(buffer);
  if (!format) return { status: 'invalid_file' };
  if (!rule.formats.includes(format)) return { status: 'wrong_format' };

  // The encrypted file goes in first. It is deleted again if anything below fails.
  const storageKey = newStorageKey();
  await getDocumentVault().put(storageKey, buffer);

  const session = await mongoose.startSession();
  let outcome;
  let replacedKeys = [];
  try {
    await session.withTransaction(async () => {
      // This function can run again after a conflict, so it starts from a clean slate.
      outcome = { status: 'ok' };
      replacedKeys = [];

      if (!(await stillEditable(application, session))) {
        outcome = { status: 'not_editable' };
        return;
      }

      const existing = await VendorDocument.find(
        { applicationId: application._id, kind },
        null,
        { session }
      );

      let slot;
      let replaced = null;
      if (rule.max === 1) {
        slot = kind;
        replaced = existing[0] ?? null;
      } else {
        const taken = new Set(existing.map((document) => document.slot));
        slot = slotsFor(kind).find((candidate) => !taken.has(candidate));
        if (!slot) {
          outcome = { status: 'too_many' };
          return;
        }
      }

      if (replaced) {
        await VendorDocument.deleteOne({ _id: replaced._id }, { session });
        replacedKeys.push(replaced.storageKey);
        await recordAudit({
          actor: vendor,
          action: 'document.deleted',
          targetType: 'document',
          targetId: replaced._id,
          details: { kind, reason: 'replaced' },
          ip,
          session,
        });
      }

      const [created] = await VendorDocument.create(
        [
          {
            applicationId: application._id,
            vendorId: application.vendorId,
            kind,
            slot,
            format,
            contentType: CONTENT_TYPES[format],
            size: buffer.length,
            contentHash: hashContent(buffer),
            storageKey,
          },
        ],
        { session }
      );
      await recordAudit({
        actor: vendor,
        action: 'document.uploaded',
        targetType: 'document',
        targetId: created._id,
        details: { kind, format, size: buffer.length },
        ip,
        session,
      });
      outcome = { status: 'ok', document: created };
    });
  } catch (error) {
    await discard([storageKey], 'upload failed');
    if (error?.code === 11000) return { status: 'busy' };
    throw error;
  } finally {
    await session.endSession();
  }

  if (outcome.status !== 'ok') {
    await discard([storageKey], 'upload refused');
    return outcome;
  }
  await discard(replacedKeys, 'replaced file');
  return outcome;
}

// Returns { status: 'ok' | 'not_found' | 'not_editable' }. The document must belong to the
// signed-in vendor's own application (decision 113).
export async function removeDocument({ vendor, application, documentId, ip }) {
  const session = await mongoose.startSession();
  let outcome;
  let storageKey = null;
  try {
    await session.withTransaction(async () => {
      outcome = { status: 'ok' };
      storageKey = null;

      if (!(await stillEditable(application, session))) {
        outcome = { status: 'not_editable' };
        return;
      }

      const document = await VendorDocument.findOne(
        { _id: documentId, applicationId: application._id, vendorId: application.vendorId },
        null,
        { session }
      );
      if (!document) {
        outcome = { status: 'not_found' };
        return;
      }

      await VendorDocument.deleteOne({ _id: document._id }, { session });
      storageKey = document.storageKey;
      await recordAudit({
        actor: vendor,
        action: 'document.deleted',
        targetType: 'document',
        targetId: document._id,
        details: { kind: document.kind, reason: 'removed' },
        ip,
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  if (outcome.status === 'ok') await discard([storageKey], 'removed file');
  return outcome;
}