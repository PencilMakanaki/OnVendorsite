import express from 'express';
import { failure } from '../../utils/api-response.js';
import { Application } from './application.model.js';
import { EDITABLE_STATUSES } from './application.constants.js';
import { DOCUMENT_KINDS, MAX_FILE_BYTES } from './document.constants.js';
import {
  findApplicationForDocuments,
  listDocuments,
  removeDocument,
  uploadDocument,
} from './document.service.js';

const parseRaw = express.raw({ type: 'application/octet-stream', limit: MAX_FILE_BYTES });

function formatList(formats) {
  const names = formats.map((format) => format.toUpperCase());
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`;
}

export function requireKnownKind(req, res, next) {
  if (!Object.hasOwn(DOCUMENT_KINDS, req.params.kind)) {
    return res.status(404).json(failure('UNKNOWN_KIND', 'That is not a kind of document we accept.'));
  }
  next();
}

// Runs before the file is read, so a refused request never costs us the upload (decision 117).
export async function loadEditableApplication(req, res, next) {
  const application = await Application.findOne({ vendorId: req.auth.user._id, live: true }).select(
    '_id vendorId status'
  );
  if (!application) {
    return res.status(404).json(failure('NO_APPLICATION', 'Start an application first.'));
  }
  if (!EDITABLE_STATUSES.includes(application.status)) {
    return res.status(409).json(failure('NOT_EDITABLE', 'This application cannot be changed right now.'));
  }
  req.application = application;
  next();
}

export function readFileBody(req, res, next) {
  const type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/octet-stream') {
    return res
      .status(415)
      .json(
        failure(
          'UNSUPPORTED_MEDIA_TYPE',
          'Send the file itself as the request body, with content type application/octet-stream.'
        )
      );
  }

  parseRaw(req, res, (error) => {
    if (!error) return next();
    if (error.type === 'entity.too.large' || error.status === 413) {
      const megabytes = MAX_FILE_BYTES / (1024 * 1024);
      return res.status(413).json(failure('PAYLOAD_TOO_LARGE', `A file can be at most ${megabytes} MB.`));
    }
    return res.status(400).json(failure('INVALID_REQUEST', 'The file could not be read. Please try again.'));
  });
}

export async function listDocumentsHandler(req, res) {
  const application = await findApplicationForDocuments(req.auth.user._id);
  const listing = await listDocuments(application?._id);
  res.status(200).json({ success: true, data: listing });
}

export async function upload(req, res) {
  const { kind } = req.params;
  const rule = DOCUMENT_KINDS[kind];
  const result = await uploadDocument({
    vendor: req.auth.user,
    application: req.application,
    kind,
    buffer: req.body,
    ip: req.ip,
  });

  const refusals = {
    invalid_file: [400, 'INVALID_FILE', 'We could not recognise that file. Upload a JPEG, PNG or PDF.'],
    wrong_format: [400, 'FORMAT_NOT_ALLOWED', `${rule.label} must be a ${formatList(rule.formats)} file.`],
    too_many: [
      409,
      'TOO_MANY_FILES',
      `You have already uploaded the most files allowed for ${rule.label.toLowerCase()}. Remove one first.`,
    ],
    not_editable: [409, 'NOT_EDITABLE', 'This application cannot be changed right now.'],
    busy: [409, 'UPLOAD_CONFLICT', 'Another upload was in progress. Please try again.'],
  };
  const refusal = refusals[result.status];
  if (refusal) return res.status(refusal[0]).json(failure(refusal[1], refusal[2]));

  const listing = await listDocuments(req.application._id);
  const document = listing.documents.find((item) => item.id === String(result.document._id));
  res.status(201).json({ success: true, data: { document, ...listing } });
}

export async function remove(req, res) {
  const documentId = /^[a-f0-9]{24}$/i.test(req.params.documentId) ? req.params.documentId : null;
  const result = documentId
    ? await removeDocument({
        vendor: req.auth.user,
        application: req.application,
        documentId,
        ip: req.ip,
      })
    : { status: 'not_found' };

  if (result.status === 'not_found') {
    return res.status(404).json(failure('NOT_FOUND', 'That document was not found.'));
  }
  if (result.status === 'not_editable') {
    return res.status(409).json(failure('NOT_EDITABLE', 'This application cannot be changed right now.'));
  }
  res.status(200).json({ success: true, data: await listDocuments(req.application._id) });
}