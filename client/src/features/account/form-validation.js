const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PASSWORD_LIMITS = { min: 10, max: 128 };

export const REGISTER_FIELD_ORDER = [
  'firstName',
  'lastName',
  'email',
  'phone',
  'password',
  'passwordConfirmation',
  'acceptTerms',
  'acceptPrivacy',
];

export const VERIFY_FIELD_ORDER = ['email', 'code'];

// Each function returns a message, or an empty string when the value is fine.
export function emailProblem(value) {
  const email = value.trim();
  if (!email) return 'Enter your email address';
  if (!EMAIL_PATTERN.test(email)) {
    return 'Enter an email address in the right format, like name@example.com';
  }
  return '';
}

export function phoneProblem(value) {
  const cleaned = value
    .trim()
    .replace(/[\s\-().]/g, '')
    .replace(/^\+2340/, '+234');
  if (!cleaned) return 'Enter your phone number';
  if (/^0\d{10}$/.test(cleaned) || /^\+[1-9]\d{6,14}$/.test(cleaned)) return '';
  return 'Enter a Nigerian number like 08031234567, or a number that starts with + and the country code';
}

export function passwordProblem(value) {
  if (!value) return 'Enter a password';
  // Count characters the way the server does, after normalising the text.
  const length = [...value.normalize('NFKC')].length;
  if (length < PASSWORD_LIMITS.min) {
    return `Your password must be at least ${PASSWORD_LIMITS.min} characters`;
  }
  if (length > PASSWORD_LIMITS.max) {
    return `Your password must be at most ${PASSWORD_LIMITS.max} characters`;
  }
  return '';
}

export function validateRegistration(values) {
  const errors = {};
  const set = (id, message) => {
    if (message) errors[id] = message;
  };

  set('firstName', values.firstName.trim() ? '' : 'Enter your first name');
  set('lastName', values.lastName.trim() ? '' : 'Enter your last name');
  set('email', emailProblem(values.email));
  set('phone', phoneProblem(values.phone));
  set('password', passwordProblem(values.password));

  if (!values.passwordConfirmation) {
    errors.passwordConfirmation = 'Confirm your password';
  } else if (values.passwordConfirmation !== values.password) {
    errors.passwordConfirmation = 'The passwords do not match';
  }

  set(
    'acceptTerms',
    values.acceptTerms ? '' : 'You must accept the Terms and Conditions to create an account'
  );
  set(
    'acceptPrivacy',
    values.acceptPrivacy ? '' : 'You must accept the Privacy Policy to create an account'
  );
  return errors;
}

export function validateVerification({ email, code }) {
  const errors = {};
  const emailMessage = emailProblem(email);
  if (emailMessage) errors.email = emailMessage;
  if (!/^\d{6}$/.test(code.replace(/\s/g, ''))) {
    errors.code = 'Enter the 6-digit code from your email';
  }
  return errors;
}