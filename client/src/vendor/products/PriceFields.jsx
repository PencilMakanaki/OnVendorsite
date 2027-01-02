import { useState } from 'react';
import Button from '../../components/Button.jsx';
import Checkbox from '../../components/Checkbox.jsx';
import TextField from '../../components/TextField.jsx';
import { formatPrice, readPrice } from './money.js';
import { cellOf, combinationsOf } from './product-options.js';

const EXAMPLE = 'For example 15,000 or 15000.50.';

// The price of a product without options.
export function OnePrice({ values, errors, onCell }) {
  const [{ key }] = combinationsOf(values.options);
  const { price, sku } = cellOf(values, key);
  return (
    <>
      <h2>Price</h2>
      <TextField
        id="price-0"
        label="Price in naira"
        hint={EXAMPLE}
        error={errors['price-0']}
        value={price}
        onChange={(event) => onCell(key, { price: event.target.value })}
        inputMode="decimal"
        autoComplete="off"
        aria-required={undefined}
      />
      <TextField
        id="sku-0"
        label="Stock code"
        hint="Your own code for this product. Customers do not see it."
        error={errors['sku-0']}
        value={sku}
        onChange={(event) => onCell(key, { sku: event.target.value })}
        autoComplete="off"
        optional
      />
    </>
  );
}

function PriceForAll({ count, onUse }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  function use() {
    const { kobo, problem } = readPrice(text);
    const wrong = problem ?? (kobo === null ? 'Enter a price first' : '');
    setError(wrong);
    setMessage(wrong);
    if (wrong) {
      document.getElementById('price-all')?.focus();
      return;
    }
    onUse(text.trim());
    setMessage(
      count === 1 ? `The price is now ${formatPrice(kobo)}.` : `All ${count} prices are now ${formatPrice(kobo)}.`
    );
  }

  return (
    <>
      <TextField
        id="price-all"
        label="One price for all, in naira"
        hint="It replaces every price below."
        error={error}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setError('');
          setMessage('');
        }}
        // Enter would otherwise save the whole product.
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          use();
        }}
        inputMode="decimal"
        autoComplete="off"
        aria-required={undefined}
      />
      <div className="form-actions">
        <Button variant="secondary" onClick={use}>
          Use one price for all
        </Button>
      </div>
      <p role="status">{message}</p>
    </>
  );
}

// A price, a stock code and "For sale" for every combination of the options.
export function CombinationPrices({ values, errors, onCell, onPriceForAll }) {
  const combinations = combinationsOf(values.options);
  return (
    <>
      <h2>Combinations</h2>
      <p>
        Every combination has its own price in naira. {EXAMPLE} The stock code is optional, and
        customers do not see it.
      </p>
      <PriceForAll count={combinations.length} onUse={onPriceForAll} />
      <ul className="combination-list">
        {combinations.map(({ key, choices }, i) => {
          const { price, sku, active } = cellOf(values, key);
          const name = choices.join(', ');
          const which = <span className="visually-hidden">for {name}</span>;
          return (
            <li key={key}>
              <h3>{name}</h3>
              <Checkbox
                id={`active-${i}`}
                label={
                  <>
                    For sale<span className="visually-hidden">: {name}</span>
                  </>
                }
                error={errors[`active-${i}`]}
                checked={active}
                onChange={(event) => onCell(key, { active: event.target.checked })}
              />
              <div className="combination-list__boxes">
                <TextField
                  id={`price-${i}`}
                  label={<>Price {which}</>}
                  error={errors[`price-${i}`]}
                  value={price}
                  onChange={(event) => onCell(key, { price: event.target.value })}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-required={undefined}
                />
                <TextField
                  id={`sku-${i}`}
                  label={<>Stock code {which}</>}
                  error={errors[`sku-${i}`]}
                  value={sku}
                  onChange={(event) => onCell(key, { sku: event.target.value })}
                  autoComplete="off"
                  aria-required={undefined}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
