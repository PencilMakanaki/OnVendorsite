import { describe, it, expect, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { applicationData, savedGuarantors } from '../../test/application-data.js';
import { okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

function setup() {
  const application = applicationData({ guarantors: savedGuarantors });
  return renderVendor({
    entry: '/application/guarantors',
    session: vendorSession(),
    application: async () => okReply({ application }),
    post: vi.fn(async () => okReply({ application })),
  });
}
const group = async (name) => within(await screen.findByRole('group', { name }));
const save = (user) => user.click(screen.getByRole('button', { name: 'Save and continue' }));

describe('GuarantorsPage', () => {
  it('shows saved names, and only says that the phone and address were provided', async () => {
    setup();
    const first = await group('First guarantor');
    expect(first.getByLabelText('Full name')).toHaveValue('Bola Test');
    expect(first.getByLabelText('Phone number')).toHaveValue('');
    expect(first.getByLabelText('Phone number')).toHaveAccessibleDescription(/Provided, ending 4567/);
    expect(first.getByLabelText('Full address')).toHaveValue('');
    expect(first.getByLabelText('Full address')).toHaveAccessibleDescription(/^Provided\. Leave/);
    const second = await group('Second guarantor');
    expect(second.getByLabelText('Phone number')).toHaveAccessibleDescription('For example 08031234567.');
  });

  it('saves the second person without touching the first, then returns to the list', async () => {
    const { user, api } = setup();
    const second = await group('Second guarantor');
    await user.type(second.getByLabelText('Full name'), 'Chidi Test');
    await user.type(second.getByLabelText('Phone number'), '08031234567');
    await save(user);

    expect(await screen.findByText(/Guarantors saved/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Your application' })).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/vendor/application/guarantors', {
      first: { name: 'Bola Test', phone: '', address: '' },
      second: { name: 'Chidi Test', phone: '08031234567', address: '' },
    });
  });

  it('says whose phone number is wrong and links to that box', async () => {
    const { user, api } = setup();
    const second = await group('Second guarantor');
    await user.type(second.getByLabelText('Phone number'), '123');
    await save(user);
    await user.click(screen.getByRole('link', { name: /^Second guarantor: Enter a Nigerian number/ }));
    expect(second.getByLabelText('Phone number')).toHaveFocus();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('has no automatic accessibility violations', async () => {
    const { container } = setup();
    await group('First guarantor');
    expect(await checkAccessibility(container)).toEqual([]);
  });
});
