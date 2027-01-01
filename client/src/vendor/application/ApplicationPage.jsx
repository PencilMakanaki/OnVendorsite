import { Link, useLocation } from 'react-router';
import Alert from '../../components/Alert.jsx';
import Page from '../../components/Page.jsx';
import LoadProblem from './LoadProblem.jsx';
import SavedNote from './SavedNote.jsx';
import TeamMessage from './TeamMessage.jsx';
import { canWithdraw, describeChange, describeStatus } from './application-status.js';
import { formatTime, loadDocuments, requiredProgress } from './documents.js';
import { SECTIONS, SEND_PATH, WITHDRAW_PATH, hasDetails, sectionPath } from './sections.js';
import { useApplication } from './useApplication.js';

// The file list and the history. With no application at all there is simply no history.
async function loadDetails(api) {
  const [listing, history] = await Promise.all([
    loadDocuments(api),
    api.get('/vendor/application/history'),
  ]);
  const none = history.error?.code === 'NO_APPLICATION';
  if (!listing.ok) return listing;
  if (!history.ok && !none) return history;
  return { ok: true, data: { listing: listing.data, history: none ? [] : history.data.history } };
}

// Shown once after sending or withdrawing, and only while the status still agrees.
function DoneNote({ done, status }) {
  if (done === 'sent' && status === 'awaiting_assignment') {
    return <Alert variant="success">Application sent.</Alert>;
  }
  if (done === 'withdrawn' && status === 'withdrawn') {
    return <Alert variant="success">Application withdrawn.</Alert>;
  }
  return null;
}

function progress(key, application, listing) {
  if (key === 'documents') return requiredProgress(listing);
  return hasDetails(application[key]) ? 'Details saved' : 'Not started';
}

function SectionList({ application, listing }) {
  return (
    <>
      <h2>Sections</h2>
      <ul className="section-list">
        {SECTIONS.map(({ key, title }) => (
          <li key={key}>
            <Link to={sectionPath(key)}>{title}</Link>
            {': '}
            {progress(key, application, listing)}
          </li>
        ))}
      </ul>
      <h2>When you are ready</h2>
      <p>
        <Link to={SEND_PATH}>Check and send</Link>
      </p>
    </>
  );
}

function History({ history }) {
  if (history.length === 0) return null;
  return (
    <>
      <h2>History</h2>
      <ol className="section-list">
        {history.map((change, index) => (
          <li key={`${change.at}-${index}`}>
            {describeChange(change)}: {formatTime(change.at)}
          </li>
        ))}
      </ol>
    </>
  );
}

export default function ApplicationPage({ api }) {
  const { loading, failure, recovered, application, extra, reload } = useApplication(
    api,
    loadDetails
  );
  const location = useLocation();
  const loaded = !loading && failure === null;

  return (
    <Page title="Your application" focusSignal={recovered}>
      <SavedNote section={location.state?.saved} />
      {loaded && <DoneNote done={location.state?.done} status={application?.status} />}
      <div role="status">
        {loading && <p>Loading your application…</p>}
        {loaded && <p>{describeStatus(application)}</p>}
      </div>
      <LoadProblem failure={failure} loading={loading} onRetry={reload}>
        We could not load your application. Please try again.
      </LoadProblem>
      {loaded && (
        <>
          <TeamMessage application={application} />
          {application?.canEdit && (
            <SectionList application={application} listing={extra.listing} />
          )}
          <History history={extra.history} />
          {canWithdraw(application) && (
            <p>
              <Link to={WITHDRAW_PATH}>Withdraw this application</Link>
            </p>
          )}
          {!application?.canEdit && (
            <p>
              <Link to="/">Go to the home page</Link>
            </p>
          )}
        </>
      )}
    </Page>
  );
}
