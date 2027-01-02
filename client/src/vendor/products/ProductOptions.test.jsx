import { describe, it, expect, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { mediaListing, pictureData, productData } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

const sizes = productData({
  options: [{ name: 'Size', values: ['40', '41'] }],
  variants: [
    { id: 'v1', choices: ['40'], price: 1500000, sku: 'S40', active: true },
    { id: 'v2', choices: ['41'], price: 1600000, sku: '', active: true },
  ],
});

// The server answers a save with what was sent.
const echo = (product) => async (path, { version, photoIds, photosConfirmed, variants, ...body }) =>
  okReply({
    product: {
      ...product,
      ...body,
      version: version + 1,
      variants: variants.map((variant, i) => ({ id: `v${i}`, ...variant })),
    },
  });
const setup = ({ product = productData(), post = vi.fn(echo(product)) } = {}) => ({
  post,
  ...renderVendor({
    entry: '/store/products/d1',
    session: vendorSession(),
    media: async () => okReply(mediaListing([pictureData('p1')])),
    products: async () => okReply({ product, canEdit: true }),
    post,
  }),
});
const button = (name) => screen.getByRole('button', { name });
const box = (name) => screen.getByRole('textbox', { name });
const ready = () => screen.findByRole('heading', { name: 'Options' });
const sent = (post) => post.mock.calls[0][1];

describe('adding options', () => {
  it('turns one price into combinations, with focus ready for the next step', async () => {
    const { user, post } = setup();
    await ready();
    await user.click(button('Add an option'));
    expect(box('Option name')).toHaveFocus();
    expect(box('Price in naira')).toHaveValue('15,000');
    await user.type(box('Option name'), 'Size');
    await user.type(box('New choice for Size'), ' 40 {Enter}');
    expect(box('New choice for Size')).toHaveFocus();
    expect(box('New choice for Size')).toHaveValue('');
    expect(screen.getByText('40 is added. There is 1 combination.')).toHaveAttribute('role', 'status');
    await user.type(box('New choice for Size'), '41');
    await user.click(button('Add choice to Size'));
    expect(screen.getByText('41 is added. There are 2 combinations.')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();

    expect(screen.queryByRole('textbox', { name: 'Price in naira' })).not.toBeInTheDocument();
    expect(box('Price for 40')).toHaveValue('15,000');
    expect(box('Price for 41')).toHaveValue('');
    await user.type(box('Price for 41'), '16,000.50');
    await user.type(box('Stock code for 41'), 'S41');
    await user.click(screen.getByRole('checkbox', { name: 'For sale: 40' }));
    await user.click(button('Save draft'));
    expect(await screen.findByText('Success: your changes are saved.')).toBeInTheDocument();
    expect(sent(post)).toMatchObject({
      options: [{ name: 'Size', values: ['40', '41'] }],
      variants: [
        { choices: ['40'], price: 1500000, sku: '', active: false },
        { choices: ['41'], price: 1600050, sku: 'S41', active: true },
      ],
    });
    // The form goes on with what the server answered.
    expect(box('Price for 41')).toHaveValue('16,000.50');
    expect(screen.getByRole('checkbox', { name: 'For sale: 40' })).not.toBeChecked();
  });

  it('refuses a choice that is already there, at once and in the box', async () => {
    const { user } = setup({ product: sizes });
    await ready();
    await user.type(box('New choice for Size'), '41{Enter}');
    expect(box('New choice for Size')).toHaveFocus();
    expect(box('New choice for Size')).toHaveAccessibleDescription('Error: 41 is already there');
    expect(screen.getByText('41 is already there', { selector: '[role="status"]' })).toBeInTheDocument();
    await user.type(box('New choice for Size'), '{Backspace}2');
    expect(box('New choice for Size')).not.toHaveAttribute('aria-invalid');
  });

  it('stops at three options', async () => {
    const { user } = setup({ product: sizes });
    await ready();
    await user.click(button('Add another option'));
    await user.click(button('Add another option'));
    expect(screen.getByRole('group', { name: 'Option 3' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Add an/ })).not.toBeInTheDocument();
  });

  it('does not save unfinished options, and links to each box', async () => {
    const { user, post } = setup({ product: sizes });
    await ready();
    await user.click(button('Add another option'));
    await user.type(box('New choice for Size'), '42');
    await user.click(button('Save draft'));
    const summary = within(await screen.findByRole('alert'));
    expect(summary.getAllByRole('link').map((link) => link.textContent)).toEqual([
      '42 is not added yet. Choose Add choice, or clear the box',
      'Enter the option name, or remove the option',
      'Add at least one choice, or remove the option',
    ]);
    await user.click(summary.getAllByRole('link')[0]);
    expect(box('New choice for Size')).toHaveFocus();
    expect(post).not.toHaveBeenCalled();
  });
});

describe('removing choices and options', () => {
  it('says so, keeps focus on the page, and brings a price back with its choice', async () => {
    const { user } = setup({ product: sizes });
    await ready();
    await user.click(button('Remove 41'));
    expect(screen.getByText('41 is removed. There is 1 combination.')).toBeInTheDocument();
    expect(screen.getByText('Choices for Size: 1')).toHaveFocus();
    await user.type(box('New choice for Size'), '41{Enter}');
    expect(box('Price for 41')).toHaveValue('16,000');

    await user.click(button('Remove option Size'));
    expect(screen.getByRole('heading', { name: 'Options' })).toHaveFocus();
    expect(screen.getByText('Size is removed. The product has one price.')).toBeInTheDocument();
    expect(box('Price in naira')).toHaveValue('15,000');
    expect(box(/^Stock code/)).toHaveValue('S40');
  });
});

describe('one price for all', () => {
  it('fills every price, and refuses a wrong one without changing any', async () => {
    const { user, post } = setup({ product: sizes });
    await ready();
    const all = box('One price for all, in naira');
    await user.type(all, 'cheap');
    await user.click(button('Use one price for all'));
    expect(all).toHaveFocus();
    expect(all).toHaveAccessibleDescription(/Enter the price in naira/);
    expect(box('Price for 40')).toHaveValue('15,000');
    await user.clear(all);
    await user.type(all, '2500{Enter}');
    expect(screen.getByText('All 2 prices are now ₦2,500.')).toHaveAttribute('role', 'status');
    expect(box('Price for 41')).toHaveValue('2500');
    await user.click(button('Save draft'));
    await screen.findByText('Success: your changes are saved.');
    expect(sent(post).variants.map(({ price }) => price)).toEqual([250000, 250000]);
  });
});

it('shows a refusal of the server at the combination it is about', async () => {
  const post = async () =>
    errorReply(422, {
      code: 'PRODUCT_INCOMPLETE',
      message: 'Missing.',
      fields: { variants: 'Enter a price for every combination that is for sale.' },
    });
  const { user } = setup({ product: { ...sizes, status: 'published', canDelete: false }, post });
  await ready();
  await user.clear(box('Price for 41'));
  await user.click(button('Save and update'));
  await user.click(await screen.findByRole('link', { name: /^Enter a price for every/ }));
  expect(box('Price for 41')).toHaveFocus();
  expect(box('Price for 41')).toHaveAttribute('aria-invalid', 'true');
});

it('has no automatic accessibility violations, also with errors', async () => {
  const { user, container } = setup({ product: sizes });
  await ready();
  await user.click(button('Add another option'));
  await user.type(box('Price for 41'), 'x');
  await user.click(button('Save draft'));
  await screen.findByRole('alert');
  await checkAccessibility(container);
});
