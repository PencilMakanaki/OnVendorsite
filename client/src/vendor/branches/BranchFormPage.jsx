import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import Page from '../../components/Page.jsx';
import SelectField from '../../components/SelectField.jsx';
import TextField from '../../components/TextField.jsx';
import { splitServerError, toSummary } from '../../features/account/form-helpers.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useUnsavedWarning } from '../../hooks/useUnsavedWarning.js';
import LoadProblem from '../application/LoadProblem.jsx';
import LocationButton from '../application/LocationButton.jsx';
import { STATE_OPTIONS } from '../application/nigerian-states.js';
import { SUSPENDED_TEXT } from '../store/store-form.js';
import FillFromApplication from './FillFromApplication.jsx';
import HoursFields from './HoursFields.jsx';
import {
  BRANCHES_PATH,
  BRANCH_FIELDS,
  branchProblems,
  branchValues,
  copyMonday,
  loadBranches,
} from './branch-form.js';
import { saveBranch } from './save-branch.js';

const CLOSED = ['NO_STORE', 'STORE_SUSPENDED', 'STORE_NOT_ACTIVE', 'BRANCH_NOT_FOUND', 'BRANCH_LIMIT'];

function BranchForm({ api, branch, branches, onClosed }) {
  const navigate = useNavigate();
  const [initial] = useState(() => branchValues(branch));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [saving, setSaving] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  useUnsavedWarning(JSON.stringify(values) !== JSON.stringify(initial));

  const change = (changes) => setValues((current) => ({ ...current, ...changes }));

  function showProblems(found, message = '') {
    setErrors(found);
    setGeneral(message);
    setFocusSignal((n) => n + 1);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    setGeneral('');

    const found = branchProblems(values);
    if (Object.keys(found).length > 0) {
      showProblems(found);
      return;
    }

    setErrors({});
    setSaving(true);
    const { done, error } = await saveBranch(api, { branch, branches, values });
    setSaving(false);

    if (done) {
      const saved = { name: values.name.trim(), added: !branch };
      navigate(BRANCHES_PATH, { state: { saved } });
      return;
    }
    if (CLOSED.includes(error?.code)) {
      onClosed();
      return;
    }
    const split = splitServerError(error, BRANCH_FIELDS);
    showProblems(split.fields, split.general);
  }

  const field = (id) => ({
    id,
    value: values[id],
    error: errors[id],
    onChange: (event) => change({ [id]: event.target.value }),
  });

  return (
    <>
      <ErrorSummary errors={toSummary(errors, BRANCH_FIELDS)} focusSignal={focusSignal} />
      {general && (
        <Alert key={focusSignal} variant="error">
          {general}
        </Alert>
      )}
      <form noValidate onSubmit={handleSubmit}>
        <TextField
          {...field('name')}
          label="Branch name"
          hint="For example Ikeja shop. Each branch needs a different name."
          autoComplete="off"
          maxLength={100}
        />
        <h2>Address</h2>
        {!branch && branches.length === 0 && <FillFromApplication api={api} onFill={change} />}
        <TextField
          {...field('address.line1')}
          label="Street address"
          autoComplete="off"
          maxLength={200}
        />
        <TextField
          {...field('address.city')}
          label="City or town"
          autoComplete="off"
          maxLength={100}
        />
        <SelectField {...field('address.state')} label="State" options={STATE_OPTIONS} />
        <h2>Map location</h2>
        <p>Two numbers that mark the exact place on a map. Delivery prices will need them.</p>
        <LocationButton
          onLocation={(latitude, longitude) =>
            change({ 'location.latitude': latitude, 'location.longitude': longitude })
          }
        />
        <TextField
          {...field('location.latitude')}
          label="Latitude"
          hint="For example 6.5."
          inputMode="decimal"
          autoComplete="off"
        />
        <TextField
          {...field('location.longitude')}
          label="Longitude"
          hint="For example 3.4."
          inputMode="decimal"
          autoComplete="off"
        />
        <h2>Contact details</h2>
        <p>Customers will see these when public store pages open, so do not use private ones.</p>
        <TextField {...field('phone')} label="Phone number" type="tel" autoComplete="off" />
        <TextField
          {...field('email')}
          label="Email address"
          type="email"
          autoComplete="off"
          optional
        />
        <HoursFields
          field={field}
          values={values}
          onCopyMonday={() => setValues((current) => copyMonday(current))}
        />
        <div className="form-actions">
          <Button type="submit" busy={saving}>
            {branch ? 'Save changes' : 'Add branch'}
          </Button>
        </div>
        <p role="status" className="visually-hidden">
          {saving ? 'Saving…' : ''}
        </p>
      </form>
    </>
  );
}

// Why the form cannot be used, or an empty text.
function refusal({ data, branchId, branch }) {
  if (!data.canEdit) return SUSPENDED_TEXT;
  if (branchId && !branch) return 'We could not find that branch.';
  if (!branchId && data.branches.length >= data.limit) {
    return `You have ${data.limit} branches, which is the most a store can have.`;
  }
  return '';
}

// Adds a branch, or edits the one in the address.
export default function BranchFormPage({ api }) {
  const { branchId } = useParams();
  const { loading, failure, recovered, data, reload } = useLoad(api, loadBranches);
  const loaded = !loading && failure === null;
  const branch = data?.branches.find((item) => item.id === branchId) ?? null;
  const problem = loaded ? refusal({ data, branchId, branch }) : '';

  return (
    <Page title={branchId ? 'Edit a branch' : 'Add a branch'} focusSignal={recovered}>
      <p>
        <Link to={BRANCHES_PATH}>Back to your branches</Link>
      </p>
      <div role="status">
        {loading && <p>Loading…</p>}
        {problem && <p>{problem}</p>}
      </div>
      <LoadProblem failure={failure} loading={loading} onRetry={reload}>
        We could not load your branches. Please try again.
      </LoadProblem>
      {loaded && !problem && (
        <BranchForm api={api} branch={branch} branches={data.branches} onClosed={reload} />
      )}
    </Page>
  );
}
