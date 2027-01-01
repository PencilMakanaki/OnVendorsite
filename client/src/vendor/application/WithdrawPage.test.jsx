import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { applicationData } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

const withStatus = (status) =>
  okReply({ application: applicationData({ status, canEdit: status === 'draft' }) });

function setup({ application = async () => withStatus('awaiting_assignment'), post } = {}) {
  return renderVendor({ entry: '/application/withdraw', session: vendorSession(), application, post });
}
const withdrawButton = () => screen.findByRole('button', { name: 'Withdraw application' });

describe('WithdrawPage', () => {
  it('explains what is lost, withdraws and confirms it', async () => {
    let status = 'awaiting_assignment';
    const post = vi.fn(async () => {
      status = 'withdrawn';
      return withStatus(status);
    });
    const { user, container } = setup({ application: async () => withStatus(status), post });
    const button = await withdrawButton();
    expect(screen.getByText(/it starts empty/)).toBeInTheDocument();
    expect(await checkAccessibility(container)).toEqual([]);
    await user.click(button);

    expect(await screen.findByText(/Application withdrawn\./)).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/vendor/application/withdraw', {});
  });

  it('changes nothing when the person keeps the application', async () => {
    const { user, api } = setup();
    await withdrawButton();
    await user.click(screen.getByRole('button', { name: 'Keep my application' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your application' })).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it.each([
    ['assigned', /agent has already been assigned/],
    ['approved', /has been approved/],
    ['rejected', /nothing to withdraw/],
    ['withdrawn', /already withdrawn/],
  ])('explains why it is not possible when the status is %s', async (status, text) => {
    setup({ application: async () => withStatus(status) });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Withdraw application' })).not.toBeInTheDocument();
  });

  it('explains when an agent was assigned a moment ago', async () => {
    const application = vi
      .fn()
      .mockResolvedValueOnce(withStatus('awaiting_assignment'))
      .mockResolvedValue(withStatus('assigned'));
    const post = async () => errorReply(409, { code: 'CANNOT_WITHDRAW', message: 'No.' });
    const { user } = setup({ application, post });
    await user.click(await withdrawButton());
    expect(await screen.findByText(/agent has already been assigned/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Withdraw your application' })).toHaveFocus();
  });

  it('says after a lost connection that nothing changed', async () => {
    const post = async () => errorReply(0, { code: 'TIMEOUT', message: 'Slow.' });
    const { user } = setup({ post });
    await user.click(await withdrawButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('nothing was changed');
  });
});
