import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import SelectField from '../../components/SelectField.jsx';
import TextAreaField from '../../components/TextAreaField.jsx';
import TextField from '../../components/TextField.jsx';
import { splitServerError, toSummary } from '../../features/account/form-helpers.js';
import { useUnsavedWarning } from '../../hooks/useUnsavedWarning.js';
import OptionFields from './OptionFields.jsx';
import PhotoFields from './PhotoFields.jsx';
import { CombinationPrices, OnePrice } from './PriceFields.jsx';
import PublishingSection from './PublishingSection.jsx';
import {
  CONDITION_OPTIONS,
  LIMITS,
  PRODUCTS_PATH,
  productApi,
  productFields,
  productPath,
  productProblems,
  productValues,
  toFormFields,
  visible,
  withPhotos,
} from './product-form.js';
import { withCell, withOnePrice, withOptions } from './product-options.js';
import { saveProduct } from './save-product.js';

// The page is out of date, so it is loaded again and explains itself.
const CLOSED = ['NO_STORE', 'STORE_SUSPENDED', 'STORE_NOT_ACTIVE', 'PRODUCT_NOT_FOUND', 'PRODUCT_LIMIT'];
const CHANGED_TEXT =
  'This product was changed somewhere else after you opened it, so your changes were not saved. ' +
  'You can copy what you typed first. Loading the latest version replaces it.';
const SAVE_TEXT = { draft: 'Save draft', published: 'Save and update', archived: 'Save changes' };
const same = (a, b) => visible(a) === visible(b);

// Adds a product ("data.product" is null) or edits one.
export default function ProductForm({ api, data, onClosed }) {
  const navigate = useNavigate();
  const [product, setProduct] = useState(data.product);
  const [values, setValues] = useState(() => productValues(data.product));
  const [media, setMedia] = useState(data.media);
  const [errors, setErrors] = useState({});
  const [focusSignal, setFocusSignal] = useState(0);
  const [progress, setProgress] = useState('');
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState({ count: 0, text: '', outdated: false });
  const publishingRef = useRef(null);
  const busy = progress !== '';
  const unsaved = !same(values, productValues(product));
  useUnsavedWarning(unsaved);

  const hasCombinations = values.options.some((option) => option.values.length > 0);
  const onCell = (key, changes) => setValues((current) => withCell(current, key, changes));

  const change = (changes) => setValues((current) => ({ ...current, ...changes }));

  function begin(text) {
    setErrors({});
    setProgress(text);
    setMessage('');
    setProblem((current) => ({ ...current, text: '', outdated: false }));
  }
  function alertWith(text, outdated = false) {
    setProblem(({ count }) => ({ count: count + 1, text, outdated }));
  }
  function showFields(fields) {
    setErrors(fields);
    setFocusSignal((n) => n + 1);
  }
  // The boxes follow the server, unless something was typed while it was answering.
  function accept(latest, sent) {
    setProduct(latest);
    setValues((current) => (same(current, sent) ? productValues(latest) : current));
  }

  function showError(error) {
    if (CLOSED.includes(error?.code)) {
      onClosed();
      return;
    }
    if (error?.code === 'PRODUCT_CHANGED') {
      alertWith(CHANGED_TEXT, true);
      return;
    }
    const split = splitServerError(
      { ...error, fields: toFormFields(error?.fields, values) },
      productFields(values)
    );
    if (Object.keys(split.fields).length > 0) showFields(split.fields);
    if (split.general) alertWith(split.general);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    begin('Saving…');
    const found = productProblems(values);
    if (Object.keys(found).length > 0) {
      setProgress('');
      showFields(found);
      return;
    }

    const { product: saved, error } = await saveProduct(api, {
      product,
      listing: data.listing,
      values,
    });
    setProgress('');
    if (error) {
      showError(error);
    } else if (!product) {
      navigate(productPath(saved.id), { replace: true, state: { added: true } });
    } else {
      accept(saved, values);
      setMessage(`Success: ${saved.status === 'published' ? 'the product is updated' : 'your changes are saved'}.`);
    }
  }

  // Publishes or archives what is saved, never what is only typed.
  async function act(action, doing, done) {
    begin(unsaved ? '' : doing);
    if (unsaved) {
      alertWith('You have changes that are not saved. Save them first, then try again.');
      return;
    }
    const result = await api.post(`${productApi(product.id)}/${action}`, {});
    setProgress('');
    if (!result.ok) {
      showError(result.error);
      return;
    }
    accept(result.data.product, values);
    setMessage(`Success: ${done}`);
    // The button that was pressed has gone.
    publishingRef.current?.focus();
  }

  async function remove() {
    begin('Deleting…');
    const result = await api.post(`${productApi(product.id)}/remove`, {});
    setProgress('');
    // Not found means that it was already deleted, perhaps by a request whose answer was lost.
    if (result.ok || result.error?.code === 'PRODUCT_NOT_FOUND') {
      navigate(PRODUCTS_PATH, { state: { deleted: product.name } });
    } else showError(result.error);
  }

  const field = (id) => ({
    id,
    value: values[id],
    error: errors[id],
    onChange: (event) => change({ [id]: event.target.value }),
  });

  return (
    <>
      <ErrorSummary errors={toSummary(errors, productFields(values))} focusSignal={focusSignal} />
      <form noValidate onSubmit={handleSubmit}>
        <p>Only the name is needed to save a draft. You can add the rest later.</p>
        <h2>Details</h2>
        <TextField
          {...field('name')}
          label="Product name"
          hint="For example Red running shoe."
          autoComplete="off"
        />
        <SelectField
          {...field('categorySlug')}
          label="Category"
          hint="Health and wellness products can only be kept as drafts for now."
          options={data.categories.map(({ slug, name }) => ({ value: slug, label: name }))}
          unknownLabel="A category that is no longer offered"
          aria-required={undefined}
        />
        <SelectField
          {...field('condition')}
          label="Condition"
          options={CONDITION_OPTIONS}
          aria-required={undefined}
        />
        <TextField {...field('brand')} label="Brand" autoComplete="off" optional />
        <TextAreaField
          {...field('description')}
          label="Description"
          hint="What a customer should know before buying."
          limit={LIMITS.description}
          rows={8}
          optional={product?.status !== 'published'}
        />
        <PhotoFields
          api={api}
          media={media}
          photoIds={values.photoIds}
          confirmed={values.photosConfirmed}
          errors={errors}
          onChange={(photoIds) => setValues((current) => withPhotos(current, photoIds))}
          onConfirm={(photosConfirmed) => change({ photosConfirmed })}
          onMedia={setMedia}
        />
        {!hasCombinations && <OnePrice values={values} errors={errors} onCell={onCell} />}
        <OptionFields
          options={values.options}
          errors={errors}
          onChange={(options) => {
            // The combinations get other places, so old messages could be at the wrong box.
            setErrors({});
            setValues((current) => withOptions(current, options));
          }}
          onTyped={(options) => change({ options })}
        />
        {hasCombinations && (
          <CombinationPrices
            values={values}
            errors={errors}
            onCell={onCell}
            onPriceForAll={(price) => setValues((current) => withOnePrice(current, price))}
          />
        )}
        <div className="form-actions">
          <Button type="submit" busy={busy}>
            {SAVE_TEXT[product?.status ?? 'draft']}
          </Button>
        </div>
      </form>
      <div role="status">{(progress || message) && <p>{progress || message}</p>}</div>
      {problem.text && (
        <Alert key={problem.count} variant="error">
          {problem.text}
        </Alert>
      )}
      {problem.outdated && (
        <div className="form-actions">
          <Button variant="secondary" onClick={onClosed}>
            Load the latest version
          </Button>
        </div>
      )}
      {product && (
        <PublishingSection
          product={product}
          values={values}
          headingRef={publishingRef}
          busy={busy}
          onPublish={() => act('publish', 'Publishing…', 'the product is published.')}
          onArchive={() => act('archive', 'Archiving…', 'the product is archived.')}
          onRemove={remove}
        />
      )}
    </>
  );
}
