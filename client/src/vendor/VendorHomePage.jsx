import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import Page from '../components/Page.jsx';
import Alert from '../components/Alert.jsx';
import Button from '../components/Button.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const NO_APPLICATION =
  'You have not started an application. The application form is not available yet.';
const UNKNOWN_STATUS = 'We cannot show your status right now.';

// Approval is described honestly: stores come in Phase 7 (decision 146).
const STATUS_TEXT = new Map([
  ['draft', 'Your application is started but not sent.'],
  [
    'awaiting_assignment',
    'We have received your application. It is waiting to be given to an agent.',
  ],
  ['assigned', 'An agent is checking your details.'],
  ['report_received', 'The agent has sent a report. We are reviewing it.'],
  ['changes_requested', 'We need some changes before we can decide.'],
  ['approved', 'Your application is approved. Setting up a store is not available yet.'],
  ['rejected', 'Your application was not approved.'],
  ['withdrawn', 'You withdrew this application.'],
]);
const STATUSES_WITH_MESSAGE = ['changes_requested', 'rejected'];

function describe(application) {
  if (!application) return NO_APPLICATION;
  return STATUS_TEXT.get(application.status) ?? UNKNOWN_STATUS;
}

function ApplicationStatus({ api }) {
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failedAttempt, setFailedAttempt] = useState(null);
  const [application, setApplication] = useState(null);
  const headingRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    api.get('/vendor/application').then((result) => {
      if (cancelled) return;
      setLoading(false);
      if (!result.ok) {
        setFailedAttempt(attempt);
        return;
      }
      // The "Try again" button is about to go away, so focus must not be lost with it.
      if (attempt > 0) headingRef.current?.focus();
      setFailedAttempt(null);
      setApplication(result.data.application);
    });

    return () => {
      cancelled = true;
    };
  }, [api, attempt]);

  function tryAgain() {
    setLoading(true);
    setAttempt((n) => n + 1);
  }

  const failed = failedAttempt !== null;
  let statusText = '';
  if (loading) statusText = 'Loading your application status…';
  else if (!failed) statusText = describe(application);

  const message =
    !loading && !failed && STATUSES_WITH_MESSAGE.includes(application?.status)
      ? application.decision?.message
      : null;

  return (
    <section aria-labelledby="application-heading">
      <h2 id="application-heading" ref={headingRef} tabIndex={-1}>
        Your application
      </h2>
      {/* Always present, so screen readers announce the change from loading to the status. */}
      <div role="status">{statusText && <p>{statusText}</p>}</div>
      {message && (
        <>
          <h3>Message from our team</h3>
          <p className="long-message">{message}</p>
        </>
      )}
      {failed && (
        <>
          {/* A new key makes a repeated failure be announced again. */}
          <Alert key={failedAttempt} variant="error">
            We could not load your application status. Please try again.
          </Alert>
          <Button busy={loading} onClick={tryAgain}>
            Try again
          </Button>
        </>
      )}
    </section>
  );
}

function Introduction() {
  return (
    <>
      <p>
        This is where businesses apply to sell on OnVendorsite, a marketplace for many vendors across
        Nigeria.
      </p>
      <p>
        To begin, <Link to="/register">create a vendor account</Link>. If you already have one,{' '}
        <Link to="/login">log in to see your application</Link>.
      </p>
    </>
  );
}

export default function VendorHomePage({ api }) {
  const { status, user } = useAuth();

  return (
    <Page title="OnVendorsite for vendors" documentTitle="Vendor home">
      {status === 'loading' && (
        <div role="status">
          <p>Loading…</p>
        </div>
      )}
      {status === 'signedOut' && <Introduction />}
      {status === 'pendingMfa' && (
        <p>
          You have not finished logging in.{' '}
          <Link to="/login/verify">Enter your verification code</Link>.
        </p>
      )}
      {status === 'signedIn' && (
        <>
          <p>Hello {user.firstName}.</p>
          <ApplicationStatus api={api} />
        </>
      )}
    </Page>
  );
}
