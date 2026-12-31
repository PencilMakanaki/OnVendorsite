import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { checkAccessibility } from '../test/axe.js';
import { errorReply, okReply } from '../test/fake-api.js';
import { renderVendor, vendorSession } from '../test/render-vendor.jsx';

const withApplication = (application) => ({
  session: vendorSession(),
  application: async () => okReply({ application }),
});
const failure = errorReply(500, { code: 'INTERNAL', message: 'Broken.' });
const MESSAGE = 'Please send a clearer photo of your ID.';

describe('VendorHomePage', () => {
  it('tells a signed-out visitor what the portal is for and how to begin', async () => {
    const { api } = renderVendor();
    const main = within(screen.getByRole('main'));
    expect(await main.findByRole('link', { name: 'create a vendor account' })).toHaveAttribute('href', '/register');
    expect(main.getByRole('link', { name: 'log in to see your application' })).toHaveAttribute('href', '/login');
    expect(api.get).not.toHaveBeenCalledWith('/vendor/application');
  });

  it('says when no application has been started', async () => {
    renderVendor(withApplication(null));
    expect(await screen.findByText(/You have not started an application/)).toBeInTheDocument();
  });

  it.each([
    ['draft', 'Your application is started but not sent.'],
    ['awaiting_assignment', 'We have received your application. It is waiting to be given to an agent.'],
    ['assigned', 'An agent is checking your details.'],
    ['report_received', 'The agent has sent a report. We are reviewing it.'],
    ['changes_requested', 'We need some changes before we can decide.'],
    ['approved', 'Your application is approved. Setting up a store is not available yet.'],
    ['rejected', 'Your application was not approved.'],
    ['withdrawn', 'You withdrew this application.'],
  ])('describes the status %s in plain words', async (status, text) => {
    renderVendor(withApplication({ status, decision: null }));
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(text);
    expect(screen.queryByText('Message from our team')).not.toBeInTheDocument();
  });

  it.each(['changes_requested', 'rejected'])('shows the message that came with %s', async (status) => {
    renderVendor(withApplication({ status, decision: { outcome: status, message: MESSAGE } }));
    expect(await screen.findByText(MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Message from our team' })).toBeInTheDocument();
  });

  it('says so when it does not know the status', async () => {
    renderVendor(withApplication({ status: 'something_new', decision: null }));
    expect(await screen.findByText('We cannot show your status right now.')).toBeInTheDocument();
  });

  it('shows an error, then loads the status and keeps focus after trying again', async () => {
    const application = vi
      .fn()
      .mockResolvedValueOnce(failure)
      .mockResolvedValue(okReply({ application: { status: 'draft', decision: null } }));
    const { user } = renderVendor({ session: vendorSession(), application });

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your application status');
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Your application is started but not sent.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Your application' })).toHaveFocus();
  });

  it('keeps the button and its focus, and announces the error again, after a second failure', async () => {
    const application = vi.fn(async () => failure);
    const { user } = renderVendor({ session: vendorSession(), application });
    const firstAlert = await screen.findByRole('alert');
    const button = screen.getByRole('button', { name: 'Try again' });
    await user.click(button);

    await waitFor(() => expect(screen.getByRole('alert')).not.toBe(firstAlert));
    expect(application).toHaveBeenCalledTimes(2);
    expect(button).toHaveFocus();
    expect(button).not.toHaveAttribute('aria-disabled');
  });

  it('has no automatic accessibility violations when signed out', async () => {
    const { container } = renderVendor();
    await screen.findByRole('link', { name: 'create a vendor account' });
    expect(await checkAccessibility(container)).toEqual([]);
  });

  it('has no automatic accessibility violations with a status and a message', async () => {
    const { container } = renderVendor(
      withApplication({ status: 'rejected', decision: { outcome: 'rejected', message: MESSAGE } })
    );
    await screen.findByText(MESSAGE);
    expect(await checkAccessibility(container)).toEqual([]);
  });
});
