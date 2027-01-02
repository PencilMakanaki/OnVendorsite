import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { mediaListing, pictureData, productData, productListing } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

const library = [
  pictureData('p1'),
  pictureData('p2', { description: 'Blue bag' }),
  pictureData('p3', { description: 'Green hat' }),
];

// "product" is what the server has for /store/products/d1.
function setup({ product = productData(), isNew = false, media = library, canEdit = true, ...rest } = {}) {
  return renderVendor({
    entry: isNew ? '/store/products/new' : '/store/products/d1',
    session: vendorSession(),
    media: async () => okReply(mediaListing(media)),
    products: async (path) => okReply(path === '/d1' ? { product, canEdit } : productListing()),
    ...rest,
  });
}
const box = (label) => screen.findByLabelText(label);
const button = (name) => screen.getByRole('button', { name });
const confirmBox = () => screen.getByLabelText('These photos show the real item I am selling');
const warns = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe('adding a product', () => {
  it('saves a draft with only a name, and goes on at its own address', async () => {
    const saved = productData({ name: 'Bag', problems: { description: 'Write a description.' } });
    const post = vi.fn(async () => okReply({ product: saved }, 201));
    const { user } = setup({ isNew: true, product: saved, post });
    await user.type(await box('Product name'), 'Bag');
    expect(screen.queryByRole('heading', { name: 'Publishing' })).not.toBeInTheDocument();
    await user.click(button('Save draft'));
    expect(await screen.findByText(/Your draft is saved/)).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/vendor/store/products', {
      name: 'Bag',
      description: '',
      categorySlug: '',
      condition: '',
      brand: '',
      photoIds: [],
      photosConfirmed: false,
      options: [],
      variants: [{ choices: [], price: null, sku: '', active: true }],
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Edit a product' })).toHaveFocus();
    await user.click(await screen.findByRole('link', { name: 'Write a description.' }));
    expect(screen.getByLabelText(/^Description/)).toHaveFocus();
  });

  it('asks for the name and a real price before sending anything', async () => {
    const { user, api } = setup({ isNew: true });
    await user.type(await box('Price in naira'), '15.000');
    await user.click(button('Save draft'));
    expect(await screen.findByRole('alert')).toHaveFocus();
    await user.click(screen.getByRole('link', { name: 'Enter the product name' }));
    expect(await box('Product name')).toHaveFocus();
    expect(screen.getByRole('link', { name: /^Enter the price in naira/ })).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('says when the store is full', async () => {
    setup({
      isNew: true,
      products: async () => okReply(productListing([], { limit: 2, counts: { draft: 1, published: 1, archived: 0 } })),
    });
    expect(await screen.findByText(/You have 2 products, which is the most/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Product name')).not.toBeInTheDocument();
  });
});

describe('changing a product', () => {
  it('sends the version and the exact price, and warns while something is not saved', async () => {
    const post = vi.fn(async (path, body) =>
      okReply({ product: productData({ version: 2, variants: [{ ...body.variants[0], id: 'v1' }] }) })
    );
    const { user } = setup({ post });
    const price = await box('Price in naira');
    expect(price).toHaveValue('15,000');
    expect(warns()).toBe(false);
    await user.clear(price);
    await user.type(price, '20000.50');
    expect(warns()).toBe(true);
    await user.click(button('Save draft'));
    expect(await screen.findByText('Success: your changes are saved.')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(
      '/vendor/store/products/d1',
      expect.objectContaining({
        version: 1,
        variants: [{ choices: [], price: 2000050, sku: '', active: true }],
      })
    );
    expect(price).toHaveValue('20,000.50');
    expect(warns()).toBe(false);

    await user.type(await box('Product name'), 's');
    await user.click(button('Save draft'));
    await waitFor(() => expect(post).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ version: 2 })));
  });

  it('keeps the typing when another tab was first, until the latest version is asked for', async () => {
    const products = vi
      .fn()
      .mockResolvedValueOnce(okReply({ product: productData(), canEdit: true }))
      .mockResolvedValue(okReply({ product: productData({ name: 'Newer name', version: 5 }), canEdit: true }));
    const post = async () => errorReply(409, { code: 'PRODUCT_CHANGED', message: 'Changed.' });
    const { user } = setup({ products, post });
    await user.type(await box('Product name'), ' XL');
    await user.click(button('Save draft'));
    expect(await screen.findByRole('alert')).toHaveTextContent('changed somewhere else');
    expect(await box('Product name')).toHaveValue('Red running shoe XL');
    await user.click(button('Load the latest version'));
    await waitFor(async () => expect(await box('Product name')).toHaveValue('Newer name'));
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('shows what a published product must keep, at the right boxes', async () => {
    const post = async () =>
      errorReply(422, {
        code: 'PRODUCT_INCOMPLETE',
        message: 'Missing details.',
        fields: { variants: 'Enter a price.', photoIds: 'Add at least one photo.' },
      });
    const { user } = setup({ product: productData({ status: 'published', canDelete: false }), post });
    await user.clear(await box('Price in naira'));
    await user.click(button('Save and update'));
    expect(await screen.findByRole('alert')).toHaveFocus();
    await user.click(screen.getByRole('link', { name: 'Add at least one photo.' }));
    expect(screen.getByRole('heading', { name: 'Photos' })).toHaveFocus();
    expect(await box('Price in naira')).toHaveAccessibleDescription(/Enter a price\./);
  });

  it('only shows a product of a suspended store, options included, and says when one that is not there', async () => {
    const first = setup({ canEdit: false });
    expect(await screen.findByText(/Your store is suspended/)).toBeInTheDocument();
    expect(screen.getByText('₦15,000')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Red shoe' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save|Publish|Delete/ })).not.toBeInTheDocument();
    first.unmount();

    const second = setup({
      canEdit: false,
      product: productData({
        options: [{ name: 'Size', values: ['40'] }],
        variants: [{ id: 'v1', choices: ['40'], price: null, sku: '', active: false }],
      }),
    });
    expect(await screen.findByText(/Your store is suspended/)).toBeInTheDocument();
    expect(screen.getByText('Price for 40')).toBeInTheDocument();
    expect(screen.queryByLabelText('Product name')).not.toBeInTheDocument();
    second.unmount();

    setup({ products: async () => errorReply(404, { code: 'PRODUCT_NOT_FOUND', message: 'We could not find that product.' }) });
    expect(await screen.findByText('We could not find that product.')).toBeInTheDocument();
  });
});

describe('the photos', () => {
  const names = () => [...document.querySelectorAll('.product-photos p')].map((item) => item.textContent);

  it('are ticked in the library and put in order with buttons, with focus on the moved photo', async () => {
    const { user } = setup();
    await user.click(await screen.findByRole('checkbox', { name: 'Blue bag' }));
    await user.click(screen.getByRole('checkbox', { name: 'Green hat' }));
    expect(names()).toEqual(['Main photo: Red shoe', 'Photo 2: Blue bag', 'Photo 3: Green hat']);
    await user.click(button('Make main Green hat'));
    expect(names()).toEqual(['Main photo: Green hat', 'Photo 2: Red shoe', 'Photo 3: Blue bag']);
    expect(screen.getByText('Green hat is now the main photo.')).toHaveAttribute('role', 'status');
    expect(document.activeElement).toHaveTextContent('Main photo: Green hat');
    await user.click(button('Move earlier Blue bag'));
    expect(document.activeElement).toHaveTextContent('Photo 2: Blue bag');
    await user.click(button('Move later Green hat'));
    expect(names()).toEqual(['Main photo: Blue bag', 'Photo 2: Green hat', 'Photo 3: Red shoe']);
    await user.click(button('Take out Red shoe'));
    expect(screen.getByRole('heading', { name: 'Photos' })).toHaveFocus();
    expect(screen.getByRole('checkbox', { name: 'Red shoe' })).not.toBeChecked();
  });

  it('must be confirmed again after choosing others, and the page says so', async () => {
    const { user } = setup({ product: productData({ photos: library.slice(0, 2) }) });
    await user.click(await screen.findByRole('button', { name: 'Make main Blue bag' }));
    expect(confirmBox()).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'Green hat' }));
    expect(confirmBox()).not.toBeChecked();
    expect(screen.getByText('Green hat is photo 3. Confirm the photos again below.')).toBeInTheDocument();
  });

  it('are eight at most, and only uploads are offered', async () => {
    const nine = Array.from({ length: 9 }, (_, i) => pictureData(`n${i}`, { description: `View ${i}` }));
    const stock = pictureData('s1', { description: 'Stock view', source: 'pexels' });
    const { user } = setup({ media: [...nine, stock], product: productData({ photos: nine.slice(0, 8) }) });
    await user.click(await screen.findByRole('checkbox', { name: 'View 8' }));
    expect(screen.getByRole('checkbox', { name: 'View 8' })).not.toBeChecked();
    expect(screen.getByText(/You have chosen 8 photos, which is the most/)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Stock view' })).not.toBeInTheDocument();
  });

  it('can be searched without saving, and loaded again after an upload in another tab', async () => {
    const media = vi
      .fn()
      .mockResolvedValueOnce(okReply(mediaListing(library)))
      .mockResolvedValue(okReply(mediaListing([...library.slice(1), pictureData('p4', { description: 'New view' })])));
    const { user, api } = renderVendor({
      entry: '/store/products/d1',
      session: vendorSession(),
      media,
      products: async () => okReply({ product: productData(), canEdit: true }),
    });
    await user.type(await box('Search your library'), 'hat{Enter}');
    expect(screen.queryByRole('checkbox', { name: 'Blue bag' })).not.toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    await user.clear(await box('Search your library'));
    await user.click(button('Load my pictures again'));
    expect(await screen.findByRole('checkbox', { name: 'New view' })).toBeInTheDocument();
    expect(screen.getByText(/A photo you had chosen was deleted there/)).toBeInTheDocument();
    expect(names()).toEqual([]);
  });
});

describe('publishing, archiving and deleting', () => {
  it('publishes what is saved, and moves focus because the button has gone', async () => {
    const post = vi.fn(async () =>
      okReply({ product: productData({ status: 'published', canDelete: false, version: 2 }) })
    );
    const { user } = setup({ post });
    await user.type(await box('Product name'), 's');
    await user.click(button('Publish product'));
    expect(await screen.findByRole('alert')).toHaveTextContent('You have changes that are not saved.');
    expect(post).not.toHaveBeenCalled();

    await user.type(await box('Product name'), '{Backspace}');
    await user.click(button('Publish product'));
    expect(await screen.findByText('Success: the product is published.')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/vendor/store/products/d1/publish', {});
    expect(screen.getByRole('heading', { name: 'Publishing' })).toHaveFocus();
    expect(screen.getByText('Status: Published.')).toBeInTheDocument();
    expect(button('Save and update')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete draft…' })).not.toBeInTheDocument();
  });

  it('asks before archiving, and goes back to the button after a no', async () => {
    const post = vi.fn(async () => okReply({ product: productData({ status: 'archived', canDelete: false }) }));
    const { user } = setup({ product: productData({ status: 'published', canDelete: false }), post });
    await user.click(await screen.findByRole('button', { name: 'Archive product…' }));
    expect(screen.getByText(/^Archive Red running shoe\?/)).toHaveFocus();
    await user.click(button('Keep it published'));
    expect(button('Archive product…')).toHaveFocus();
    await user.click(button('Archive product…'));
    await user.click(button('Archive product'));
    expect(await screen.findByText('Success: the product is archived.')).toBeInTheDocument();
    expect(button('Publish again')).toBeInTheDocument();
  });

  it.each([
    ['it works', okReply()],
    ['it was already gone', errorReply(404, { code: 'PRODUCT_NOT_FOUND', message: 'Not found.' })],
  ])('deletes a draft after a yes, and says so in the list, when %s', async (_, answer) => {
    const { user, api } = setup({ post: async () => answer });
    await user.click(await screen.findByRole('button', { name: 'Delete draft…' }));
    expect(api.post).not.toHaveBeenCalled();
    await user.click(button('Delete draft'));
    expect(await screen.findByText(/Red running shoe was deleted/)).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/vendor/store/products/d1/remove', {});
    expect(screen.getByRole('heading', { level: 1, name: 'Your products' })).toHaveFocus();
  });
});

it('has no automatic accessibility violations, also with errors and a question open', async () => {
  const { user, container } = setup({ product: productData({ problems: { condition: 'Choose the condition.' } }) });
  await user.clear(await box('Product name'));
  await user.click(button('Delete draft…'));
  await user.click(button('Save draft'));
  await screen.findByRole('alert');
  await checkAccessibility(container);
});
