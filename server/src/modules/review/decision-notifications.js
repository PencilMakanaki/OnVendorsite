import { getEmailProvider } from '../../providers/email/index.js';

export const APPLICATION_APPROVED_SUBJECT = 'Your OnVendorsite vendor application was approved';
export const APPLICATION_CHANGES_SUBJECT = 'Changes are needed on your OnVendorsite vendor application';
export const APPLICATION_REJECTED_SUBJECT = 'Your OnVendorsite vendor application was not approved';

// The message is written by a reviewer for the applicant, so it is the one stored text these
// emails quote (decision 134).
export async function sendApplicationDecisionEmail({ to, firstName, decision, message }) {
  const emails = {
    approve: {
      subject: APPLICATION_APPROVED_SUBJECT,
      text:
        `Hello ${firstName},\n\n` +
        `Your vendor application has been approved. You can now log in to the vendor portal and ` +
        `set up your store.\n\n` +
        `OnVendorsite`,
    },
    request_changes: {
      subject: APPLICATION_CHANGES_SUBJECT,
      text:
        `Hello ${firstName},\n\n` +
        `Our team reviewed your vendor application and needs some changes before it can go ahead:\n\n` +
        `${message}\n\n` +
        `Log in to your vendor account to update your application and send it again. ` +
        `You only need to change what is asked.\n\n` +
        `OnVendorsite`,
    },
    reject: {
      subject: APPLICATION_REJECTED_SUBJECT,
      text:
        `Hello ${firstName},\n\n` +
        `We are not able to approve your vendor application at this time:\n\n` +
        `${message}\n\n` +
        `You can start a new application at any time.\n\n` +
        `OnVendorsite`,
    },
  };

  const email = emails[decision];
  await getEmailProvider().send({ to, subject: email.subject, text: email.text });
}