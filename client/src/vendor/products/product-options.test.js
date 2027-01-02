import { describe, it, expect } from 'vitest';
import { productData } from '../../test/application-data.js';
import { productBody, productFields, productProblems, productValues, toFormFields, visible } from './product-form.js';
import {
  cellOf,
  choiceProblem,
  combinationsOf,
  newOption,
  variantsTarget,
  withCell,
  withOnePrice,
  withOptions,
} from './product-options.js';

const size = { key: '0', name: 'Size', values: ['40', '41'], typed: '' };
const colour = { key: '1', name: 'Colour', values: ['Red', 'Blue'], typed: '' };
const form = (options, overrides) => ({ ...productValues(null), name: 'Shoe', ...overrides, options });
const rows = (values) =>
  combinationsOf(values.options).map(({ key, choices }) => {
    const { price, sku } = cellOf(values, key);
    return [choices.join(', '), price, sku].join('|');
  });
const keyAt = (values, index) => combinationsOf(values.options)[index].key;
const many = (count, start = 'v') => Array.from({ length: count }, (_, i) => `${start}${i}`);

describe('combinations in the form', () => {
  it('open and save again without any change', () => {
    const product = productData({
      options: [
        { name: 'Size', values: ['40', '41'] },
        { name: 'Colour', values: ['Red', 'Blue'] },
      ],
      variants: [
        { id: 'a', choices: ['40', 'Red'], price: 1500050, sku: 'A', active: true },
        { id: 'b', choices: ['40', 'Blue'], price: null, sku: '', active: false },
        { id: 'c', choices: ['41', 'Red'], price: 100, sku: '', active: true },
        { id: 'd', choices: ['41', 'Blue'], price: 200, sku: '', active: true },
      ],
    });
    const body = productBody(productValues(product));
    expect(body.options).toEqual(product.options);
    expect(body.variants).toEqual(product.variants.map(({ id, ...variant }) => variant));
  });

  it('keep their prices when choices come and go, and when an option gets another name', () => {
    let values = withOptions(form([]), [size]);
    values = withCell(values, keyAt(values, 0), { price: '100', sku: 'A' });
    values = withCell(values, keyAt(values, 1), { price: '200' });
    const less = withOptions(values, [{ ...size, values: ['41'] }]);
    expect(rows(less)).toEqual(['41|200|']);
    const back = withOptions(less, [{ ...size, values: ['41', '40', '42'] }]);
    expect(rows(back)).toEqual(['41|200|', '40|100|A', '42||']);
    expect(rows({ ...back, options: [{ ...back.options[0], name: 'Shoe size' }] })).toEqual(rows(back));
  });

  it('take the price of the one they grew out of, and the stock code only once', () => {
    let values = form([]);
    values = withCell(values, keyAt(values, 0), { price: '150', sku: 'A' });
    values = withOptions(values, [{ ...size, values: ['40'] }]);
    expect(rows(values)).toEqual(['40|150|A']);
    values = withOptions(values, [{ ...size, values: ['40'] }, colour]);
    expect(rows(values)).toEqual(['40, Red|150|A', '40, Blue|150|']);
    // A new choice of an option that is already there starts empty.
    values = withOptions(values, [size, colour]);
    expect(rows(values).slice(2)).toEqual(['41, Red||', '41, Blue||']);
    expect(rows(withOptions(values, []))).toEqual(['|150|A']);
  });

  it('do not take the prices of an option that was removed', () => {
    const first = { ...newOption(), values: ['S'] };
    let values = withOptions(form([]), [first]);
    values = withCell(values, keyAt(values, 0), { price: '5' });
    values = withOptions(values, []);
    values = withCell(values, keyAt(values, 0), { price: '9' });
    expect(rows(withOptions(values, [{ ...newOption(), values: ['S'] }]))).toEqual(['S|9|']);
  });

  it('can all get one price, and only what is seen counts as a change', () => {
    const values = withOptions(form([]), [size, colour]);
    expect(productBody(withOnePrice(values, '2,500')).variants.map(({ price }) => price)).toEqual(
      Array(4).fill(250000)
    );
    const priced = withCell(values, keyAt(values, 3), { price: '7' });
    const less = (from) => withOptions(from, [size, { ...colour, values: ['Red'] }]);
    expect(visible(priced)).not.toBe(visible(values));
    expect(visible(less(priced))).toBe(visible(less(values)));
  });
});

describe('the rules for options', () => {
  it('explain why a choice cannot be added', () => {
    const typed = (text, option = size, others = []) => {
      const item = { ...option, typed: text };
      return choiceProblem([item, ...others], item);
    };
    expect(typed(' 42 ')).toBe('');
    expect(typed('  ')).toBe('Type a choice first');
    expect(typed('rED', colour)).toBe('rED is already there');
    expect(typed('a'.repeat(51))).toContain('It has 51');
    expect(typed('x', { ...size, values: many(20) })).toBe('An option can have up to 20 choices');
    const ten = { ...colour, values: many(10) };
    expect(typed('x', { ...size, values: many(9) }, [ten])).toBe('');
    expect(typed('x', { ...size, values: many(10) }, [ten])).toBe(
      'That would make 110 combinations. The most is 100'
    );
  });

  it('find names, choices, prices and stock codes that are wrong', () => {
    let values = form([size, { ...colour, name: ' size ', typed: 'Green' }, { key: '2', name: '', values: [], typed: '' }]);
    values = withCell(values, keyAt(values, 0), { price: 'x', sku: 'A1' });
    values = withCell(values, keyAt(values, 2), { sku: 'a1' });
    const problems = productProblems(values);
    expect(problems).toEqual({
      'option-1-name': 'Another option is already called size',
      'option-1-choice': 'Green is not added yet. Choose Add choice, or clear the box',
      'option-2-name': 'Enter the option name, or remove the option',
      'option-2-choice': 'Add at least one choice, or remove the option',
      'price-0': 'Enter the price in naira, for example 15,000 or 15000.50',
      'sku-2': 'Another combination already has the stock code a1',
    });
    expect(Object.keys(problems).every((id) => productFields(values).includes(id))).toBe(true);
  });

  it('send a message about all combinations to the box it is about', () => {
    let values = withOnePrice(form([size]), '5');
    values = withCell(values, keyAt(values, 1), { price: '' });
    expect(toFormFields({ variants: 'Enter a price.' }, values)).toEqual({ 'price-1': 'Enter a price.' });
    values = withCell(values, keyAt(values, 1), { active: false });
    expect(variantsTarget(values)).toBe('price-0');
    expect(variantsTarget(withCell(values, keyAt(values, 0), { active: false }))).toBe('active-0');
  });
});
