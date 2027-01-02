import { describe, it, expect, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { mediaListing, pictureData } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { testFile } from '../../test/files.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

const shoe = pictureData('p1');
const sign = pictureData('p2', { description: 'Our shop sign', usedAs: ['logo'] });
const added = pictureData('p3', { description: 'Blue bag' });
const lost = errorReply(0, { code: 'NETWORK', message: 'We could not reach the server.' });

function setup({ list = [shoe, sign], overrides, ...rest } = {}) {
  return renderVendor({
    entry: '/store/media',
    session: vendorSession(),
    media: async () => okReply(mediaListing(list, overrides)),
    upload: async () => okReply({ picture: added }, 201),
    ...rest,
  });
}
const fileBox = () => screen.findByLabelText('Choose a picture');
const button = (name) => screen.getByRole('button', { name });
const item = (name) => within(screen.getByRole('heading', { level: 3, name }).closest('li'));
const names = () => screen.queryAllByRole('heading', { level: 3 }).map((node) => node.textContent);

async function send(user, { file = testFile('jpeg'), description = 'Blue bag' } = {}) {
  // fireEvent, because user-event skips files that the "accept" list does not name.
  fireEvent.change(await fileBox(), { target: { files: [file] } });
  if (description) await user.type(screen.getByLabelText('Describe the picture'), description);
  await user.click(button('Upload picture'));
}

describe('uploading a picture', () => {
  it('sends the file with its description, says so and empties the form', async () => {
    const { user, api } = setup();
    const file = testFile('webp');
    await send(user, { file, description: 'Blue bag & strap' });
    expect(await screen.findByText('Success: the picture is in your library.')).toBeInTheDocument();
    expect(api.upload).toHaveBeenCalledWith('/vendor/store/media?description=Blue+bag+%26+strap', file);
    expect(names()).toEqual(['Blue bag', 'Red shoe', 'Our shop sign']);
    expect(screen.getByLabelText('Describe the picture')).toHaveValue('');
    // The box really is empty: sending again asks for a file.
    await user.click(button('Upload picture'));
    expect(await screen.findByRole('link', { name: 'Choose a file first' })).toBeInTheDocument();
  });

  it('asks for a file and a description before sending anything', async () => {
    const { user, api } = setup();
    await fileBox();
    await user.click(button('Upload picture'));
    expect(await screen.findByRole('alert')).toHaveFocus();
    await user.click(screen.getByRole('link', { name: 'Choose a file first' }));
    expect(await fileBox()).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Describe what the picture shows' })).toBeInTheDocument();
    expect(api.upload).not.toHaveBeenCalled();
  });

  it.each([
    ['heic', /HEIC photo/],
    ['pdf', /must be a JPEG, PNG or WEBP file/],
  ])('refuses a %s file without using mobile data', async (format, text) => {
    const { user, api } = setup();
    await send(user, { file: testFile(format) });
    expect(await screen.findByRole('link', { name: text })).toBeInTheDocument();
    expect(api.upload).not.toHaveBeenCalled();
  });

  it('shows a refusal from the server and keeps the description', async () => {
    const upload = async () => errorReply(400, { code: 'PICTURE_TOO_SMALL', message: 'That picture is too small.' });
    const { user } = setup({ upload });
    await send(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('That picture is too small.');
    expect(screen.getByLabelText('Describe the picture')).toHaveValue('Blue bag');
  });

  it.each([
    ['was stored after all', okReply(mediaListing([added, shoe])), /the picture is in your library/],
    ['was not stored', okReply(mediaListing([shoe])), /the picture was not stored/],
    ['cannot be known', lost, /We could not load your pictures/],
  ])('after a lost connection it says honestly when the picture %s', async (_, second, text) => {
    const media = vi.fn().mockResolvedValueOnce(okReply(mediaListing([shoe]))).mockResolvedValue(second);
    const { user } = setup({ media, upload: async () => lost });
    await send(user);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('takes the form away, without losing focus, when the library is full', async () => {
    const { user } = setup({ overrides: { limit: 3 } });
    await send(user);
    expect(await screen.findByText(/Your library is full/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Add a picture' })).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Upload picture' })).not.toBeInTheDocument();
  });
});

describe('the library', () => {
  it('shows each picture with its details, and does not read its description out twice', async () => {
    const { container } = setup();
    await fileBox();
    const shown = item('Our shop sign');
    expect(shown.getByText('800 by 1200 pixels, 120 KB')).toBeInTheDocument();
    expect(shown.getByText('Uploaded by you')).toBeInTheDocument();
    expect(shown.getByText('Your logo')).toBeInTheDocument();
    expect(shown.queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument();
    expect(shown.getByRole('link', { name: 'choose another picture for your logo' })).toHaveAttribute('href', '/store');
    const image = container.querySelector('img');
    expect(image).toHaveAttribute('src', 'http://localhost:4000/api/v1/public/images/p1/small');
    expect(image).toHaveAttribute('alt', '');
  });

  it('says when products use a picture, filters by it, and explains how to free it', async () => {
    const worn = pictureData('p4', { description: 'Green hat', usedAs: ['product'] });
    const both = pictureData('p5', { description: 'White cap', usedAs: ['banner', 'product'] });
    const { user } = setup({ list: [shoe, worn, both] });
    await user.selectOptions(await screen.findByLabelText('Show'), 'Used by a product');
    expect(names()).toEqual(['Green hat', 'White cap']);

    expect(item('Green hat').getByText('A product photo')).toBeInTheDocument();
    expect(item('Green hat').getByText(/^To delete/)).toHaveTextContent(
      'To delete this picture, first take it out of every product that uses it.'
    );
    expect(item('Green hat').queryByRole('link')).not.toBeInTheDocument();
    expect(item('White cap').getByText('Your banner and a product photo')).toBeInTheDocument();
    expect(item('White cap').getByText(/^To delete/)).toHaveTextContent(
      'first choose another picture for your banner and take it out of every product that uses it.'
    );
    expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument();
  });

  it('searches the descriptions and filters by use, and says how many are left', async () => {
    const { user } = setup();
    await user.type(await screen.findByLabelText('Search the descriptions'), 'SIGN shop');
    expect(names()).toEqual(['Our shop sign']);
    expect(screen.getByText(/Showing 1 of 2 pictures/)).toHaveAttribute('role', 'status');
    await user.clear(screen.getByLabelText('Search the descriptions'));
    await user.selectOptions(screen.getByLabelText('Show'), 'Not used');
    expect(names()).toEqual(['Red shoe']);
    await user.selectOptions(screen.getByLabelText('Show'), 'Used as the banner');
    expect(names()).toEqual([]);
    await user.selectOptions(screen.getByLabelText('Show'), 'All pictures');
    expect(names()).toHaveLength(2);
  });

  it('edits a description, with focus in the box and then back on the button', async () => {
    const post = vi.fn(async () => okReply({ picture: { ...shoe, description: 'Green shoe' } }));
    const { user, api } = setup({ post });
    await fileBox();
    await user.click(button('Edit description Red shoe'));
    const box = screen.getByLabelText('New description');
    expect(box).toHaveFocus();
    await user.clear(box);
    await user.click(button('Save description'));
    expect(box).toHaveAccessibleDescription(/Describe what the picture shows/);
    expect(api.post).not.toHaveBeenCalled();
    await user.type(box, 'Green shoe');
    await user.click(button('Save description'));
    expect(await screen.findByText('Success: the description is saved.')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/vendor/store/media/p1', { description: 'Green shoe' });
    expect(button('Edit description Green shoe')).toHaveFocus();
  });

  it('asks before deleting, and moves focus to the heading afterwards', async () => {
    const { user, api } = setup();
    await fileBox();
    await user.click(button('Delete… Red shoe'));
    expect(screen.getByText(/Delete this picture\?/)).toHaveFocus();
    await user.click(button('Keep Red shoe'));
    expect(button('Delete… Red shoe')).toHaveFocus();
    await user.click(button('Delete… Red shoe'));
    await user.click(button('Delete Red shoe'));
    expect(await screen.findByText('Success: the picture is deleted.')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/vendor/store/media/p1/remove', {});
    expect(names()).toEqual(['Our shop sign']);
    expect(screen.getByRole('heading', { level: 2, name: 'Your pictures' })).toHaveFocus();
  });

  it('shows the truth when a picture came into use elsewhere, or went after a lost connection', async () => {
    const inUse = { ...shoe, usedAs: ['banner'] };
    const media = vi
      .fn()
      .mockResolvedValueOnce(okReply(mediaListing([shoe, added])))
      .mockResolvedValueOnce(okReply(mediaListing([inUse, added])))
      .mockResolvedValue(okReply(mediaListing([inUse])));
    const post = vi
      .fn()
      .mockResolvedValueOnce(errorReply(409, { code: 'PICTURE_IN_USE', message: 'This picture is your banner.' }))
      .mockResolvedValue(lost);
    const { user } = setup({ media, post });
    await fileBox();
    await user.click(button('Delete… Red shoe'));
    await user.click(button('Delete Red shoe'));
    expect(await screen.findByRole('alert')).toHaveTextContent('This picture is your banner.');
    expect(item('Red shoe').getByText('Your banner')).toBeInTheDocument();
    expect(item('Red shoe').queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Your pictures' })).toHaveFocus();

    await user.click(button('Delete… Blue bag'));
    await user.click(button('Delete Blue bag'));
    expect(await screen.findByText('Success: the picture is deleted.')).toBeInTheDocument();
  });

  it('shows a suspended vendor the pictures without any way to change them', async () => {
    setup({ overrides: { canEdit: false } });
    expect(await screen.findByText(/Your store is suspended/)).toBeInTheDocument();
    expect(names()).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Upload|Edit|Delete/ })).not.toBeInTheDocument();
  });

  it('can try again after the pictures fail to load', async () => {
    const media = vi.fn().mockResolvedValueOnce(lost).mockResolvedValue(okReply(mediaListing([])));
    const { user } = setup({ media });
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your pictures');
    await user.click(button('Try again'));
    expect(await screen.findByText('Your library is empty.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('has no automatic accessibility violations, also while editing and asking', async () => {
    const { container, user } = setup({ list: [shoe, sign, added] });
    await fileBox();
    expect(await checkAccessibility(container)).toEqual([]);
    await user.click(button('Edit description Red shoe'));
    await user.click(button('Delete… Blue bag'));
    await user.click(button('Upload picture'));
    await screen.findByRole('alert');
    expect(await checkAccessibility(container)).toEqual([]);
  });
});
