import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { applicationData, savedBank } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

function setup({ bank = savedBank, post } = {}) {
  const application = applicationData({ bank });
  return renderVendor({
    entry: '/application/bank',
    session: vendorSession(),
    application: async () => okReply({ application }),
    post: post ?? vi.fn(async () => okReply({ application })),
  });
}
const accountNumber = () => screen.findByLabelText('Account number');
const save = (user) => user.click(screen.getByRole('button', { name: 'Save and continue' }));

describe('BankPage', () => {
  it('keeps the saved account number when the box is left empty', async () => {
    const { user, api } = setup();
    expect(await accountNumber()).toHaveAccessibleDescription(/Provided, ending 6789/);
    await user.type(screen.getByLabelText('Bank name'), ' Plc');
    await save(user);

    expect(await screen.findByText(/Bank details saved/)).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/vendor/application/bank', {
      bankName: 'Test Bank Plc',
      accountName: 'Ada Obi',
      accountNumber: '',
    });
  });

  it('refuses an account number that is not 10 digits before asking the server', async () => {
    const { user, api } = setup({ bank: applicationData().bank });
    await user.type(await accountNumber(), '123456789');
    await save(user);
    expect(screen.getByRole('link', { name: 'A bank account number is exactly 10 digits' })).toBeInTheDocument();
    expect(screen.getByLabelText('Account number')).toHaveAttribute('aria-invalid', 'true');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('shows a general problem, keeps the form and can be saved again', async () => {
    const post = vi
      .fn()
      .mockResolvedValueOnce(errorReply(0, { code: 'NETWORK', message: 'We could not reach the server.' }))
      .mockResolvedValue(okReply({}));
    const { user } = setup({ post });
    await user.type(await accountNumber(), '0123456789');
    await save(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not reach the server.');
    expect(screen.getByLabelText('Account number')).toHaveValue('0123456789');
    await save(user);
    expect(await screen.findByText(/Bank details saved/)).toBeInTheDocument();
  });

  it('has no automatic accessibility violations', async () => {
    const { container } = setup();
    await accountNumber();
    expect(await checkAccessibility(container)).toEqual([]);
  });
});
