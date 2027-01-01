import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { branchData, branchListing } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

const main = branchData({ main: true });
const other = branchData({ id: 'b2', name: 'Yaba shop', email: 'yaba@example.com' });
const closed = branchData({ id: 'b3', name: 'Old shop', status: 'closed' });

// Each list is one answer of the server. The last one repeats.
function setup(lists, { post, ...overrides } = {}) {
  const branches = vi.fn();
  lists.forEach((list, index) => {
    const reply = okReply(branchListing(list, overrides));
    if (index === lists.length - 1) branches.mockResolvedValue(reply);
    else branches.mockResolvedValueOnce(reply);
  });
  return renderVendor({ entry: '/store/branches', session: vendorSession(), branches, post });
}
const heading = (name) => screen.findByRole('heading', { level: 2, name });
const button = (name) => screen.getByRole('button', { name });
const item = (name) => within(screen.getByRole('heading', { level: 2, name }).closest('li'));

describe('BranchesPage', () => {
  it('invites a vendor without branches to add one', async () => {
    setup([[]]);
    expect(await screen.findByText('You have not added a branch yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add a branch' })).toHaveAttribute('href', '/store/branches/new');
  });

  it('shows each branch in words, with the buttons that fit it', async () => {
    setup([[main, other, closed]]);
    await heading('Ikeja shop');
    expect(screen.getByText('You have 3 of up to 20 branches.')).toBeInTheDocument();

    const first = item('Ikeja shop');
    expect(first.getByText('Open for business, main branch')).toBeInTheDocument();
    expect(first.getByText('1 Test Street, Ikeja, Lagos')).toBeInTheDocument();
    expect(first.getByText('Monday to Thursday: 9:00 am to 6:00 pm')).toBeInTheDocument();
    expect(first.getByText('Not checked')).toBeInTheDocument();
    expect(first.getByText(/first make another open branch the main one/)).toBeInTheDocument();
    expect(first.queryByRole('button')).not.toBeInTheDocument();
    expect(first.getByRole('link', { name: 'Edit Ikeja shop' })).toHaveAttribute('href', '/store/branches/b1');

    expect(item('Yaba shop').getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Make main branch Yaba shop',
      'Close… Yaba shop',
    ]);
    expect(item('Old shop').getAllByRole('button').map((b) => b.textContent)).toEqual(['Reopen Old shop']);
  });

  it('asks before closing, and moves focus to the question and back', async () => {
    const { user, api } = setup([[main, other]]);
    await heading('Yaba shop');
    await user.click(button('Close… Yaba shop'));
    expect(screen.getByText(/^Close Yaba shop\?/)).toHaveFocus();
    await user.click(button('Keep it open Yaba shop'));
    expect(button('Close… Yaba shop')).toHaveFocus();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('closes a branch, says so, and leaves focus on its name', async () => {
    const { user, api } = setup([[main, other], [main, { ...other, status: 'closed' }]]);
    await heading('Yaba shop');
    await user.click(button('Close… Yaba shop'));
    await user.click(button('Close branch Yaba shop'));

    expect(await screen.findByText('Success: Yaba shop is closed.')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/vendor/store/branches/b2/close', {});
    expect(await screen.findByRole('button', { name: 'Reopen Yaba shop' })).toBeInTheDocument();
    expect(await heading('Yaba shop')).toHaveFocus();
  });

  it('lets the only open branch be closed, even though it is the main one', async () => {
    setup([[main, closed]]);
    await heading('Ikeja shop');
    expect(button('Close… Ikeja shop')).toBeInTheDocument();
  });

  it.each([
    ['Make main branch Yaba shop', 'make-main', [{ ...other, main: true }, { ...main, main: false }], 'Yaba shop is now your main branch.', 'b2', 'Yaba shop'],
    ['Reopen Old shop', 'reopen', [main, other, { ...closed, status: 'open' }], 'Old shop is open.', 'b3', 'Old shop'],
  ])('"%s" works, and focus stays with the branch when the list changes', async (name, action, after, text, id, branchName) => {
    const { user, api } = setup([[main, other, closed], after]);
    await heading('Ikeja shop');
    await user.click(button(name));
    expect(await screen.findByText(`Success: ${text}`)).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith(`/vendor/store/branches/${id}/${action}`, {});
    await waitFor(() => expect(screen.queryByRole('button', { name })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: branchName })).toHaveFocus());
  });

  it('keeps the question after a lost connection, so it can be tried again', async () => {
    const post = async () => errorReply(0, { code: 'NETWORK', message: 'We could not reach the server.' });
    const { user } = setup([[main, other]], { post });
    await heading('Yaba shop');
    await user.click(button('Close… Yaba shop'));
    await user.click(button('Close branch Yaba shop'));
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not reach the server.');
    expect(button('Close branch Yaba shop')).toHaveFocus();
  });

  it('loads the list again when it was out of date', async () => {
    const post = async () => errorReply(409, { code: 'MAIN_BRANCH', message: 'This is your main branch.' });
    const { user } = setup([[main, other], [{ ...other, main: true }, { ...main, main: false }]], { post });
    await heading('Yaba shop');
    await user.click(button('Close… Yaba shop'));
    await user.click(button('Close branch Yaba shop'));
    expect(await screen.findByRole('alert')).toHaveTextContent('This is your main branch.');
    await waitFor(() => expect(item('Yaba shop').getByText('Open for business, main branch')).toBeInTheDocument());
    expect(await heading('Yaba shop')).toHaveFocus();
  });

  it('shows a suspended vendor their branches without any way to change them', async () => {
    setup([[main, other]], { canEdit: false });
    await heading('Ikeja shop');
    expect(screen.getByText(/Your store is suspended/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Edit|Add/ })).not.toBeInTheDocument();
    expect(item('Yaba shop').queryByRole('button')).not.toBeInTheDocument();
  });

  it('does not offer another branch at the limit', async () => {
    setup([[main, other]], { limit: 2 });
    expect(await screen.findByText('You have 2 of up to 2 branches.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add a branch' })).not.toBeInTheDocument();
  });

  it('can try again after the list fails to load', async () => {
    const branches = vi
      .fn()
      .mockResolvedValueOnce(errorReply(500, { code: 'INTERNAL', message: 'Broken.' }))
      .mockResolvedValue(okReply(branchListing([main])));
    const { user } = renderVendor({ entry: '/store/branches', session: vendorSession(), branches });
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your branches');
    await user.click(button('Try again'));
    await heading('Ikeja shop');
    expect(screen.getByRole('heading', { level: 1, name: 'Your branches' })).toHaveFocus();
  });

  it('has no automatic accessibility violations, also while asking', async () => {
    const { container, user } = setup([[main, other, closed]]);
    await heading('Ikeja shop');
    expect(await checkAccessibility(container)).toEqual([]);
    await user.click(button('Close… Yaba shop'));
    expect(await checkAccessibility(container)).toEqual([]);
  });
});
