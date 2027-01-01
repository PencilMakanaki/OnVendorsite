import { describe, it, expect, vi, afterEach } from 'vitest';
import { screen } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { applicationData, savedBusiness } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, testCategories, vendorSession } from '../../test/render-vendor.jsx';

function setup({ business = savedBusiness, categories } = {}) {
  const application = applicationData({ business });
  return renderVendor({
    entry: '/application/business',
    session: vendorSession(),
    application: async () => okReply({ application }),
    categories,
    post: vi.fn(async () => okReply({ application })),
  });
}
const name = () => screen.findByLabelText('Business name');
const save = (user) => user.click(screen.getByRole('button', { name: 'Save and continue' }));
const locate = (user) => user.click(screen.getByRole('button', { name: 'Use my current location' }));

// jsdom has no geolocation, so each test that needs it adds its own.
function stubLocation(getCurrentPosition) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition },
  });
}
afterEach(() => {
  delete navigator.geolocation;
});

describe('BusinessPage', () => {
  it('shows what was saved, sends it all back and goes to the bank page', async () => {
    const { user, api } = setup();
    expect(await name()).toHaveValue('Test Shop');
    expect(screen.getByLabelText('Business category')).toHaveDisplayValue('Fashion');
    expect(screen.getByLabelText('Latitude')).toHaveValue('7.3775');
    expect(screen.getByLabelText(/TIN.*optional/)).not.toHaveAttribute('aria-required');
    await save(user);

    expect(await screen.findByRole('heading', { level: 1, name: 'Bank details' })).toBeInTheDocument();
    const { categoryName, ...expected } = savedBusiness;
    expect(categoryName).toBe('Fashion');
    expect(api.post).toHaveBeenCalledWith('/vendor/application/business', expected);
  });

  it('asks for the second coordinate when only one was given', async () => {
    const { user, api } = setup({ business: applicationData().business });
    await name();
    await user.type(screen.getByLabelText('Latitude'), '6.5');
    await save(user);
    await user.click(screen.getByRole('link', { name: /Enter the longitude too/ }));
    expect(screen.getByLabelText('Longitude')).toHaveFocus();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('keeps a saved category that is no longer offered, and says so', async () => {
    setup({ business: { ...savedBusiness, categorySlug: 'old', categoryName: 'Old things' } });
    await name();
    expect(screen.getByLabelText('Business category')).toHaveValue('old');
    expect(screen.getByLabelText('Business category')).toHaveDisplayValue('Old things (no longer available)');
  });

  it('shows no form until the categories have loaded too', async () => {
    const categories = vi
      .fn()
      .mockResolvedValueOnce(errorReply(500, { code: 'INTERNAL', message: 'Broken.' }))
      .mockResolvedValue(okReply({ categories: testCategories }));
    const { user } = setup({ categories });
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your details');
    expect(screen.queryByLabelText('Business name')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await name()).toHaveValue('Test Shop');
  });

  it('fills in the location only when asked, and says how accurate it is', async () => {
    const getCurrentPosition = vi.fn((found) =>
      found({ coords: { latitude: 6.52437891, longitude: 3.37920612, accuracy: 12.3 } })
    );
    stubLocation(getCurrentPosition);
    const { user, api } = setup();
    await name();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    const button = screen.getByRole('button', { name: 'Use my current location' });
    expect(button).toHaveAccessibleDescription(/may not be where your shop is/);
    await locate(user);

    expect(screen.getByLabelText('Latitude')).toHaveValue('6.524379');
    expect(screen.getByLabelText('Longitude')).toHaveValue('3.379206');
    expect(screen.getByText(/accurate to about 13 metres/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it.each([
    [1, /did not allow/],
    [2, /could not find your location/],
    [3, /took too long/],
  ])('explains location problem %i and keeps what was typed', async (code, text) => {
    stubLocation((found, failed) => failed({ code }));
    const { user } = setup();
    await name();
    await locate(user);
    expect(screen.getByRole('alert')).toHaveTextContent(text);
    expect(screen.getByLabelText('Latitude')).toHaveValue('7.3775');
  });

  it('hides the location button when the browser cannot find a location', async () => {
    setup();
    await name();
    expect(screen.queryByRole('button', { name: 'Use my current location' })).not.toBeInTheDocument();
  });

  it('has no automatic accessibility violations', async () => {
    stubLocation(() => {});
    const { container } = setup();
    await name();
    expect(await checkAccessibility(container)).toEqual([]);
  });
});
