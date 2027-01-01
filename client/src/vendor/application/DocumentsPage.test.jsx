import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { applicationData, documentListing, storedFile } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { testFile } from '../../test/files.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

const lost = errorReply(0, { code: 'NETWORK', message: 'Lost.' });
const cv = storedFile('a1', 'cv');
const ids = [storedFile('b1', 'government_id'), storedFile('b2', 'government_id')];

function setup({ files = [], documents, upload, post } = {}) {
  return renderVendor({
    entry: '/application/documents',
    session: vendorSession(),
    application: async () => okReply({ application: applicationData() }),
    documents: documents ?? (async () => okReply(documentListing(files))),
    upload,
    post,
  });
}
const region = async (name) => within(await screen.findByRole('region', { name }));
// fireEvent, because user-event skips files that the "accept" list does not name.
const choose = (part, file) => fireEvent.change(part.getByLabelText(/^Choose a/), { target: { files: [file] } });
const press = (user, part, name) => user.click(part.getByRole('button', { name }));

describe('DocumentsPage', () => {
  it('shows every kind with its rules, and the files already stored', async () => {
    const { container } = setup({ files: [cv] });
    const part = await region('CV');
    expect(part.getByText(/^File 1: PDF, 2\.1 MB, uploaded 1 January 2027/)).toBeInTheDocument();
    expect(part.getByLabelText(/to replace this one/)).toHaveAccessibleDescription('PDF, up to 8.0 MB. 1 file.');
    const photos = await region('Business photograph');
    expect(photos.getByLabelText(/^Choose a file/)).toHaveAccessibleDescription(/JPEG or PNG.*1 to 5 files/);
    expect(screen.getAllByRole('region')).toHaveLength(5);
    expect(screen.getByText('1 of 5 required documents uploaded.')).toBeInTheDocument();
    expect(await checkAccessibility(container)).toEqual([]);
  });

  it('uploads a file, announces it and empties the box', async () => {
    const upload = async () => okReply({ document: cv, ...documentListing([cv]) }, 201);
    const { user, api } = setup({ upload });
    const part = await region('CV');
    const file = testFile('pdf');
    choose(part, file);
    await press(user, part, 'Upload CV');

    await waitFor(() => expect(part.getByRole('status')).toHaveTextContent('File uploaded.'));
    expect(api.upload).toHaveBeenCalledWith('/vendor/application/documents/cv', file);
    expect(part.getByRole('button', { name: 'Replace CV' })).toHaveFocus();
    await press(user, part, 'Replace CV');
    await waitFor(() => expect(part.getByLabelText(/^Choose a/)).toHaveAccessibleDescription(/Choose a file first/));
    expect(api.upload).toHaveBeenCalledTimes(1);
  });

  it('refuses a wrong file before sending it, and moves focus to the box', async () => {
    const { user, api } = setup();
    const part = await region('CV');
    choose(part, testFile('jpeg'));
    await press(user, part, 'Upload CV');
    await waitFor(() => expect(part.getByLabelText(/^Choose a/)).toHaveFocus());
    expect(part.getByLabelText(/^Choose a/)).toHaveAccessibleDescription(/CV must be a PDF file/);
    expect(api.upload).not.toHaveBeenCalled();
  });

  it('sends one file at a time and warns before the page closes only while sending', async () => {
    let answer;
    const upload = () => new Promise((resolve) => { answer = resolve; });
    const { user, api } = setup({ upload });
    const closing = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const part = await region('CV');
    choose(part, testFile('pdf'));
    expect(closing()).toBe(false);
    await press(user, part, 'Upload CV');
    await waitFor(() => expect(part.getByRole('status')).toHaveTextContent('Uploading…'));
    expect(closing()).toBe(true);

    const other = await region('CAC certificate');
    expect(other.getByRole('button', { name: 'Upload CAC certificate' })).toHaveAttribute('aria-disabled', 'true');
    await press(user, part, 'Upload CV');
    expect(api.upload).toHaveBeenCalledTimes(1);
    await act(async () => answer(okReply(documentListing([cv]), 201)));
    expect(closing()).toBe(false);
  });

  it('hides the box and keeps focus when the last allowed file is stored', async () => {
    const upload = async () => okReply(documentListing(ids), 201);
    const { user } = setup({ files: [ids[0]], upload });
    const part = await region('Government ID');
    choose(part, testFile('png'));
    await press(user, part, 'Upload Government ID');
    expect(await part.findByText(/This is the most files allowed here/)).toBeInTheDocument();
    expect(part.queryByLabelText(/^Choose a/)).not.toBeInTheDocument();
    expect(part.getByRole('heading', { name: 'Government ID' })).toHaveFocus();
  });

  it('asks before removing, and keeps the file when told to', async () => {
    const { user, api } = setup({ files: [cv] });
    const part = await region('CV');
    await press(user, part, 'Remove… File 1, CV');
    expect(part.getByText(/Remove this file\?/)).toHaveFocus();
    await press(user, part, 'Keep File 1, CV');
    expect(part.getByRole('button', { name: 'Remove… File 1, CV' })).toHaveFocus();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('removes a file, announces it and moves focus to the heading', async () => {
    const post = vi.fn(async () => okReply(documentListing([ids[1]])));
    const { user } = setup({ files: ids, post });
    const part = await region('Government ID');
    await press(user, part, 'Remove… File 1, Government ID');
    await press(user, part, 'Remove File 1, Government ID');
    await waitFor(() => expect(part.getByRole('status')).toHaveTextContent('File removed.'));
    expect(post).toHaveBeenCalledWith('/vendor/application/documents/b1/remove', {});
    expect(part.getByRole('heading', { name: 'Government ID' })).toHaveFocus();
    expect(part.getByRole('button', { name: 'Upload Government ID' })).toBeInTheDocument();
  });

  it('shows a server refusal on the box', async () => {
    const upload = async () => errorReply(429, { code: 'RATE_LIMITED', message: 'Too many tries.' });
    const { user } = setup({ upload });
    const part = await region('CV');
    choose(part, testFile('pdf'));
    await press(user, part, 'Upload CV');
    await waitFor(() => expect(part.getByLabelText(/^Choose a/)).toHaveAccessibleDescription(/Too many tries/));
  });
});

describe('DocumentsPage after a lost connection', () => {
  async function loseUpload(documents) {
    const view = setup({ documents, upload: async () => lost });
    const part = await region('CV');
    choose(part, testFile('pdf'));
    await press(view.user, part, 'Upload CV');
    return { ...view, part };
  }

  it('finds out that the file was stored after all', async () => {
    const documents = vi
      .fn()
      .mockResolvedValueOnce(okReply(documentListing()))
      .mockResolvedValue(okReply(documentListing([cv])));
    const { part, api } = await loseUpload(documents);
    expect(await part.findByText('File uploaded.')).toBeInTheDocument();
    expect(part.getByText(/^File 1: PDF/)).toBeInTheDocument();
    expect(api.upload).toHaveBeenCalledTimes(1);
  });

  it('says that the file was not stored, and lets the person try again', async () => {
    const { part } = await loseUpload(undefined);
    await waitFor(() => expect(part.getByLabelText(/^Choose a/)).toHaveAccessibleDescription(/was not stored/));
    expect(part.getByRole('button', { name: 'Upload CV' })).not.toHaveAttribute('aria-disabled');
  });

  it('asks the person to load the page again when it cannot tell', async () => {
    const documents = vi
      .fn()
      .mockResolvedValueOnce(okReply(documentListing()))
      .mockResolvedValueOnce(lost)
      .mockResolvedValueOnce(lost)
      .mockResolvedValue(okReply(documentListing([cv])));
    const { user } = await loseUpload(documents);
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your details');
    expect(screen.getByRole('heading', { level: 1, name: 'Documents' })).toHaveFocus();
    expect(screen.queryByRole('region', { name: 'CV' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect((await region('CV')).getByText(/^File 1: PDF/)).toBeInTheDocument();
  });

  it('closes the page when the application can no longer be changed', async () => {
    const upload = async () => errorReply(409, { code: 'NOT_EDITABLE', message: 'No.' });
    const { user } = setup({ upload });
    const part = await region('CV');
    choose(part, testFile('pdf'));
    await press(user, part, 'Upload CV');
    expect(await screen.findByText('This application cannot be changed right now.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Documents' })).toHaveFocus();
  });
});
