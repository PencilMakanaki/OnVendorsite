import { useCallback } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import Alert from '../../components/Alert.jsx';
import Page from '../../components/Page.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import LoadProblem from '../application/LoadProblem.jsx';
import { SUSPENDED_TEXT } from '../store/store-form.js';
import ProductForm from './ProductForm.jsx';
import ProductView from './ProductView.jsx';
import { loadProductForm } from './load-products.js';
import { PRODUCTS_PATH } from './product-form.js';

// Why the form cannot be used, or an empty text.
function refusal({ refused, canEdit, product, listing }) {
  if (refused) return refused;
  if (!canEdit) return SUSPENDED_TEXT;
  // Options get their own part of the form in 7.6b. Saving without it would delete them.
  if (product?.options.length > 0) return 'Products with options cannot be changed here yet.';
  const count = listing ? Object.values(listing.counts).reduce((sum, n) => sum + n, 0) : 0;
  return listing && count >= listing.limit
    ? `You have ${listing.limit} products, which is the most a store can have.`
    : '';
}

function ProductEditor({ api, productId }) {
  const load = useCallback((client) => loadProductForm(client, productId), [productId]);
  const { loading, failure, recovered, data, reload } = useLoad(api, load);
  const added = useLocation().state?.added;
  const loaded = !loading && failure === null;
  const problem = loaded ? refusal(data) : '';

  return (
    <Page title={productId ? 'Edit a product' : 'Add a product'} focusSignal={recovered}>
      <p>
        <Link to={PRODUCTS_PATH}>Back to your products</Link>
      </p>
      {added && recovered === 0 && (
        <Alert variant="success">Your draft is saved. You can go on with it here.</Alert>
      )}
      <div role="status">
        {loading && <p>Loading…</p>}
        {problem && <p>{problem}</p>}
      </div>
      <LoadProblem failure={failure} loading={loading} onRetry={reload}>
        We could not load this page. Please try again.
      </LoadProblem>
      {loaded && !problem && <ProductForm api={api} data={data} onClosed={reload} />}
      {loaded && problem && data.product && (
        <ProductView product={data.product} categories={data.categories} />
      )}
    </Page>
  );
}

// Adds a product, or edits the one in the address. The key starts afresh when a new product
// gets its own address.
export default function ProductFormPage({ api }) {
  const { productId } = useParams();
  return <ProductEditor key={productId ?? 'new'} api={api} productId={productId} />;
}
