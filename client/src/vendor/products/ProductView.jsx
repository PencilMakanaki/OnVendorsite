import { pictureUrl } from '../media/media.js';
import { formatPrice } from './money.js';
import { CONDITION_OPTIONS, statusText } from './product-form.js';

const nameOf = (options, value, key, label) =>
  options.find((option) => option[key] === value)?.[label] ?? 'Not chosen';

// A product that can be looked at but not changed.
export default function ProductView({ product, categories }) {
  return (
    <>
      <dl className="fact-list">
        <dt>Product name</dt>
        <dd>{product.name}</dd>
        <dt>Status</dt>
        <dd>{statusText(product)}</dd>
        <dt>Category</dt>
        <dd>{nameOf(categories, product.categorySlug, 'slug', 'name')}</dd>
        <dt>Condition</dt>
        <dd>{nameOf(CONDITION_OPTIONS, product.condition, 'value', 'label')}</dd>
        <dt>Brand</dt>
        <dd>{product.brand || 'Not added'}</dd>
        <dt>Description</dt>
        <dd className="long-message">{product.description || 'Not added'}</dd>
        {product.variants.map(({ id, choices, price, active }) => (
          <div key={id}>
            <dt>Price{choices.length > 0 && ` for ${choices.join(', ')}`}</dt>
            <dd>
              {price === null ? 'No price yet' : formatPrice(price)}
              {!active && ', not for sale'}
            </dd>
          </div>
        ))}
      </dl>
      {product.photos.length > 0 && (
        <>
          <h2>Photos</h2>
          <ul className="product-photos">
            {product.photos.map(({ id, description, urls }) => (
              <li key={id}>
                <img src={pictureUrl(urls.small)} alt={description} loading="lazy" />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
