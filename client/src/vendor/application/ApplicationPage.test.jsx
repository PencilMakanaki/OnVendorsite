import { describe, it, expect, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { applicationData, documentListing, savedPersonal, storedFile } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

function setup({ application, load, documents, post, entry = '/application' } = {}) {
  return renderVendor({
    entry,
    session: vendorSession(),
    application: load ?? (async () => okReply({ application })),
    documents,
    post,
  });
}

describe('ApplicationPage', () => {
  it('lists the sections and says which have something saved', async () => {
    const { container } = setup({
      application: applicationData({ personal: savedPersonal }),
      documents: async () => okReply(documentListing([storedFile('1', 'cv')])),
    });
    const list = await screen.findByRole('link', { name: 'Personal details' });
    expect(list).toHaveAttribute('href', '/application/personal');
    const items = within(screen.getByRole('main')).getAllByRole('listitem').map((item) => item.textContent);
    expect(items).toEqual([
      'Personal details: Details saved',
      'Business details: Not started',
      'Bank details: Not started',
      'Guarantors: Not started',
      'Documents: 1 of 5 required documents uploaded',
    ]);
    expect(screen.getByText(/You cannot send your application yet/)).toBeInTheDocument();
    expect(await checkAccessibility(container)).toEqual([]);
  });

  it('shows the message from our team when changes were requested', async () => {
    const decision = { outcome: 'changes_requested', message: 'Please check your address.' };
    setup({ application: applicationData({ status: 'changes_requested', decision }) });
    expect(await screen.findByText('Please check your address.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Personal details' })).toBeInTheDocument();
  });

  it('shows no sections when there is nothing to edit', async () => {
    setup({ application: null });
    expect(await screen.findByText('You have not started an application.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Personal details' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
  });

  it('sends a signed-out visitor to log in first', async () => {
    renderVendor({ entry: '/application' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
  });
});

describe('the next step on the vendor home page', () => {
  it('starts an application and opens the list', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce(okReply({ application: null }))
      .mockResolvedValue(okReply({ application: applicationData() }));
    const { user, api } = setup({ entry: '/', load });
    await user.click(await screen.findByRole('button', { name: 'Start your application' }));
    expect(await screen.findByRole('link', { name: 'Personal details' })).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/vendor/application', {});
  });

  it('opens the list when an application was already started in another tab', async () => {
    const post = async () => errorReply(409, { code: 'APPLICATION_EXISTS', message: 'Exists.' });
    const { user } = setup({ entry: '/', application: null, post });
    await user.click(await screen.findByRole('button', { name: 'Start your application' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your application' })).toBeInTheDocument();
  });

  it('shows a problem and keeps the button when starting fails', async () => {
    const post = async () => errorReply(500, { code: 'INTERNAL', message: 'Something went wrong.' });
    const { user } = setup({ entry: '/', application: null, post });
    const button = await screen.findByRole('button', { name: 'Start your application' });
    await user.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.');
    expect(button).toHaveFocus();
  });

  it.each(['rejected', 'withdrawn'])('offers a new application after %s', async (status) => {
    setup({ entry: '/', application: applicationData({ status, canEdit: false }) });
    expect(await screen.findByRole('button', { name: 'Start a new application' })).toBeInTheDocument();
  });

  it.each([
    ['draft', 'Continue your application'],
    ['changes_requested', 'Make the changes'],
  ])('links to the form when the status is %s', async (status, name) => {
    setup({ entry: '/', application: applicationData({ status }) });
    expect(await screen.findByRole('link', { name })).toHaveAttribute('href', '/application');
  });

  it.each(['assigned', 'approved'])('offers nothing to do when the status is %s', async (status) => {
    setup({ entry: '/', application: applicationData({ status, canEdit: false }) });
    await screen.findByText(/An agent is checking|is approved/);
    expect(screen.queryByRole('button', { name: /Start/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Continue|Make the changes/ })).not.toBeInTheDocument();
  });
});
