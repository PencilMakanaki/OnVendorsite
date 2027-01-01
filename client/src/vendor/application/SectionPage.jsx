import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import Page from '../../components/Page.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import { splitServerError, toSummary } from '../../features/account/form-helpers.js';
import { useUnsavedWarning } from '../../hooks/useUnsavedWarning.js';
import LoadProblem from './LoadProblem.jsx';
import SavedNote from './SavedNote.jsx';
import { LIST_PATH, pathAfter, sectionPath, sectionTitle } from './sections.js';
import { useApplication } from './useApplication.js';

function SectionForm({ api, section, application, extra, form, onClosed, children }) {
  const navigate = useNavigate();
  const [initial] = useState(() => form.toValues(application));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [saving, setSaving] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  useUnsavedWarning(JSON.stringify(values) !== JSON.stringify(initial));

  const setValue = (id, value) => setValues((current) => ({ ...current, [id]: value }));

  function showProblems(found, message = '') {
    setErrors(found);
    setGeneral(message);
    setFocusSignal((n) => n + 1);
  }

  async function save(destination) {
    if (saving) return;
    setGeneral('');

    const found = form.problems(values);
    if (Object.keys(found).length > 0) {
      showProblems(found);
      return;
    }

    setErrors({});
    setSaving(true);
    const result = await api.post(`/vendor${sectionPath(section)}`, form.toBody(values));
    setSaving(false);

    if (result.ok) {
      navigate(destination, { state: { saved: section } });
      return;
    }
    if (['NOT_EDITABLE', 'NO_APPLICATION'].includes(result.error?.code)) {
      onClosed();
      return;
    }
    const split = splitServerError(result.error, form.fields);
    showProblems(split.fields, split.general);
  }

  function handleSubmit(event) {
    event.preventDefault();
    save(pathAfter(section));
  }

  // What every field on the page needs, tied together by its id.
  const field = (id) => ({
    id,
    value: values[id],
    error: errors[id],
    onChange: (event) => setValue(id, event.target.value),
  });

  return (
    <>
      <ErrorSummary errors={toSummary(errors, form.fields)} focusSignal={focusSignal} />
      {general && (
        <Alert key={focusSignal} variant="error">
          {general}
        </Alert>
      )}
      <p>
        You can save this page before it is finished. Everything that is not marked optional is
        needed before you can send your application.
      </p>
      <form noValidate onSubmit={handleSubmit}>
        {children({ field, setValue, application, extra })}
        <div className="form-actions">
          <Button type="submit" busy={saving}>
            Save and continue
          </Button>
          <Button variant="secondary" busy={saving} onClick={() => save(LIST_PATH)}>
            Save and come back later
          </Button>
        </div>
        <p role="status" className="visually-hidden">
          {saving ? 'Saving…' : ''}
        </p>
      </form>
    </>
  );
}

// "form" is { fields, toValues, problems, toBody, loadExtra } for one section. The form appears only
// after the saved details have loaded, because saving a half-loaded form would clear them.
export default function SectionPage({ api, section, form, children }) {
  const { loading, failure, recovered, application, extra, reload } = useApplication(
    api,
    form.loadExtra
  );
  const [closed, setClosed] = useState(0);
  const location = useLocation();
  const loaded = !loading && failure === null;
  const editable = loaded && Boolean(application?.canEdit) && closed === 0;

  return (
    <Page title={sectionTitle(section)} focusSignal={recovered + closed}>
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
            ? 'This application cannot be changed right now.'
            : 'You have not started an application. You can start one from the home page.'}
        </p>
      )}
      {editable && (
        <SectionForm
          api={api}
          section={section}
          application={application}
          extra={extra}
          form={form}
          onClosed={() => setClosed((n) => n + 1)}
        >
          {children}
        </SectionForm>
      )}
    </Page>
  );
}
