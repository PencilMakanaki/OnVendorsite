import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { applicationData, savedPersonal } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

const PATH = '/application/personal';

function setup({ application = applicationData(), load, post } = {}) {
  return renderVendor({
    entry: PATH,
    session: vendorSession(),
    application: load ?? (async () => okReply({ application })),
    post: post ?? vi.fn(async () => okReply({ application })),
  });
}
const saveAndContinue = (user) => user.click(screen.getByRole('button', { name: 'Save and continue' }));
const street = () => screen.findByLabelText('Street address');

describe('PersonalPage', () => {
  it('shows what was saved, and only the ending of the ID number', async () => {
    setup({ application: applicationData({ personal: savedPersonal }) });
    expect(await street()).toHaveValue('1 Test Street');
    expect(screen.getByLabelText('City or town')).toHaveValue('Ikeja');
    expect(screen.getByLabelText('State')).toHaveValue('Lagos');
    expect(screen.getByLabelText('Type of ID')).toHaveValue('drivers_licence');
    const idNumber = screen.getByLabelText('ID number');
    expect(idNumber).toHaveValue('');
    expect(idNumber).toHaveAccessibleDescription(/Provided, ending 4567/);
    const expiry = within(screen.getByRole('group', { name: 'Expiry date of your ID' }));
    expect(expiry.getByLabelText('Day')).toHaveValue('31');
    expect(expiry.getByLabelText('Month')).toHaveValue('12');
    expect(expiry.getByLabelText('Year')).toHaveValue('2030');
  });

  it('saves an unfinished section, goes to the next page and says it was saved', async () => {
    const { user, api } = setup();
    await user.type(await street(), ' 1 Test Street ');
    await user.selectOptions(screen.getByLabelText('State'), 'Oyo');
    await saveAndContinue(user);

    const heading = await screen.findByRole('heading', { level: 1, name: 'Business details' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByText(/Personal details saved/)).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/vendor/application/personal', {
      residentialAddress: { line1: '1 Test Street', city: '', state: 'Oyo' },
      idType: '',
      idNumber: '',
      idExpiry: '',
    });
  });

  it('needs the expiry date only for the kinds of ID that have one', async () => {
    const { user } = setup();
    await street();
    const day = screen.getByLabelText('Day');
    for (const [type, needed] of [['voters_card', false], ['drivers_licence', true], ['national_id', false], ['international_passport', true]]) {
      await user.selectOptions(screen.getByLabelText('Type of ID'), type);
      expect(day.getAttribute('aria-required'), type).toBe(needed ? 'true' : null);
    }
  });

  it('goes back to the list with "Save and come back later"', async () => {
    const { user, api } = setup();
    await street();
    await user.click(screen.getByRole('button', { name: 'Save and come back later' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your application' })).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it('refuses a half-typed date before asking the server, and links to the field', async () => {
    const { user, api } = setup();
    await street();
    await user.type(screen.getByLabelText('Day'), '5');
    await saveAndContinue(user);

    expect(screen.getByRole('alert')).toHaveFocus();
    await user.click(screen.getByRole('link', { name: 'Enter the day, the month and the year' }));
    expect(screen.getByLabelText('Day')).toHaveFocus();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('shows a server message on its field and keeps what was typed', async () => {
    const post = async () =>
      errorReply(400, {
        code: 'VALIDATION_FAILED',
        message: 'Some fields need attention.',
        fields: { 'residentialAddress.city': 'City is too long.' },
      });
    const { user } = setup({ post });
    await user.type(await street(), 'Kept');
    await saveAndContinue(user);

    await user.click(await screen.findByRole('link', { name: 'City is too long.' }));
    expect(screen.getByLabelText('City or town')).toHaveFocus();
    expect(screen.getByLabelText('Street address')).toHaveValue('Kept');
  });

  it('shows no form until the details have loaded, then moves focus after a retry', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce(errorReply(0, { code: 'NETWORK', message: 'No connection.' }))
      .mockResolvedValue(okReply({ application: applicationData({ personal: savedPersonal }) }));
    const { user } = setup({ load });

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your details');
    expect(screen.queryByLabelText('Street address')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await street()).toHaveValue('1 Test Street');
    expect(screen.getByRole('heading', { level: 1, name: 'Personal details' })).toHaveFocus();
  });

  it('says so, without a form, when the application cannot be changed', async () => {
    setup({ application: applicationData({ status: 'assigned', canEdit: false }) });
    expect(await screen.findByText('This application cannot be changed right now.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Street address')).not.toBeInTheDocument();
  });

  it('replaces the form when the server says it can no longer be changed', async () => {
    const post = async () => errorReply(409, { code: 'NOT_EDITABLE', message: 'No.' });
    const { user } = setup({ post });
    await street();
    await saveAndContinue(user);
    expect(await screen.findByText('This application cannot be changed right now.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Personal details' })).toHaveFocus();
  });

  it('warns before the page closes only while something is unsaved', async () => {
    const { user } = setup();
    const closing = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const field = await street();
    expect(closing()).toBe(false);
    await user.type(field, 'x');
    expect(closing()).toBe(true);
    await user.clear(field);
    expect(closing()).toBe(false);
  });

  it('has no automatic accessibility violations, with and without errors', async () => {
    const { user, container } = setup({ application: applicationData({ personal: savedPersonal }) });
    await street();
    expect(await checkAccessibility(container)).toEqual([]);
    await user.clear(screen.getByLabelText('Year'));
    await saveAndContinue(user);
    expect(await checkAccessibility(container)).toEqual([]);
  });
});
