import { getEmailProvider } from '../../providers/email/index.js';

export const APPLICATION_ASSIGNED_SUBJECT = 'A vendor application was assigned to you on OnVendorsite';
export const APPLICATION_UNDER_REVIEW_SUBJECT = 'Your OnVendorsite vendor application is being reviewed';

// Neither email repeats anything from the application (decision 124).
export async function sendApplicationAssignedEmail({ to, firstName }) {
  await getEmailProvider().send({
    to,
    subject: APPLICATION_ASSIGNED_SUBJECT,
    text:
      `Hello ${firstName},\n\n` +
      `A vendor application has been assigned to you for review. ` +
      `Please log in to your agent account to see the details.\n\n` +
      `OnVendorsite`,
  });
}

export async function sendApplicationUnderReviewEmail({ to, firstName }) {
  await getEmailProvider().send({
    to,
    subject: APPLICATION_UNDER_REVIEW_SUBJECT,
    text:
      `Hello ${firstName},\n\n` +
      `An agent has been assigned to your vendor application, and the review has started. ` +
      `We will email you when there is a decision, or if we need anything more from you.\n\n` +
      `OnVendorsite`,
  });
}