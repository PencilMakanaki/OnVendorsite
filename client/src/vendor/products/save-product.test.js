import { describe, it, expect, vi } from 'vitest';
import { productData, productLine, productListing } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { productValues } from './product-form.js';
import { saveProduct } from './save-product.js';

const lost = errorReply(0, { code: 'NETWORK', message: 'We could not reach the server.' });
const fakeApi = (answer) => ({ post: vi.fn(async () => lost), get: vi.fn(async () => answer) });

describe('a lost connection while adding', () => {
  const values = { ...productValues(null), name: ' Blue  bag ' };
  const old = productLine({ id: 'old', name: 'Blue bag' });
  const listing = productListing([old]);
  const add = (answer) => saveProduct(fakeApi(answer), { product: null, listing, values });

  it('finds the product when it was added after all', async () => {
    const added = productLine({ id: 'new', name: 'Blue bag' });
    expect(await add(okReply(productListing([added, old])))).toEqual({ product: added });
  });

  it('does not take an older or another product for the new one', async () => {
    const other = productLine({ id: 'new', name: 'Green bag' });
    for (const list of [[old], [other, old]]) {
      expect((await add(okReply(productListing(list)))).error.code).toBe('LOST');
    }
  });

  it('says so when nobody can know', async () => {
    expect((await add(lost)).error.code).toBe('UNSURE');
  });
});

describe('a lost connection while changing', () => {
  const product = productData({ version: 3 });
  const values = { ...productValues(product), description: 'New  text ' };
  const change = (latest) =>
    saveProduct(fakeApi(latest ? okReply({ product: latest }) : lost), { product, values });

  it('knows whether the change was saved, was not saved, or someone else changed it', async () => {
    const saved = productData({ version: 4, description: 'New text' });
    expect(await change(saved)).toEqual({ product: saved });
    expect((await change(product)).error.code).toBe('LOST');
    expect((await change(productData({ version: 4, name: 'Other' }))).error.code).toBe('PRODUCT_CHANGED');
    expect((await change(null)).error).toEqual(lost.error);
  });
});
