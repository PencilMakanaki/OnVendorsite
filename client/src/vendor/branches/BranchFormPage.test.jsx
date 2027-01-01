import { describe, it, expect, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { applicationData, branchData, branchListing, savedBusiness } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

const saved = branchData({ main: true });

function setup({ path = 'new', list = [], post, ...rest } = {}) {
  return renderVendor({
    entry: `/store/branches/${path}`,
    session: vendorSession(),
    application: async () => okReply({ application: applicationData({ business: savedBusiness }) }),
    branches: async () => okReply(branchListing(list)),
    post: post ?? vi.fn(async () => okReply({ branch: saved }, 201)),
    ...rest,
  });
}
const nameBox = () => screen.findByLabelText('Branch name');
const set = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (user, name) => user.click(screen.getByRole('button', { name }));

// Everything the form needs, with Monday copied to the other weekdays.
async function fillIn(user) {
  await nameBox();
  set('Branch name', 'Ikeja shop');
  set('Street address', '1 Test Street');
  set('City or town', 'Ikeja');
  set('State', 'Lagos');
  set('Latitude', '6.6018');
  set('Longitude', '3.3515');
  set('Phone number', '08031234567');
  set('Monday', 'hours');
  set('Monday opens at', '09:00');
  set('Monday closes at', '18:00');
  await press(user, /Copy Monday/);
  set('Saturday', 'all_day');
  set('Sunday', 'closed');
}

describe('adding a branch', () => {
  it('sends the whole branch and returns to the list with a message', async () => {
    const { user, api } = setup();
    await fillIn(user);
    expect(screen.getByText('Monday was copied to Tuesday to Friday.')).toBeInTheDocument();
    await press(user, 'Add branch');

    expect(await screen.findByText(/Ikeja shop was added/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Your branches' })).toHaveFocus();
    const day = { kind: 'hours', open: '09:00', close: '18:00' };
    expect(api.post).toHaveBeenCalledWith('/vendor/store/branches', {
      name: 'Ikeja shop',
      address: { line1: '1 Test Street', city: 'Ikeja', state: 'Lagos' },
      location: { latitude: 6.6018, longitude: 3.3515 },
      phone: '08031234567',
      email: '',
      hours: {
        monday: day,
        tuesday: day,
        wednesday: day,
        thursday: day,
        friday: day,
        saturday: { kind: 'all_day' },
        sunday: { kind: 'closed' },
      },
    });
  });

  it('lists every problem, moves focus to the list, and links to the boxes', async () => {
    const { user, api } = setup();
    await nameBox();
    await press(user, /Copy Monday/);
    expect(screen.getByText('Choose the hours for Monday first.')).toBeInTheDocument();
    await press(user, 'Add branch');
    expect(screen.getByRole('alert')).toHaveFocus();
    await user.click(screen.getByRole('link', { name: 'Choose whether you are open on Sunday' }));
    expect(screen.getByLabelText('Sunday')).toHaveFocus();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('fills in the address from the application only when asked', async () => {
    const { user, api } = setup();
    await nameBox();
    expect(screen.getByLabelText('Street address')).toHaveValue('');
    expect(api.get).not.toHaveBeenCalledWith('/vendor/application');
    await press(user, 'Fill in from my application');
    expect(await screen.findByText(/Check them before you save/)).toBeInTheDocument();
    expect(screen.getByLabelText('Street address')).toHaveValue('2 Test Road');
    expect(screen.getByLabelText('State')).toHaveValue('Oyo');
    expect(screen.getByLabelText('Latitude')).toHaveValue('7.3775');
    expect(screen.getByLabelText('Phone number')).toHaveValue('');
  });

  it('says when the application cannot be read, and offers it only for the first branch', async () => {
    const first = setup({ application: async () => errorReply(500, { code: 'INTERNAL', message: 'Broken.' }) });
    await nameBox();
    await press(first.user, 'Fill in from my application');
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not get your business address');
    first.unmount();

    setup({ list: [saved] });
    await nameBox();
    expect(screen.queryByRole('button', { name: /Fill in/ })).not.toBeInTheDocument();
  });

  it('shows a name that is taken next to its box', async () => {
    const message = 'You already have a branch with this name.';
    const post = async () => errorReply(409, { code: 'BRANCH_NAME_TAKEN', message, fields: { name: message } });
    const { user } = setup({ post });
    await fillIn(user);
    await press(user, 'Add branch');
    expect(await screen.findByRole('link', { name: message })).toBeInTheDocument();
    expect(await nameBox()).toHaveAttribute('aria-invalid', 'true');
  });

  it.each([
    ['was added after all', okReply(branchListing([saved])), /Ikeja shop was added/],
    ['was not added', okReply(branchListing([])), /the branch was not added/],
    ['cannot be known', errorReply(0, { code: 'NETWORK', message: 'Lost.' }), /we do not know if the branch was added/],
  ])('after a lost connection it says honestly when the branch %s', async (_, second, text) => {
    const branches = vi.fn().mockResolvedValueOnce(okReply(branchListing([]))).mockResolvedValue(second);
    const post = async () => errorReply(0, { code: 'NETWORK', message: 'Lost.' });
    const { user } = setup({ branches, post });
    await fillIn(user);
    await press(user, 'Add branch');
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it.each([
    ['suspended', { canEdit: false }, /Your store is suspended/],
    ['at the limit', { limit: 1 }, /the most a store can have/],
  ])('shows no form when the store is %s', async (_, overrides, text) => {
    setup({ branches: async () => okReply(branchListing([saved], overrides)) });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});

describe('editing a branch', () => {
  it('starts with the saved details, and sends them with the change', async () => {
    const { user, api } = setup({ path: 'b1', list: [saved] });
    expect(await nameBox()).toHaveValue('Ikeja shop');
    expect(screen.getByLabelText('Friday closes at')).toHaveDisplayValue('2:00 am (next day)');
    expect(screen.queryByLabelText('Sunday opens at')).not.toBeInTheDocument();
    set('City or town', 'Yaba');
    await press(user, 'Save changes');
    expect(await screen.findByText(/Ikeja shop was saved/)).toBeInTheDocument();
    const [path, body] = api.post.mock.calls[0];
    expect(path).toBe('/vendor/store/branches/b1');
    expect(body).toMatchObject({ name: 'Ikeja shop', address: { city: 'Yaba' }, hours: saved.hours });
  });

  it('says when the branch does not exist', async () => {
    setup({ path: 'nope', list: [saved] });
    expect(await screen.findByText('We could not find that branch.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('closes the form, with focus on the heading, when the store was just suspended', async () => {
    const branches = vi
      .fn()
      .mockResolvedValueOnce(okReply(branchListing([saved])))
      .mockResolvedValue(okReply(branchListing([saved], { canEdit: false })));
    const post = async () => errorReply(403, { code: 'STORE_SUSPENDED', message: 'Suspended.' });
    const { user } = setup({ path: 'b1', branches, post });
    await nameBox();
    await press(user, 'Save changes');
    expect(await screen.findByText(/Your store is suspended/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Edit a branch' })).toHaveFocus());
  });

  it('has no automatic accessibility violations, with and without errors', async () => {
    const { container, user } = setup({ path: 'b1', list: [saved] });
    await nameBox();
    expect(await checkAccessibility(container)).toEqual([]);
    set('Branch name', '');
    await press(user, 'Save changes');
    expect(await checkAccessibility(container)).toEqual([]);
  });
});
