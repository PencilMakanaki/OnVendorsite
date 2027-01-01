import { useState } from 'react';
import { Link } from 'react-router';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import Page from '../../components/Page.jsx';
import TextAreaField from '../../components/TextAreaField.jsx';
import { splitServerError, toSummary } from '../../features/account/form-helpers.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useUnsavedWarning } from '../../hooks/useUnsavedWarning.js';
import LoadProblem from '../application/LoadProblem.jsx';
import { MEDIA_PATH } from '../media/media.js';
import PictureChoice from './PictureChoice.jsx';
import {
  LIMITS,
  STORE_FIELDS,
  SUSPENDED_TEXT,
  loadStore,
  storeProblems,
  storeStatus,
  storeValues,
} from './store-form.js';

const CLOSED = ['NO_STORE', 'STORE_SUSPENDED', 'STORE_NOT_ACTIVE'];

function LockedDetails({ store }) {
  return (
    <section aria-labelledby="locked-heading">
      <h2 id="locked-heading">Details you cannot change</h2>
      <p>
        The name and category were approved with your application. The web address name stays the same
        so that links to your store keep working.
      </p>
      <dl className="fact-list">
        <dt>Store name</dt>
        <dd>{store.name}</dd>
        <dt>Category</dt>
        <dd>{store.categoryName ?? 'Not available'}</dd>
        <dt>Web address name</dt>
        <dd>{store.slug}</dd>
        <dt>Status</dt>
        <dd>{storeStatus(store)}</dd>
      </dl>
    </section>
  );
}

function ProfileForm({ api, store, onClosed }) {
  const [saved, setSaved] = useState(() => storeValues(store));
  const [values, setValues] = useState(saved);
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [progress, setProgress] = useState('');
  const [focusSignal, setFocusSignal] = useState(0);
  const saving = progress === 'saving';
  useUnsavedWarning(JSON.stringify(values) !== JSON.stringify(saved));

  function showProblems(found, message = '') {
    setErrors(found);
    setGeneral(message);
    setFocusSignal((n) => n + 1);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    setGeneral('');
    setProgress('');

    const found = storeProblems(values);
    if (Object.keys(found).length > 0) {
      showProblems(found);
      return;
    }

    setErrors({});
    setProgress('saving');
    const result = await api.post('/vendor/store/profile', values);
    setProgress(result.ok ? 'saved' : '');

    if (result.ok) {
      // What was sent, so anything typed while saving still counts as unsaved.
      setSaved(values);
      return;
    }
    if (CLOSED.includes(result.error?.code)) {
      onClosed();
      return;
    }
    const split = splitServerError(result.error, STORE_FIELDS);
    showProblems(split.fields, split.general);
  }

  const field = (id) => ({
    id,
    value: values[id],
    error: errors[id],
    limit: LIMITS[id],
    optional: true,
    onChange: (event) => {
      const { value } = event.target;
      setValues((current) => ({ ...current, [id]: value }));
      // "Saved" would no longer be true of what is in the boxes.
      setProgress((current) => (current === 'saved' ? '' : current));
    },
  });

  return (
    <section aria-labelledby="describe-heading">
      <h2 id="describe-heading">Describe your store</h2>
      <ErrorSummary errors={toSummary(errors, STORE_FIELDS)} focusSignal={focusSignal} />
      {general && (
        <Alert key={focusSignal} variant="error">
          {general}
        </Alert>
      )}
      <p>
        Customers will see this when public store pages open. Use plain text, without formatting.
      </p>
      <form noValidate onSubmit={handleSubmit}>
        <TextAreaField
          {...field('shortDescription')}
          label="Short description"
          hint="One or two sentences about what you sell."
          rows={3}
        />
        <TextAreaField
          {...field('about')}
          label="About your store"
          hint="Tell customers more about your business."
          rows={10}
        />
        <div className="form-actions">
          <Button type="submit" busy={saving}>
            Save store profile
          </Button>
        </div>
        {/* Always present, so screen readers announce what appears in it. */}
        <p role="status">
          {saving && 'Saving…'}
          {progress === 'saved' && 'Success: your store profile is saved.'}
        </p>
      </form>
    </section>
  );
}

export default function StorePage({ api }) {
  const { loading, failure, recovered, data, reload } = useLoad(api, loadStore);
  const store = data?.store ?? null;
  const loaded = !loading && failure === null;

  return (
    <Page title="Store profile" focusSignal={recovered}>
      <p>
        <Link to="/">Back to home</Link>
      </p>
      <div role="status">
        {loading && <p>Loading your store…</p>}
        {loaded && !store && <p>You can set up your store after your application is approved.</p>}
        {loaded && store && store.status !== 'active' && <p>{SUSPENDED_TEXT}</p>}
      </div>
      <LoadProblem failure={failure} loading={loading} onRetry={reload}>
        We could not load your store. Please try again.
      </LoadProblem>
      {loaded && store && <LockedDetails store={store} />}
      {loaded && store?.status === 'active' && (
        <>
          <PictureChoice
            api={api}
            kind="logo"
            title="Your logo"
            note="The whole picture is shown inside a square."
            initial={store.logo}
            onClosed={reload}
          />
          <PictureChoice
            api={api}
            kind="banner"
            title="Your banner"
            note="A wide picture for the top of your store page."
            initial={store.banner}
            onClosed={reload}
          />
          <p>
            <Link to={MEDIA_PATH}>Open your picture library</Link>
          </p>
          <ProfileForm api={api} store={store} onClosed={reload} />
        </>
      )}
    </Page>
  );
}
