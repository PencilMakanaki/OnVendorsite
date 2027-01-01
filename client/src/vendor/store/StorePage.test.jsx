import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { storeData } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

function setup({ store = storeData(), ...rest } = {}) {
  return renderVendor({
    entry: '/store',
    session: vendorSession(),
    store: async () => okReply({ store }),
    post: vi.fn(async () => okReply({ store })),
    ...rest,
  });
}
const short = () => screen.findByLabelText(/Short description/);
const about = () => screen.getByLabelText(/About your store/);
const save = (user) => user.click(screen.getByRole('button', { name: 'Save store profile' }));
const SAVED = 'Success: your store profile is saved.';

function closingWarns() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('StorePage', () => {
  it('shows the locked details as text and the saved descriptions in boxes', async () => {
    setup({ store: storeData({ shortDescription: 'Shoes.', about: 'Since 2010.' }) });
    expect(await short()).toHaveValue('Shoes.');
    expect(about()).toHaveValue('Since 2010.');
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    for (const text of ['Test Shop', 'Fashion', 'test-shop', 'Active']) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(document.title).toContain('Store profile');
  });

  it('saves, says so, and warns before closing only while something is unsaved', async () => {
    const { user, api } = setup();
    await user.type(await short(), 'Shoes');
    await user.type(about(), 'Line one{enter}Line two');
    expect(closingWarns()).toBe(true);
    await save(user);

    expect((await screen.findByText(SAVED)).closest('[role="status"]')).not.toBeNull();
    expect(api.post).toHaveBeenCalledWith('/vendor/store/profile', {
      shortDescription: 'Shoes',
      about: 'Line one\nLine two',
    });
    expect(closingWarns()).toBe(false);
    expect(screen.getByRole('button', { name: 'Save store profile' })).toHaveFocus();

    await user.type(about(), '!');
    expect(screen.queryByText(SAVED)).not.toBeInTheDocument();
    expect(closingWarns()).toBe(true);
  });

  it('can clear a description', async () => {
    const { user, api } = setup({ store: storeData({ shortDescription: 'Shoes.' }) });
    await user.clear(await short());
    await save(user);
    await screen.findByText(SAVED);
    expect(api.post).toHaveBeenCalledWith('/vendor/store/profile', { shortDescription: '', about: '' });
  });

  it('refuses a text that is too long before asking the server, without cutting it', async () => {
    const { user, api } = setup();
    await user.click(await short());
    await user.paste('a'.repeat(165));
    expect(await short()).toHaveValue('a'.repeat(165));
    await save(user);

    const link = screen.getByRole('link', {
      name: 'The short description must be 160 characters or fewer. It has 165',
    });
    expect(screen.getByRole('alert')).toHaveFocus();
    await user.click(link);
    expect(await short()).toHaveFocus();
    expect(await short()).toHaveAttribute('aria-invalid', 'true');
    expect(await short()).toHaveAccessibleDescription(/It has 165/);
    expect(api.post).not.toHaveBeenCalled();
  });

  it('shows problems from the server and keeps what was typed', async () => {
    const post = vi
      .fn()
      .mockResolvedValueOnce(errorReply(400, { code: 'VALIDATION_FAILED', message: 'No.', fields: { about: 'Not allowed.' } }))
      .mockResolvedValueOnce(errorReply(0, { code: 'NETWORK', message: 'We could not reach the server.' }))
      .mockResolvedValue(okReply({}));
    const { user } = setup({ post });
    await user.type(await short(), 'Shoes');
    await save(user);
    expect(await screen.findByRole('link', { name: 'Not allowed.' })).toBeInTheDocument();
    await save(user);
    expect(await screen.findByText(/We could not reach the server/)).toBeInTheDocument();
    expect(await short()).toHaveValue('Shoes');
    await save(user);
    expect(await screen.findByText(SAVED)).toBeInTheDocument();
  });

  it('closes the form and moves focus to the heading when the store was just suspended', async () => {
    const store = vi
      .fn()
      .mockResolvedValueOnce(okReply({ store: storeData() }))
      .mockResolvedValue(okReply({ store: storeData({ status: 'suspended' }) }));
    const post = async () => errorReply(403, { code: 'STORE_SUSPENDED', message: 'Suspended.' });
    const { user } = renderVendor({ entry: '/store', session: vendorSession(), store, post });
    await short();
    await save(user);
    expect(await screen.findByText(/Your store is suspended/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Store profile' })).toHaveFocus();
  });

  it('shows a suspended store without a form, and explains when there is no store', async () => {
    const first = setup({ store: storeData({ status: 'suspended' }) });
    expect(await screen.findByText(/Your store is suspended/)).toBeInTheDocument();
    expect(screen.getByText('Suspended')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    first.unmount();

    setup({ store: null });
    expect(await screen.findByText(/after your application is approved/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('can try again after the store fails to load', async () => {
    const store = vi
      .fn()
      .mockResolvedValueOnce(errorReply(500, { code: 'INTERNAL', message: 'Broken.' }))
      .mockResolvedValue(okReply({ store: storeData() }));
    const { user } = renderVendor({ entry: '/store', session: vendorSession(), store });
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your store');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await short();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('asks a signed-out visitor to log in', async () => {
    renderVendor({ entry: '/store' });
    expect(await screen.findByRole('heading', { level: 1, name: /log in/i })).toBeInTheDocument();
  });

  it('has no automatic accessibility violations, with and without an error', async () => {
    const { container, user } = setup();
    await user.click(await short());
    expect(await checkAccessibility(container)).toEqual([]);
    await user.paste('a'.repeat(165));
    await save(user);
    await screen.findByRole('alert');
    expect(await checkAccessibility(container)).toEqual([]);
  });
});
