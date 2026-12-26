import { notFound, readDocument, sendDocument } from '../vendors/document-download.js';

const ID = /^[a-f0-9]{24}$/i;

// Only the agent's own case, and only while it is assigned: access to documents ends when the
// report is sent (decisions 129, 136 and 137).
export async function downloadForAgent(req, res) {
  const { applicationId, documentId } = req.params;
  if (!ID.test(applicationId) || !ID.test(documentId)) return notFound(res);

  const result = await readDocument({
    actor: req.auth.user,
    applicationFilter: {
      _id: applicationId,
      assignedAgentId: req.auth.user._id,
      status: 'assigned',
      submittedAt: { $ne: null },
    },
    documentId,
    ip: req.ip,
  });
  sendDocument(res, result);
}