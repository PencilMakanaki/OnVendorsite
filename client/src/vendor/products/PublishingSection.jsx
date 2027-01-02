import Button from '../../components/Button.jsx';
import AskFirst from './AskFirst.jsx';
import { productFields, statusText, toFormFields } from './product-form.js';
import { toSummary } from '../../features/account/form-helpers.js';

const EXPLAIN = {
  draft: 'This is a draft. Only you can see it.',
  published:
    'This product is published. Customers cannot see it yet, because the public product pages are still being built.',
  archived: 'This product is archived. It is kept, but it is not for sale. You can publish it again.',
};

// "values" is the form as it is now, so each link goes to a box that is really there.
// What is still missing, and the buttons that publish, archive or delete.
export default function PublishingSection({
  product,
  values,
  headingRef,
  busy,
  onPublish,
  onArchive,
  onRemove,
}) {
  const missing = toSummary(toFormFields(product.problems, values), productFields(values));
  return (
    <section aria-labelledby="publishing-heading">
      <h2 id="publishing-heading" ref={headingRef} tabIndex={-1}>
        Publishing
      </h2>
      <p>
        <strong>Status: {statusText(product)}.</strong> {EXPLAIN[product.status]}
      </p>
      {missing.length > 0 && (
        <>
          <h3>{product.status === 'published' ? 'Needs your attention' : 'Still missing'}</h3>
          <ul>
            {missing.map(({ id, message }) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  onClick={(event) => {
                    event.preventDefault();
                    document.getElementById(id)?.focus();
                  }}
                >
                  {message}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {product.status === 'published' ? (
        <AskFirst
          key="archive"
          label="Archive product…"
          question={`Archive ${product.name}? It will no longer be for sale. You can publish it again at any time.`}
          yes="Archive product"
          no="Keep it published"
          busy={busy}
          onYes={onArchive}
        />
      ) : (
        <div className="form-actions">
          <Button busy={busy} onClick={onPublish}>
            {product.status === 'archived' ? 'Publish again' : 'Publish product'}
          </Button>
        </div>
      )}
      {product.canDelete && (
        <AskFirst
          key="delete"
          label="Delete draft…"
          question={`Delete ${product.name}? You cannot undo it. Its pictures stay in your library.`}
          yes="Delete draft"
          no="Keep draft"
          busy={busy}
          onYes={onRemove}
        />
      )}
    </section>
  );
}
