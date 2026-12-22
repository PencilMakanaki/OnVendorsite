import { getEmailProvider } from '../../providers/email/index.js';

export const APPLICATION_SUBMITTED_SUBJECT = 'We received your OnVendorsite vendor application';
export const APPLICATION_WITHDRAWN_SUBJECT = 'Your OnVendorsite vendor application was withdrawn';

export async function sendApplicationSubmittedEmail({ to, firstName }) {
  await getEmailProvider().send({
    to,
    subject: APPLICATION_SUBMITTED_SUBJECT,
    text:
      `Hello ${firstName},\n\n` +
      `We have received your vendor application, and our team will now review it. ` +
      `The review can include contacting your guarantors and visiting your business.\n\n` +
      `You cannot change the application while it is being reviewed. You can withdraw it ` +
      `until an agent has been assigned. We will keep you updated by email.\n\n` +
      `OnVendorsite`,
  });
}

export async function sendApplicationWithdrawnEmail({ to, firstName }) {
  await getEmailProvider().send({
    to,
    subject: APPLICATION_WITHDRAWN_SUBJECT,
    text:
      `Hello ${firstName},\n\n` +
      `Your vendor application was withdrawn. You can start a new application at any time.\n\n` +
      `If you did not do this, please reset your password.\n\n` +
      `OnVendorsite`,
  });
}