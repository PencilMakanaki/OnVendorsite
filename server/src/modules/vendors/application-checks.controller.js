import { failure } from '../../utils/api-response.js';
import { User } from '../users/user.model.js';
import { VendorDocument } from './document.model.js';
import { findCurrentApplication } from './application.service.js';
import { runChecks } from './application.checks.js';

// Read-only: shows the applicant what is still missing (decision 118).
export async function checksHandler(req, res) {
  const vendorId = req.auth.user._id;
  const application = await findCurrentApplication(vendorId);
  if (!application) {
    return res.status(404).json(failure('NO_APPLICATION', 'Start an application first.'));
  }

  const [vendor, documents] = await Promise.all([
    User.findById(vendorId).select('firstName lastName phone'),
    VendorDocument.find({ applicationId: application._id }),
  ]);
  const result = await runChecks({ application, vendor, documents });
  res.status(200).json({ success: true, data: result });
}