import { useState } from 'react';
import { useNavigate } from 'react-router';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import { splitServerError, toSummary } from '../../features/account/form-helpers.js';
import { useUnsavedWarning } from '../../hooks/useUnsavedWarning.js';
import SectionFrame from './SectionFrame.jsx';
import { LIST_PATH, pathAfter, sectionPath } from './sections.js';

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

// "form" is { fields, toValues, problems, toBody, loadExtra } for one section.
export default function SectionPage({ api, section, form, children }) {
  return (
    <SectionFrame api={api} section={section} loadExtra={form.loadExtra}>
      {({ application, extra, close }) => (
        <SectionForm
          api={api}
          section={section}
          application={application}
          extra={extra}
          form={form}
          onClosed={close}
        >
          {children}
        </SectionForm>
      )}
    </SectionFrame>
  );
}
