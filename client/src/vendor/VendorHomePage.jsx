import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import Page from '../components/Page.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import LoadProblem from './application/LoadProblem.jsx';
import StartApplication from './application/StartApplication.jsx';
import TeamMessage from './application/TeamMessage.jsx';
import { canStart, describeStatus } from './application/application-status.js';
import { LIST_PATH } from './application/sections.js';
import { useApplication } from './application/useApplication.js';
import StoreSummary from './store/StoreSummary.jsx';

function NextStep({ api, application }) {
  if (canStart(application)) return <StartApplication api={api} again={Boolean(application)} />;
  let text = 'See your application';
  if (application.status === 'changes_requested') text = 'Make the changes';
  else if (application.canEdit) text = 'Continue your application';
  return (
    <p>
      <Link to={LIST_PATH}>{text}</Link>
    </p>
  );
}

function ApplicationStatus({ api, loading, failure, recovered, application, reload }) {
  const headingRef = useRef(null);
  const loaded = !loading && failure === null;

  // The "Try again" button has just gone away, so focus must not be lost with it.
  useEffect(() => {
    if (recovered > 0) headingRef.current?.focus();
  }, [recovered]);

  return (
    <section aria-labelledby="application-heading">
      <h2 id="application-heading" ref={headingRef} tabIndex={-1}>
        Your application
      </h2>
      {/* Always present, so screen readers announce the change from loading to the status. */}
      <div role="status">
        {loading && <p>Loading your application status…</p>}
        {loaded && <p>{describeStatus(application)}</p>}
      </div>
      <LoadProblem failure={failure} loading={loading} onRetry={reload}>
        We could not load your application status. Please try again.
      </LoadProblem>
      {loaded && (
        <>
          <TeamMessage application={application} />
          <NextStep api={api} application={application} />
        </>
      )}
    </section>
  );
}

// An approved vendor's store comes first. Everyone else sees only the application (decision 155).
function Dashboard({ api }) {
  const state = useApplication(api);
  return (
    <>
      {state.application?.status === 'approved' && <StoreSummary api={api} />}
      <ApplicationStatus api={api} {...state} />
    </>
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
          <Dashboard api={api} />
        </>
      )}
    </Page>
  );
}
