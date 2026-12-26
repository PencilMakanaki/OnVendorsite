import { Application } from './application.model.js';
import { VendorDocument } from './document.model.js';
import { getDocumentVault } from '../../providers/storage/index.js';
import { recordAudit } from '../audit/audit.service.js';
import { failure } from '../../utils/api-response.js';

const EXTENSIONS = Object.freeze({ jpeg: 'jpg', png: 'png', pdf: 'pdf' });

// One answer for every case that is not reachable, whatever the reason (decision 136).
export const notFound = (res) =>
  res.status(404).json(failure('NOT_FOUND', 'That document was not found.'));

// "applicationFilter" decides which applications this person may reach, so each portal passes
// its own rule. The file is read first, the audit record is written second, and the bytes are
// returned only if both worked (decision 136).
export async function readDocument({ actor, applicationFilter, documentId, ip }) {
  const application = await Application.findOne(applicationFilter).select('_id');
  if (!application) return { status: 'not_found' };

  const document = await VendorDocument.findOne({ _id: documentId, applicationId: application._id });
  if (!document) return { status: 'not_found' };

  let bytes;
  try {
    bytes = await getDocumentVault().get(document.storageKey);
  } catch (error) {
    console.error(
      `A document could not be read from the vault (document ${document._id}, ${error.code ?? 'error'}):`,
      error.message
    );
    return { status: 'unavailable' };
  }

  await recordAudit({
    actor,
    action: 'document.viewed',
    targetType: 'document',
    targetId: document._id,
    details: {
      kind: document.kind,
      format: document.format,
      size: document.size,
      applicationId: String(application._id),
    },
    ip,
  });

  return { status: 'ok', bytes, document };
}

export function sendDocument(res, result) {
  if (result.status === 'not_found') return notFound(res);
  if (result.status === 'unavailable') {
    return res
      .status(500)
      .json(failure('DOCUMENT_UNAVAILABLE', 'That document cannot be opened right now.'));
  }

  const { bytes, document } = result;
  res.status(200);
  res.set({
    'Content-Type': document.contentType,
    'Content-Disposition': `attachment; filename="${document.kind}-${document._id}.${EXTENSIONS[document.format]}"`,
    'Content-Length': String(bytes.length),
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
    'Cache-Control': 'no-store',
  });
  res.end(bytes);
}