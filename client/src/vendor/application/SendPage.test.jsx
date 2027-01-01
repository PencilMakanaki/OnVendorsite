import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { applicationData } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

const lost = errorReply(0, { code: 'NETWORK', message: 'Lost.' });
const draft = okReply({ application: applicationData() });
const sent = okReply({ application: applicationData({ status: 'awaiting_assignment', canEdit: false }) });
const problem = (section, field, message, code = 'MISSING') => ({ code, section, field, message });
const notReady = (...problems) => async () => okReply({ ready: false, problems });

function setup({ application = async () => draft, checks, post } = {}) {
  return renderVendor({
    entry: '/application/send',
    session: vendorSession(),
    application,
    checks,
    post,
  });
}
const sendButton = () => screen.findByRole('button', { name: 'Send application' });

describe('SendPage', () => {
  it('groups what is missing by section, and hides the Send button', async () => {
    const { container } = setup({
      checks: notReady(
        problem('personal', 'idType', 'Choose the type of your ID.'),
        problem('documents', 'cv', 'Upload the required document: CV.', 'MISSING_DOCUMENT'),
        problem('personal', 'idNumber', 'Enter your ID number.')
      ),
    });
    const personal = within(await screen.findByRole('region', { name: 'Personal details' }));
    expect(personal.getAllByRole('link')).toHaveLength(2);
    expect(screen.getByText(/There are 3 things to put right/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Bank details' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send application' })).not.toBeInTheDocument();
    expect(await checkAccessibility(container)).toEqual([]);
  });

  it.each([
    ['personal', 'residentialAddress.city', 'residentialAddress.city'],
    ['personal', 'idExpiry', 'idExpiry'],
    ['business', 'gps', 'gps.latitude'],
    ['bank', 'accountNumber', 'accountNumber'],
    ['guarantors', 'second.phone', 'second.phone'],
    ['documents', 'business_photo', 'business_photo'],
  ])('links a problem in %s (%s) to its own field', async (section, field, id) => {
    const { user } = setup({ checks: notReady(problem(section, field, 'Fix this.')) });
    await user.click(await screen.findByRole('link', { name: 'Fix this.' }));
    await waitFor(() => expect(document.activeElement).toHaveAttribute('id', id));
  });

  it('opens the documents at the heading when one file was used twice', async () => {
    const { user } = setup({ checks: notReady(problem('documents', 'duplicate', 'Same file.', 'DUPLICATE_FILE')) });
    await user.click(await screen.findByRole('link', { name: 'Same file.' }));
    await screen.findByRole('region', { name: 'CV' });
    expect(screen.getByRole('heading', { level: 1, name: 'Documents' })).toHaveFocus();
  });

  it('sends the application and confirms it on the status page', async () => {
    let application = draft;
    const post = vi.fn(async () => {
      application = sent;
      return sent;
    });
    const { user, container } = setup({ application: async () => application, post });
    const button = await sendButton();
    expect(screen.getByText(/contacting your guarantors/)).toBeInTheDocument();
    expect(await checkAccessibility(container)).toEqual([]);
    await user.click(button);

    expect(await screen.findByText(/Application sent\./)).toBeInTheDocument();
    expect(screen.getByText(/We have received your application/)).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/vendor/application/submit', {});
  });

  it('shows the new problems, with focus, when something changed before sending', async () => {
    const post = async () =>
      errorReply(422, {
        code: 'APPLICATION_INCOMPLETE',
        message: 'Not complete.',
        problems: [problem('business', 'categorySlug', 'Choose another category.', 'CATEGORY_INACTIVE')],
      });
    const { user } = setup({ post });
    await user.click(await sendButton());
    expect(await screen.findByRole('link', { name: 'Choose another category.' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /^Not sent/ })).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Send application' })).not.toBeInTheDocument();
  });

  it('finds out after a lost connection that it was sent', async () => {
    const application = vi.fn().mockResolvedValueOnce(draft).mockResolvedValue(sent);
    const { user, api } = setup({ application, post: async () => lost });
    await user.click(await sendButton());
    expect(await screen.findByText(/Application sent\./)).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it('says after a lost connection that nothing changed, and can be tried again', async () => {
    const { user } = setup({ post: async () => lost });
    const button = await sendButton();
    await user.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('nothing was changed');
    expect(button).toHaveFocus();
    expect(button).not.toHaveAttribute('aria-disabled');
  });

  it('loads everything again when it cannot tell what happened', async () => {
    const application = vi.fn().mockResolvedValueOnce(draft).mockResolvedValue(lost);
    const { user } = setup({ application, post: async () => lost });
    await user.click(await sendButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your details');
    expect(screen.getByRole('heading', { level: 1, name: 'Check and send' })).toHaveFocus();
  });

  it('says so when there is no application', async () => {
    setup({
      application: async () => okReply({ application: null }),
      checks: async () => errorReply(404, { code: 'NO_APPLICATION', message: 'None.' }),
    });
    expect(await screen.findByText(/You have not started an application/)).toBeInTheDocument();
  });
});
