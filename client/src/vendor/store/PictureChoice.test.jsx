import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { mediaListing, pictureData, storeData } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

const shoe = pictureData('p1');
const sign = pictureData('p2', { description: 'Our shop sign' });

function setup({ store = storeData(), list = [shoe, sign], ...rest } = {}) {
  return renderVendor({
    entry: '/store',
    session: vendorSession(),
    store: async () => okReply({ store }),
    media: async () => okReply(mediaListing(list)),
    ...rest,
  });
}
const button = (name) => screen.getByRole('button', { name });
const press = async (user, name) => user.click(await screen.findByRole('button', { name }));
const heading = (name) => screen.getByRole('heading', { level: 2, name });

describe('choosing the logo and the banner', () => {
  it('chooses a logo from the library and shows it with its description', async () => {
    const post = vi.fn(async () => okReply({ store: storeData({ logo: sign }) }));
    const { user, api } = setup({ post });
    expect(await screen.findByText('You have not chosen a logo yet.')).toBeInTheDocument();
    await press(user, 'Choose logo');
    expect(await screen.findByRole('group', { name: 'Choose a picture for your logo' })).toHaveFocus();
    await user.click(screen.getByRole('radio', { name: 'Our shop sign' }));
    await press(user, 'Use as logo');

    expect(await screen.findByText('Success: your logo is saved.')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/vendor/store/logo', { mediaId: 'p2' });
    expect(screen.getByRole('img', { name: 'Your logo: Our shop sign' })).toHaveAttribute(
      'src',
      'http://localhost:4000/api/v1/public/images/p2/medium'
    );
    expect(heading('Your logo')).toHaveFocus();
  });

  it('asks which part of a banner to keep, starting from what is saved', async () => {
    const banner = { ...shoe, position: 'top' };
    const post = vi.fn(async () => okReply({ store: storeData({ banner: { ...shoe, position: 'bottom' } }) }));
    const { user, api } = setup({ store: storeData({ banner }), post });
    expect(await screen.findByRole('img', { name: 'Your banner: Red shoe' })).toHaveClass('shop-banner--top');
    await press(user, 'Change banner');
    expect(await screen.findByRole('radio', { name: 'Red shoe' })).toBeChecked();
    expect(screen.getByLabelText('Which part to keep')).toHaveValue('top');
    await user.selectOptions(screen.getByLabelText('Which part to keep'), 'Bottom');
    await press(user, 'Use as banner');
    await screen.findByText('Success: your banner is saved.');
    expect(api.post).toHaveBeenCalledWith('/vendor/store/banner', { mediaId: 'p1', position: 'bottom' });
    expect(screen.getByRole('img', { name: 'Your banner: Red shoe' })).toHaveClass('shop-banner--bottom');
  });

  it('takes the logo away, and keeps what was typed in the texts below', async () => {
    const post = vi.fn(async () => okReply({ store: storeData() }));
    const { user, api } = setup({ store: storeData({ logo: sign }), post });
    await user.type(await screen.findByLabelText(/Short description/), 'Shoes');
    await press(user, 'Remove logo');
    expect(await screen.findByText('Success: your logo is removed.')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/vendor/store/logo', { mediaId: null });
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Short description/)).toHaveValue('Shoes');
  });

  it('says so when no picture was chosen, and can be cancelled', async () => {
    const { user, api } = setup();
    await press(user, 'Choose logo');
    await press(user, 'Use as logo');
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a picture first');
    expect(screen.getByRole('radio', { name: 'Red shoe' })).toHaveFocus();
    await press(user, 'Cancel');
    expect(heading('Your logo')).toHaveFocus();
    expect(button('Choose logo')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('sends the vendor to the library when it is empty', async () => {
    const { user } = setup({ list: [] });
    await press(user, 'Choose banner');
    expect(await screen.findByRole('link', { name: 'Add a picture to your library' })).toHaveAttribute('href', '/store/media');
  });

  it('reads the library again when the chosen picture has been deleted', async () => {
    const media = vi.fn().mockResolvedValueOnce(okReply(mediaListing([shoe, sign]))).mockResolvedValue(okReply(mediaListing([shoe])));
    const post = async () => errorReply(404, { code: 'PICTURE_NOT_FOUND', message: 'We could not find that picture.' });
    const { user } = setup({ media, post });
    await press(user, 'Choose logo');
    await user.click(await screen.findByRole('radio', { name: 'Our shop sign' }));
    await press(user, 'Use as logo');
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not find that picture.');
    expect(screen.queryByRole('radio', { name: 'Our shop sign' })).not.toBeInTheDocument();
  });

  it('closes everything when the store was just suspended', async () => {
    const store = vi
      .fn()
      .mockResolvedValueOnce(okReply({ store: storeData({ logo: sign }) }))
      .mockResolvedValue(okReply({ store: storeData({ status: 'suspended' }) }));
    const post = async () => errorReply(403, { code: 'STORE_SUSPENDED', message: 'Suspended.' });
    const { user } = renderVendor({ entry: '/store', session: vendorSession(), store, post });
    await press(user, 'Remove logo');
    expect(await screen.findByText(/Your store is suspended/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
    expect(screen.queryByRole('button', { name: /logo/ })).not.toBeInTheDocument();
  });

  it('has no automatic accessibility violations while choosing', async () => {
    const { container, user } = setup({ store: storeData({ logo: sign, banner: { ...shoe, position: 'top' } }) });
    await press(user, 'Change banner');
    await screen.findByRole('radio', { name: 'Red shoe' });
    expect(await checkAccessibility(container)).toEqual([]);
  });
});
