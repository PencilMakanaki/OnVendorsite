import { Link, useLocation } from 'react-router';
import Page from '../../components/Page.jsx';
import LoadProblem from './LoadProblem.jsx';
import SavedNote from './SavedNote.jsx';
import TeamMessage from './TeamMessage.jsx';
import { loadDocuments, requiredProgress } from './documents.js';
import { describeStatus } from './application-status.js';
import { SECTIONS, hasDetails, sectionPath } from './sections.js';
import { useApplication } from './useApplication.js';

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
      <p>You cannot send your application yet. What you save here will be kept.</p>
    </>
  );
}

export default function ApplicationPage({ api }) {
  const { loading, failure, recovered, application, extra, reload } = useApplication(
    api,
    loadDocuments
  );
  const location = useLocation();
  const loaded = !loading && failure === null;

  return (
    <Page title="Your application" focusSignal={recovered}>
      <SavedNote section={location.state?.saved} />
      <div role="status">
        {loading && <p>Loading your application…</p>}
        {loaded && <p>{describeStatus(application)}</p>}
      </div>
      <LoadProblem failure={failure} loading={loading} onRetry={reload}>
        We could not load your application. Please try again.
      </LoadProblem>
      {loaded && <TeamMessage application={application} />}
      {loaded && application?.canEdit && (
        <SectionList application={application} listing={extra} />
      )}
      {loaded && !application?.canEdit && (
        <p>
          <Link to="/">Go to the home page</Link>
        </p>
      )}
    </Page>
  );
}
