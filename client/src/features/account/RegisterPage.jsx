import { useState } from 'react';
import { useNavigate } from 'react-router';
import Page from '../../components/Page.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import Checkbox from '../../components/Checkbox.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import TextField from '../../components/TextField.jsx';
import { api as defaultApi } from '../../services/api.js';
import { REGISTER_FIELD_ORDER, validateRegistration } from './form-validation.js';
import { splitServerError, toSummary } from './form-helpers.js';

const EMPTY = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  password: '',
  passwordConfirmation: '',
  acceptTerms: false,
  acceptPrivacy: false,
};

// A link in a label opens in a new tab, so the person does not lose what they typed.
function NewTabLink({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  );
}

export default function RegisterPage({
  api = defaultApi,
  registerPath = '/auth/register',
  title = 'Create your account',
  documentTitle = 'Create account',
}) {
  const navigate = useNavigate();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);

  const setField = (name) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setValues((current) => ({ ...current, [name]: value }));
  };

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setGeneral('');

    const found = validateRegistration(values);
    if (Object.keys(found).length > 0) {
      setErrors(found);
      setFocusSignal((n) => n + 1);
      return;
    }

    setErrors({});
    setSubmitting(true);
    const result = await api.post(
      registerPath,
      {
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        email: values.email.trim(),
        phone: values.phone.trim(),
        password: values.password,
        passwordConfirmation: values.passwordConfirmation,
        acceptTerms: values.acceptTerms,
        acceptPrivacy: values.acceptPrivacy,
      },
      { authenticated: false }
    );
    setSubmitting(false);

    if (result.ok) {
      // The email travels in memory, not in the web address.
      navigate('/verify-email', { state: { email: values.email.trim(), justRegistered: true } });
      return;
    }

    const { fields, general: message } = splitServerError(result.error, REGISTER_FIELD_ORDER);
    setErrors(fields);
    setGeneral(message);
    setFocusSignal((n) => n + 1);
  }

  const passwordType = showPassword ? 'text' : 'password';

  return (
    <Page title={title} documentTitle={documentTitle}>
      <ErrorSummary errors={toSummary(errors, REGISTER_FIELD_ORDER)} focusSignal={focusSignal} />
      {general && <Alert variant="error">{general}</Alert>}
      <p>Every field is required.</p>
      <form noValidate onSubmit={handleSubmit}>
        <TextField
          id="firstName"
          label="First name"
          autoComplete="given-name"
          value={values.firstName}
          onChange={setField('firstName')}
          error={errors.firstName}
        />
        <TextField
          id="lastName"
          label="Last name"
          autoComplete="family-name"
          value={values.lastName}
          onChange={setField('lastName')}
          error={errors.lastName}
        />
        <TextField
          id="email"
          label="Email address"
          type="email"
          autoComplete="email"
          hint="We will send a verification code to this address."
          value={values.email}
          onChange={setField('email')}
          error={errors.email}
        />
        <TextField
          id="phone"
          label="Phone number"
          type="tel"
          autoComplete="tel"
          hint="For example 08031234567."
          value={values.phone}
          onChange={setField('phone')}
          error={errors.phone}
        />
        <TextField
          id="password"
          label="Password"
          type={passwordType}
          autoComplete="new-password"
          hint="At least 10 characters. A short phrase works well."
          value={values.password}
          onChange={setField('password')}
          error={errors.password}
        />
        <TextField
          id="passwordConfirmation"
          label="Confirm password"
          type={passwordType}
          autoComplete="new-password"
          value={values.passwordConfirmation}
          onChange={setField('passwordConfirmation')}
          error={errors.passwordConfirmation}
        />
        <Checkbox
          id="showPassword"
          label="Show passwords"
          checked={showPassword}
          onChange={(event) => setShowPassword(event.target.checked)}
        />
        <Checkbox
          id="acceptTerms"
          label={
            <>
              I accept the <NewTabLink href="/terms">Terms and Conditions</NewTabLink>
            </>
          }
          checked={values.acceptTerms}
          onChange={setField('acceptTerms')}
          error={errors.acceptTerms}
        />
        <Checkbox
          id="acceptPrivacy"
          label={
            <>
              I accept the <NewTabLink href="/privacy">Privacy Policy</NewTabLink>
            </>
          }
          checked={values.acceptPrivacy}
          onChange={setField('acceptPrivacy')}
          error={errors.acceptPrivacy}
        />
        <div className="form-actions">
          <Button type="submit" busy={submitting}>
            Create account
          </Button>
        </div>
        <p role="status" className="visually-hidden">
          {submitting ? 'Creating your account…' : ''}
        </p>
      </form>
    </Page>
  );
}