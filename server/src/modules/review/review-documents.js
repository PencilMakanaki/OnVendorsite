import { notFound, readDocument, sendDocument } from '../vendors/document-download.js';

const ID = /^[a-f0-9]{24}$/i;

export async function downloadForReviewer(req, res) {
  const { applicationId, documentId } = req.params;
  if (!ID.test(applicationId) || !ID.test(documentId)) return notFound(res);

  const result = await readDocument({
    actor: req.auth.user,
    applicationFilter: { _id: applicationId, submittedAt: { $ne: null } },
    documentId,
    ip: req.ip,
  });
  sendDocument(res, result);
}