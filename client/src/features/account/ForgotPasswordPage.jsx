import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import Page from '../../components/Page.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import TextField from '../../components/TextField.jsx';
import { api as defaultApi } from '../../services/api.js';
import { emailProblem } from './form-validation.js';
import { splitServerError, toSummary } from './form-helpers.js';

const FIELD_ORDER = ['email'];

export default function ForgotPasswordPage({ api = defaultApi }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);

  function showProblems(found, message = '') {
    setErrors(found);
    setGeneral(message);
    setFocusSignal((n) => n + 1);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setGeneral('');

    const problem = emailProblem(email);
    if (problem) {
      showProblems({ email: problem });
      return;
    }

    setErrors({});
    setSubmitting(true);
    const result = await api.post(
      '/auth/forgot-password',
      { email: email.trim() },
      { authenticated: false }
    );
    setSubmitting(false);

    if (result.ok) {
      // The email travels in memory, not in the web address.
      navigate('/reset-password', { state: { email: email.trim(), justRequested: true } });
      return;
    }

    const split = splitServerError(result.error, FIELD_ORDER);
    showProblems(split.fields, split.general);
  }

  return (
    <Page title="Forgot your password?" documentTitle="Forgot password">
      <ErrorSummary errors={toSummary(errors, FIELD_ORDER)} focusSignal={focusSignal} />
      {general && <Alert variant="error">{general}</Alert>}
      <p>
        Enter the email address you used to create your account. If it belongs to an account, we
        will send you a code to choose a new password.
      </p>
      <form noValidate onSubmit={handleSubmit}>
        <TextField
          id="email"
          label="Email address"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
        />
        <div className="form-actions">
          <Button type="submit" busy={submitting}>
            Send reset code
          </Button>
        </div>
        <p role="status" className="visually-hidden">
          {submitting ? 'Sending…' : ''}
        </p>
      </form>
      <p>
        <Link to="/login">Back to log in</Link>
      </p>
    </Page>
  );
}