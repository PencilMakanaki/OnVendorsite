import { describe, it, expect } from 'vitest';
import { productData } from '../../test/application-data.js';
import { formatPrice, priceText, readPrice } from './money.js';
import { movePhoto, productBody, productProblems, productValues, toFormFields, withPhotos } from './product-form.js';

describe('prices', () => {
  it.each([
    ['15000', 1500000],
    ['15,000', 1500000],
    [' ₦ 1,500,000 ', 150000000],
    ['N15000.5', 1500050],
    ['ngn 19.99', 1999],
    // 1.15 and 4.35 times 100 are not whole numbers in floating point.
    ['1.15', 115],
    ['4.35', 435],
    ['1', 100],
    ['1,000,000,000', 100000000000],
    ['', null],
    ['  ', null],
  ])('reads "%s" as %s kobo', (text, kobo) => {
    expect(readPrice(text)).toEqual({ kobo });
  });

  it.each(['abc', '15.000', '1,50', '15,00,000', '-5', '1e5', '5.', '0', '0.99', '₦', '1,000,000,000.01', '9'.repeat(400)])(
    'refuses "%s"',
    (text) => {
      expect(readPrice(text).problem).toMatch(/^Enter/);
    }
  );

  it('come back from kobo exactly as they went in', () => {
    for (const kobo of [100, 101, 1999, 1500050, 99999999999, 100000000000]) {
      expect(readPrice(priceText(kobo))).toEqual({ kobo });
    }
    expect(formatPrice(1500000)).toBe('₦15,000');
    expect(formatPrice(1500005)).toBe('₦15,000.05');
  });
});

describe('the product form', () => {
  it('sends the whole product, with the price in kobo', () => {
    const values = { ...productValues(productData()), cells: { '[]': { price: '20,000.50', sku: 'RS-1', active: false } } };
    expect(productBody(values)).toEqual({
      name: 'Red running shoe',
      description: 'Light shoes.',
      categorySlug: 'fashion',
      condition: 'new',
      brand: '',
      photoIds: ['p1'],
      photosConfirmed: true,
      options: [],
      variants: [{ choices: [], price: 2000050, sku: 'RS-1', active: true }],
    });
    expect(productBody({ ...values, photoIds: [] }).photosConfirmed).toBe(false);
  });

  it('needs only a name, and explains what is too long or not a price', () => {
    expect(productProblems({ ...productValues(null), name: 'Bag' })).toEqual({});
    expect(
      productProblems({
        ...productValues(null),
        name: ' ',
        description: 'a'.repeat(5001),
        brand: 'a'.repeat(81),
        cells: { '[]': { price: 'cheap', sku: 'a'.repeat(41), active: true } },
      })
    ).toEqual({
      name: 'Enter the product name',
      description: 'The description must be 5,000 characters or fewer. It has 5,001',
      brand: 'The brand must be 80 characters or fewer. It has 81',
      'sku-0': 'The stock code must be 40 characters or fewer. It has 41',
      'price-0': 'Enter the price in naira, for example 15,000 or 15000.50',
    });
  });

  it('puts the messages of the server at the right boxes', () => {
    const values = productValues(null);
    expect(
      toFormFields({ variants: 'A', 'variants.0.sku': 'B', 'photoIds.0': 'C', name: 'D' }, values)
    ).toEqual({ 'price-0': 'A', 'sku-0': 'B', photoIds: 'C', name: 'D' });
    expect(toFormFields({ 'variants.3.price': 'E' }, values)).toEqual({ 'price-3': 'E' });
    expect(toFormFields(undefined, values)).toEqual({});
  });

  it('keeps the confirmation for another order of the photos, but not for other photos', () => {
    const values = { photoIds: ['a', 'b', 'c'], photosConfirmed: true };
    expect(movePhoto(values.photoIds, 'c', 0)).toEqual(['c', 'a', 'b']);
    expect(movePhoto(values.photoIds, 'a', 1)).toEqual(['b', 'a', 'c']);
    expect(withPhotos(values, ['c', 'a', 'b']).photosConfirmed).toBe(true);
    for (const photoIds of [['a', 'b'], ['a', 'b', 'd'], ['a', 'b', 'c', 'd']]) {
      expect(withPhotos(values, photoIds)).toEqual({ photoIds, photosConfirmed: false });
    }
  });
});
