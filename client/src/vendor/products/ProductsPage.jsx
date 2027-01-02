import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import Page from '../../components/Page.jsx';
import SelectField from '../../components/SelectField.jsx';
import TextField from '../../components/TextField.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import LoadProblem from '../application/LoadProblem.jsx';
import { pictureUrl } from '../media/media.js';
import { SUSPENDED_TEXT } from '../store/store-form.js';
import { loadProducts } from './load-products.js';
import { formatPrice } from './money.js';
import { NEW_PRODUCT_PATH, STATUS_OPTIONS, productPath, statusText } from './product-form.js';

const ALL = { search: '', status: '', page: 1 };

function prices({ priceFrom, priceTo }) {
  if (priceFrom === null) return 'No price yet';
  return priceFrom === priceTo
    ? formatPrice(priceFrom)
    : `${formatPrice(priceFrom)} to ${formatPrice(priceTo)}`;
}

function ProductItem({ product }) {
  return (
    <li>
      <h3>
        <Link to={productPath(product.id)}>{product.name}</Link>
      </h3>
      {product.photo && (
        <img
          className="media-list__picture"
          src={pictureUrl(product.photo.urls.small)}
          alt=""
          width={product.photo.width}
          height={product.photo.height}
          loading="lazy"
        />
      )}
      <p>
        {statusText(product)}. {prices(product)}.
      </p>
    </li>
  );
}

// Applied with its own button, so nothing changes under a person while they choose.
function Filter({ onApply }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  return (
    <form
      role="search"
      aria-label="Your products"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onApply({ search: search.trim(), status, page: 1 });
      }}
    >
      <TextField
        id="product-search"
        label="Search the product names"
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        maxLength={100}
        autoComplete="off"
        aria-required={undefined}
      />
      <SelectField
        id="product-status"
        label="Show"
        options={STATUS_OPTIONS}
        emptyLabel="All products"
        value={status}
        onChange={(event) => setStatus(event.target.value)}
        aria-required={undefined}
      />
      <div className="form-actions">
        <Button type="submit" variant="secondary">
          Show products
        </Button>
      </div>
    </form>
  );
}

function summary({ products, page, pageSize, total, limit }, count) {
  if (count === 0) return 'You have not added a product yet.';
  if (products.length === 0) return 'No products match.';
  const first = (page - 1) * pageSize + 1;
  const range = total > pageSize ? `${first} to ${first + products.length - 1} of ${total}` : total;
  return `Showing ${range} ${total === 1 ? 'product' : 'products'}. Your store can have ${limit}.`;
}

export default function ProductsPage({ api }) {
  const [query, setQuery] = useState(ALL);
  const load = useCallback((client) => loadProducts(client, query), [query]);
  const { loading, failure, data, reload } = useLoad(api, load);
  const deleted = useLocation().state?.deleted;
  const headingRef = useRef(null);
  const moveFocus = useRef(false);
  const ready = data !== null && !data.refused && failure === null;
  const count = ready ? Object.values(data.counts).reduce((sum, n) => sum + n, 0) : 0;
  const pages = ready ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  // "Try again", "Next page" and "Previous page" can go away, so focus goes to the heading.
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    headingRef.current?.focus();
  }, [data]);

  function goTo(page) {
    moveFocus.current = true;
    setQuery({ ...query, page });
  }

  return (
    <Page title="Your products" documentTitle="Products">
      <p>
        <Link to="/">Back to home</Link>
      </p>
      {deleted && <Alert variant="success">{deleted} was deleted.</Alert>}
      <div role="status">
        {data === null && loading && <p>Loading your products…</p>}
        {data?.refused && <p>{data.refused}</p>}
        {ready && !data.canEdit && <p>{SUSPENDED_TEXT}</p>}
      </div>
      {ready && data.canEdit && count < data.limit && (
        <p>
          <Link to={NEW_PRODUCT_PATH}>Add a product</Link>
        </p>
      )}
      {/* It stays after a failure, so what was typed is not lost. */}
      {data && !data.refused && (count > 0 || !ready) && <Filter onApply={setQuery} />}
      <LoadProblem
        failure={failure}
        loading={loading}
        onRetry={() => {
          moveFocus.current = true;
          reload();
        }}
      >
        We could not load your products. Please try again.
      </LoadProblem>
      {data && !data.refused && (
        <section aria-labelledby="products-heading">
          <h2 id="products-heading" ref={headingRef} tabIndex={-1}>
            Products
          </h2>
          <p role="status">{ready ? summary(data, count) : ''}</p>
          {ready && data.products.length > 0 && (
            <ul className="media-list">
              {data.products.map((product) => (
                <ProductItem key={product.id} product={product} />
              ))}
            </ul>
          )}
          {ready && pages > 1 && (
            <nav aria-label="Pages of products">
              <p>
                Page {data.page} of {pages}
              </p>
              <div className="form-actions">
                {data.page > 1 && (
                  <Button variant="secondary" onClick={() => goTo(data.page - 1)}>
                    Previous page
                  </Button>
                )}
                {data.page < pages && (
                  <Button variant="secondary" onClick={() => goTo(data.page + 1)}>
                    Next page
                  </Button>
                )}
              </div>
            </nav>
          )}
        </section>
      )}
    </Page>
  );
}
