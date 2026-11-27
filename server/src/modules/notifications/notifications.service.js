import { getEmailProvider } from '../../providers/email/index.js';

export const REGISTRATION_NOTICE_SUBJECT = 'Someone tried to register with your email address';
export const FAILED_LOGIN_ALERT_SUBJECT = 'Failed login attempts on your OnVendorsite account';
export const PASSWORD_RESET_SUBJECT = 'Your OnVendorsite password reset code';
export const PASSWORD_CHANGED_SUBJECT = 'Your OnVendorsite password was changed';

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

export async function sendFailedLoginAlertEmail({ to, firstName }) {
  await getEmailProvider().send({
    to,
    subject: FAILED_LOGIN_ALERT_SUBJECT,
    text:
      `Hello ${firstName},\n\n` +
      `There have been several failed attempts to log in to your OnVendorsite account. ` +
      `Nobody gained access, and further attempts are being delayed automatically.\n\n` +
      `If this was you, wait a little and try again. If it was not you, you do not ` +
      `need to do anything right now, but consider choosing a new password.\n\n` +
      `OnVendorsite`,
  });
}

export async function sendPasswordResetCodeEmail({ to, firstName, code, validMinutes }) {
  await getEmailProvider().send({
    to,
    subject: PASSWORD_RESET_SUBJECT,
    text:
      `Hello ${firstName},\n\n` +
      `Your OnVendorsite password reset code is ${code}.\n` +
      `It expires in ${validMinutes} minutes. Do not share it with anyone.\n\n` +
      `If you did not ask to reset your password, you can ignore this email. ` +
      `Your password has not been changed.\n\n` +
      `OnVendorsite`,
  });
}

export async function sendPasswordChangedEmail({ to, firstName }) {
  await getEmailProvider().send({
    to,
    subject: PASSWORD_CHANGED_SUBJECT,
    text:
      `Hello ${firstName},\n\n` +
      `The password for your OnVendorsite account was just changed, and you were ` +
      `logged out on all your devices.\n\n` +
      `If this was you, no action is needed. If it was not you, reset your password ` +
      `again straight away.\n\n` +
      `OnVendorsite`,
  });
}