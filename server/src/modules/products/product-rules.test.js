import { describe, it, expect } from 'vitest';
import { choiceKeyOf, combinationsOf } from './combinations.js';
import { listQuerySchema, newProductSchema, productSchema } from './product.validators.js';
import { SIZE_AND_COLOUR, fourVariants, productBody, variantBody } from './product-test-helpers.js';

const problems = (overrides, schema = newProductSchema) => {
  const result = schema.safeParse(productBody(overrides));
  return result.success ? [] : result.error.issues.map(({ path }) => path[0] ?? 'whole');
};
const list = (count, make) => Array.from({ length: count }, (_, index) => make(index));
const optionOf = (count, name = 'Size') => ({ name, values: list(count, (index) => `${name} ${index}`) });
const variantsFor = (options) => combinationsOf(options).map((choices) => variantBody({ choices }));

describe('combinations', () => {
  it('are every choice with every other, in order, and exactly one without options', () => {
    expect(combinationsOf([])).toEqual([[]]);
    expect(combinationsOf(SIZE_AND_COLOUR)).toEqual(fourVariants().map(({ choices }) => choices));
  });

  it('have the same key whatever the capitals or the order of the options', () => {
    const key = choiceKeyOf([{ option: 'Size', value: 'L' }, { option: 'Colour', value: 'Red' }]);
    expect(choiceKeyOf([{ option: 'colour', value: 'RED' }, { option: 'size', value: 'l' }])).toBe(key);
    expect(choiceKeyOf([{ option: 'Size', value: 'Red' }, { option: 'Colour', value: 'L' }])).not.toBe(key);
  });
});

describe('the product form', () => {
  it('needs only a name, and tidies the texts', () => {
    const empty = { description: '', categorySlug: '', condition: '', variants: [variantBody({ price: null })] };
    expect(problems(empty)).toEqual([]);
    const data = newProductSchema.parse(
      productBody({ name: '  Red   shoe ', description: ' One\r\nTwo ', brand: ' Ade   Co ' })
    );
    expect(data).toMatchObject({ name: 'Red shoe', description: 'One\nTwo', brand: 'Ade Co' });
  });

  it.each([
    ['name', ''],
    ['name', 'a'.repeat(151)],
    ['description', 'a'.repeat(5001)],
    ['description', 'bad\u0000text'],
    ['brand', 'a'.repeat(81)],
    ['condition', 'broken'],
    ['photosConfirmed', 'yes'],
    ['photoIds', ['../../etc']],
    ['photoIds', ['a'.repeat(24), 'a'.repeat(24)]],
    ['photoIds', list(9, (index) => String(index).padStart(24, '0'))],
  ])('refuses a wrong %s (%#)', (field, value) => {
    expect(problems({ [field]: value })).toEqual([field]);
  });

  it('accepts the longest texts and the most photos', () => {
    const most = {
      name: 'a'.repeat(150),
      description: 'a'.repeat(5000),
      brand: 'a'.repeat(80),
      photoIds: list(8, (index) => String(index).padStart(24, '0')),
      variants: [variantBody({ sku: 'a'.repeat(40) })],
    };
    expect(problems(most)).toEqual([]);
  });

  it('takes prices in whole kobo from one naira to one billion naira', () => {
    const priced = (price) => problems({ variants: [variantBody({ price })] });
    for (const price of [100, 149_999, 100_000_000_000]) expect(priced(price)).toEqual([]);
    for (const price of [99, 0, -100, 150.5, 100_000_000_001, '1500', Number.NaN]) {
      expect(priced(price)).toEqual(['variants']);
    }
  });

  it('refuses unknown details, a missing detail and a missing version', () => {
    expect(problems({ status: 'published' })).toEqual(['whole']);
    expect(problems({ variants: undefined })).toContain('variants');
    expect(problems({}, productSchema)).toEqual(['version']);
    expect(problems({ version: 1 }, productSchema)).toEqual([]);
  });
});

describe('options', () => {
  const withOptions = (options, variants = variantsFor(options)) => problems({ options, variants });

  it('can be three, with twenty choices each, and a hundred combinations in all', () => {
    expect(withOptions([optionOf(5), optionOf(5, 'Colour'), optionOf(4, 'Cloth')])).toEqual([]);
    expect(withOptions([optionOf(20)])).toEqual([]);
    expect(withOptions([optionOf(21)])).toEqual(['options']);
    expect(withOptions(['A', 'B', 'C', 'D'].map((name) => optionOf(1, name)))).toContain('options');
    expect(withOptions([optionOf(11), optionOf(10, 'Colour')], [])).toEqual(['options']);
  });

  it('cannot repeat a name or a choice, even in other capitals, or be empty', () => {
    expect(withOptions([optionOf(1, 'Size'), optionOf(1, 'size')])).toEqual(['options']);
    expect(withOptions([{ name: 'Size', values: ['L', 'l'] }])).toContain('options');
    expect(withOptions([{ name: 'Size', values: [] }])).toContain('options');
    expect(withOptions([{ name: ' ', values: ['L'] }])).toContain('options');
  });

  it('need every combination exactly once, in any order', () => {
    const all = fourVariants();
    expect(withOptions(SIZE_AND_COLOUR, [...all].reverse())).toEqual([]);
    expect(withOptions(SIZE_AND_COLOUR, all.slice(1))).toEqual(['variants']);
    expect(withOptions(SIZE_AND_COLOUR, [...all.slice(1), all[1]])).toEqual(['variants']);
    expect(withOptions(SIZE_AND_COLOUR, [...all, variantBody({ choices: ['42', 'Red'] })])).toEqual(['variants']);
    expect(withOptions([], [])).toEqual(['variants']);
  });

  it('cannot give two combinations the same stock code', () => {
    const coded = (codes) => fourVariants().map((variant, index) => ({ ...variant, sku: codes[index] }));
    expect(withOptions(SIZE_AND_COLOUR, coded(['A1', 'a1', '', '']))).toEqual(['variants']);
    expect(withOptions(SIZE_AND_COLOUR, coded(['A1', 'A2', '', '']))).toEqual([]);
  });
});

it('the list accepts a known status, a search and a page, and nothing else', () => {
  expect(listQuerySchema.parse({ page: '2' })).toEqual({ search: '', page: 2 });
  for (const query of [{ status: 'gone' }, { page: '0' }, { search: ['a', 'b'] }, { storeId: 'x' }]) {
    expect(listQuerySchema.safeParse(query).success).toBe(false);
  }
});
