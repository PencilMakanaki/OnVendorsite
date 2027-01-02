import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { applicationData, branchData, branchListing, pictureData, productLine, productListing, storeData } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

const home = ({ status = 'approved', store = storeData(), ...rest } = {}) =>
  renderVendor({
    session: vendorSession(),
    application: async () => okReply({ application: applicationData({ status, canEdit: false }) }),
    store: typeof store === 'function' ? store : async () => okReply({ store }),
    ...rest,
  });
const valueOf = (term) => screen.getByText(term, { selector: 'dt' }).nextElementSibling;

describe('the store on the home page', () => {
  it('comes before the application, with the real details and a link to edit them', async () => {
    home({ store: storeData({ about: 'Since 2010.', logo: pictureData('p1') }) });
    const link = await screen.findByRole('link', { name: 'Edit your store profile' });
    expect(link).toHaveAttribute('href', '/store');
    expect(valueOf('Store name')).toHaveTextContent('Test Shop');
    expect(valueOf('Category')).toHaveTextContent('Fashion');
    expect(valueOf('Status')).toHaveTextContent('Active');
    expect(valueOf('Short description')).toHaveTextContent('Not added yet');
    expect(valueOf('About your store')).toHaveTextContent('Added');
    expect(valueOf('Logo')).toHaveTextContent('Added');
    expect(valueOf('Banner')).toHaveTextContent('Not added yet');
    expect(screen.getByRole('link', { name: 'Open your picture library' })).toHaveAttribute('href', '/store/media');
    expect(screen.getByText(/Customers cannot see your store yet/)).toBeInTheDocument();
    expect(screen.getByText('Your application is approved.')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((item) => item.textContent)).toEqual([
      'Your store',
      'Your application',
    ]);
  });

  it('is not shown or asked for before approval', async () => {
    const { api } = home({ status: 'assigned' });
    await screen.findByText('An agent is checking your details.');
    expect(screen.queryByRole('heading', { name: 'Your store' })).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalledWith('/vendor/store');
  });

  it('says when the store is suspended, without a link to edit it', async () => {
    home({ store: storeData({ status: 'suspended' }) });
    expect(await screen.findByText(/Your store is suspended/)).toBeInTheDocument();
    expect(valueOf('Status')).toHaveTextContent('Suspended');
    expect(screen.queryByRole('link', { name: /Edit/ })).not.toBeInTheDocument();
  });

  it('counts the products and links to them, also when the store is suspended', async () => {
    const list = ['published', 'published', 'draft'].map((status, i) => productLine({ id: `d${i}`, status }));
    const first = home({ products: async () => okReply(productListing(list)) });
    expect(await screen.findByRole('link', { name: 'Manage your products' })).toHaveAttribute('href', '/store/products');
    expect(valueOf('Products')).toHaveTextContent('2 published, 1 draft');
    first.unmount();

    home({ store: storeData({ status: 'suspended' }) });
    expect(await screen.findByRole('link', { name: 'See your products' })).toBeInTheDocument();
    expect(valueOf('Products')).toHaveTextContent('None added yet');
  });

  it('counts the branches and links to them, also when the store is suspended', async () => {
    const list = [branchData(), branchData({ id: 'b2', status: 'closed' })];
    const branches = async () => okReply(branchListing(list));
    const first = home({ branches });
    expect(await screen.findByRole('link', { name: 'Manage your branches' })).toHaveAttribute('href', '/store/branches');
    expect(valueOf('Branches')).toHaveTextContent('1 open, 1 closed');
    first.unmount();

    home({ store: storeData({ status: 'suspended' }) });
    expect(await screen.findByRole('link', { name: 'See your branches' })).toBeInTheDocument();
    expect(valueOf('Branches')).toHaveTextContent('None added yet');
  });

  it('is honest when an approved vendor has no store', async () => {
    home({ store: null });
    expect(await screen.findByText('We cannot find your store right now.')).toBeInTheDocument();
  });

  it('can try again after a failure, keeping focus, while the application still shows', async () => {
    const store = vi
      .fn()
      .mockResolvedValueOnce(errorReply(500, { code: 'INTERNAL', message: 'Broken.' }))
      .mockResolvedValue(okReply({ store: storeData() }));
    const { user } = home({ store });
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your store');
    expect(screen.getByText('Your application is approved.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('link', { name: 'Edit your store profile' });
    expect(screen.getByRole('heading', { level: 2, name: 'Your store' })).toHaveFocus();
  });

  it('has no automatic accessibility violations', async () => {
    const { container } = home();
    await screen.findByRole('link', { name: 'Edit your store profile' });
    expect(await checkAccessibility(container)).toEqual([]);
  });
});
