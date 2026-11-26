import { getEmailProvider } from '../../providers/email/index.js';

export const REGISTRATION_NOTICE_SUBJECT = 'Someone tried to register with your email address';

export async function sendVerificationCodeEmail({ to, firstName, code, validMinutes }) {
  await getEmailProvider().send({
    to,
    subject: 'Your OnVendorsite verification code',
    text:
      `Hello ${firstName},\n\n` +
      `Your OnVendorsite verification code is ${code}.\n` +
      `It expires in ${validMinutes} minutes. Do not share it with anyone.\n\n` +
      `If you did not create an account, you can ignore this email.\n\n` +
      `OnVendorsite`,
  });
}

export async function sendRegistrationNoticeEmail({ to, firstName }) {
  await getEmailProvider().send({
    to,
    subject: REGISTRATION_NOTICE_SUBJECT,
    text:
      `Hello ${firstName},\n\n` +
      `Someone tried to create an OnVendorsite account using this email address. ` +
      `You already have an account, so nothing was changed.\n\n` +
      `If this was you, log in or reset your password. If it was not you, ` +
      `you can ignore this email.\n\n` +
      `OnVendorsite`,
  });
}