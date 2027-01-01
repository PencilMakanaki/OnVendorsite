import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import Alert from '../../components/Alert.jsx';
import Page from '../../components/Page.jsx';
import { splitServerError } from '../../features/account/form-helpers.js';
import { useLoad } from '../../hooks/useLoad.js';
import LoadProblem from '../application/LoadProblem.jsx';
import { SUSPENDED_TEXT } from '../store/store-form.js';
import BranchItem, { branchHeadingId } from './BranchItem.jsx';
import { NEW_BRANCH_PATH, branchPath, loadBranches } from './branch-form.js';

const DONE = {
  close: (name) => `${name} is closed.`,
  reopen: (name) => `${name} is open.`,
  'make-main': (name) => `${name} is now your main branch.`,
};
// The list on the screen was out of date, so it is loaded again.
const OUT_OF_DATE = [
  'NO_STORE',
  'STORE_SUSPENDED',
  'STORE_NOT_ACTIVE',
  'BRANCH_NOT_FOUND',
  'MAIN_BRANCH',
  'BRANCH_CLOSED',
];

function Overview({ data }) {
  const { branches, limit, canEdit } = data;
  if (!canEdit) return <p>{SUSPENDED_TEXT}</p>;
  if (branches.length === 0) return <p>You have not added a branch yet.</p>;
  return (
    <p>
      You have {branches.length} of up to {limit} branches.
    </p>
  );
}

export default function BranchesPage({ api }) {
  const { loading, failure, recovered, data, reload } = useLoad(api, loadBranches);
  const location = useLocation();
  const saved = location.state?.saved;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState({ count: 0, text: '' });
  const focusNext = useRef(null);
  // The old list stays on the screen while it is loaded again after a change.
  const shown = data !== null && failure === null;

  const focusBranch = (id) => document.getElementById(branchHeadingId(id))?.focus();

  // A change takes away the button that was pressed, so focus goes to the name of the branch.
  // The new list can move that name, so it is focused again when the list arrives.
  useEffect(() => {
    if (!focusNext.current) return;
    focusBranch(focusNext.current);
    focusNext.current = null;
  }, [data]);

  // Returns true when the list is being loaded again, and false when it can simply be retried.
  async function act(branch, action) {
    if (busy) return false;
    setBusy(true);
    setMessage('');
    setProblem((current) => ({ ...current, text: '' }));
    const result = await api.post(`/vendor${branchPath(branch.id)}/${action}`, {});
    setBusy(false);

    if (result.ok) {
      setMessage(DONE[action](branch.name));
    } else {
      const { general } = splitServerError(result.error, []);
      setProblem(({ count }) => ({ count: count + 1, text: general }));
      if (!OUT_OF_DATE.includes(result.error?.code)) return false;
    }
    focusBranch(branch.id);
    focusNext.current = branch.id;
    reload();
    return true;
  }

  return (
    <Page title="Your branches" documentTitle="Branches" focusSignal={recovered}>
      <p>
        <Link to="/">Back to home</Link>
      </p>
      {saved && !message && !problem.text && (
        <Alert variant="success">
          {saved.name} {saved.added ? 'was added' : 'was saved'}.
        </Alert>
      )}
      <div role="status">
        {data === null && loading && <p>Loading your branches…</p>}
        {message && <p>Success: {message}</p>}
      </div>
      {problem.text && (
        <Alert key={problem.count} variant="error">
          {problem.text}
        </Alert>
      )}
      <LoadProblem failure={failure} loading={loading} onRetry={reload}>
        We could not load your branches. Please try again.
      </LoadProblem>
      {shown && (
        <>
          <Overview data={data} />
          {data.canEdit && data.branches.length < data.limit && (
            <p>
              <Link to={NEW_BRANCH_PATH}>Add a branch</Link>
            </p>
          )}
          {data.branches.length > 0 && (
            <ul className="branch-list">
              {data.branches.map((branch) => (
                <BranchItem
                  key={branch.id}
                  branch={branch}
                  canEdit={data.canEdit}
                  busy={busy}
                  otherOpen={data.branches.some(
                    (item) => item.id !== branch.id && item.status === 'open'
                  )}
                  onAction={(action) => act(branch, action)}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </Page>
  );
}
