import { emailProblem, passwordProblem } from './form-validation.js';

export const RESET_FIELD_ORDER = ['email', 'code', 'password', 'passwordConfirmation'];

// Returns { fieldId: message } for every problem, or {} when the form is fine.
export function validateReset(values) {
  const errors = {};

  const emailMessage = emailProblem(values.email);
  if (emailMessage) errors.email = emailMessage;

  if (!/^\d{8}$/.test(values.code.replace(/\s/g, ''))) {
    errors.code = 'Enter the 8-digit code from your email';
  }

  const passwordMessage = passwordProblem(values.password);
  if (passwordMessage) errors.password = passwordMessage;

  if (!values.passwordConfirmation) {
    errors.passwordConfirmation = 'Confirm your new password';
  } else if (values.passwordConfirmation !== values.password) {
    errors.passwordConfirmation = 'The passwords do not match';
  }
  return errors;
}