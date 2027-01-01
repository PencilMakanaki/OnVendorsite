import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { useLoad } from '../../hooks/useLoad.js';
import LoadProblem from '../application/LoadProblem.jsx';
import { BRANCHES_PATH, loadBranches } from '../branches/branch-form.js';
import { MEDIA_PATH } from '../media/media.js';
import { STORE_PATH, SUSPENDED_TEXT, loadStore, storeStatus } from './store-form.js';

// The branches are asked for only when there is a store. Both must load, or neither counts.
async function loadStoreAndBranches(api) {
  const result = await loadStore(api);
  if (!result.ok || !result.data.store) return result;
  const branches = await loadBranches(api);
  if (!branches.ok) return branches;
  return { ok: true, data: { store: result.data.store, branches: branches.data.branches } };
}

function branchCount(branches) {
  if (branches.length === 0) return 'None added yet';
  const open = branches.filter((branch) => branch.status === 'open').length;
  const closed = branches.length - open;
  return `${open} open${closed > 0 ? `, ${closed} closed` : ''}`;
}

const added = (detail) => (detail ? 'Added' : 'Not added yet');

function statusLine(store) {
  if (!store) return 'We cannot find your store right now.';
  if (store.status === 'suspended') return SUSPENDED_TEXT;
  return 'Customers cannot see your store yet. Public store pages are still being built.';
}

// The store part of an approved vendor's home page.
export default function StoreSummary({ api }) {
  const { loading, failure, recovered, data, reload } = useLoad(api, loadStoreAndBranches);
  const headingRef = useRef(null);
  const store = data?.store ?? null;
  const loaded = !loading && failure === null;

  // The "Try again" button has just gone away, so focus must not be lost with it.
  useEffect(() => {
    if (recovered > 0) headingRef.current?.focus();
  }, [recovered]);

  return (
    <section aria-labelledby="store-heading">
      <h2 id="store-heading" ref={headingRef} tabIndex={-1}>
        Your store
      </h2>
      <div role="status">
        {loading && <p>Loading your store…</p>}
        {loaded && <p>{statusLine(store)}</p>}
      </div>
      <LoadProblem failure={failure} loading={loading} onRetry={reload}>
        We could not load your store. Please try again.
      </LoadProblem>
      {loaded && store && (
        <>
          <dl className="fact-list">
            <dt>Store name</dt>
            <dd>{store.name}</dd>
            <dt>Category</dt>
            <dd>{store.categoryName ?? 'Not available'}</dd>
            <dt>Status</dt>
            <dd>{storeStatus(store)}</dd>
            <dt>Short description</dt>
            <dd>{added(store.shortDescription)}</dd>
            <dt>About your store</dt>
            <dd>{added(store.about)}</dd>
            <dt>Logo</dt>
            <dd>{added(store.logo)}</dd>
            <dt>Banner</dt>
            <dd>{added(store.banner)}</dd>
            <dt>Branches</dt>
            <dd>{branchCount(data.branches)}</dd>
          </dl>
          {store.status === 'active' && (
            <p>
              <Link to={STORE_PATH}>Edit your store profile</Link>
            </p>
          )}
          <p>
            <Link to={BRANCHES_PATH}>
              {store.status === 'active' ? 'Manage your branches' : 'See your branches'}
            </Link>
          </p>
          <p>
            <Link to={MEDIA_PATH}>Open your picture library</Link>
          </p>
        </>
      )}
    </section>
  );
}
