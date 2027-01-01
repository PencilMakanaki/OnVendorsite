import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import Page from '../../components/Page.jsx';
import LoadProblem from './LoadProblem.jsx';
import SavedNote from './SavedNote.jsx';
import { LIST_PATH, sectionTitle } from './sections.js';
import { useApplication } from './useApplication.js';

// Everything the section pages share. The contents appear only after the saved details have
// loaded, because saving a half-loaded form would clear them. "children" gets the application,
// the extra data, close() for when the server says it can no longer be changed, and startOver()
// for when the page can no longer be sure what is saved. "allowed" and "refusal" say when the
// contents may be used, and what to say otherwise.
export default function SectionFrame({
  api,
  section,
  title = sectionTitle(section),
  loadExtra,
  allowed = (application) => application.canEdit,
  refusal = () => 'This application cannot be changed right now.',
  children,
}) {
  const { loading, failure, recovered, application, extra, reload } = useApplication(api, loadExtra);
  const [closed, setClosed] = useState(false);
  const [moved, setMoved] = useState(0);
  const location = useLocation();
  const loaded = !loading && failure === null;
  const editable = loaded && Boolean(application) && allowed(application) && !closed;

  // A problem on the sending page links to its field. That wins over the heading, once.
  const wantedField = useRef(location.state?.field);
  useEffect(() => {
    if (!editable || typeof wantedField.current !== 'string') return;
    document.getElementById(wantedField.current)?.focus();
    wantedField.current = null;
  }, [editable]);

  // Both take away whatever had focus, so focus goes to the page heading.
  function close() {
    setClosed(true);
    setMoved((n) => n + 1);
  }
  function startOver() {
    setMoved((n) => n + 1);
    reload();
  }

  return (
    <Page title={title} focusSignal={recovered + moved}>
      <p>
        <Link to={LIST_PATH}>Back to your application</Link>
      </p>
      <SavedNote section={location.state?.saved} />
      <div role="status">{loading && <p>Loading your details…</p>}</div>
      <LoadProblem failure={failure} loading={loading} onRetry={reload}>
        We could not load your details. Please try again.
      </LoadProblem>
      {loaded && !editable && (
        <p>
          {application
            ? refusal(application)
            : 'You have not started an application. You can start one from the home page.'}
        </p>
      )}
      {editable && children({ application, extra, close, startOver })}
    </Page>
  );
}
