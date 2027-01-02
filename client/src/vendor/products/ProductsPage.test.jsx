import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { checkAccessibility } from '../../test/axe.js';
import { productLine, productListing } from '../../test/application-data.js';
import { errorReply, okReply } from '../../test/fake-api.js';
import { renderVendor, vendorSession } from '../../test/render-vendor.jsx';

const shoe = productLine();
const bag = productLine({ id: 'd2', name: 'Bag', status: 'published', photo: null, priceFrom: 100000, priceTo: 250050 });
const plain = productLine({ id: 'd3', name: 'Cap', priceFrom: null, priceTo: null });
const lost = errorReply(0, { code: 'NETWORK', message: 'We could not reach the server.' });

const setup = (products = async () => okReply(productListing([shoe, bag, plain]))) =>
  renderVendor({ entry: '/store/products', session: vendorSession(), products });
const button = (name) => screen.getByRole('button', { name });
const products = () => screen.findByRole('heading', { level: 2, name: 'Products' });

describe('the list of products', () => {
  it('shows each product with its status and price, and links to it', async () => {
    const { container } = setup();
    const link = await screen.findByRole('link', { name: 'Red running shoe' });
    expect(link).toHaveAttribute('href', '/store/products/d1');
    expect(within(link.closest('li')).getByText('Draft. ₦15,000.')).toBeInTheDocument();
    expect(screen.getByText('Published. ₦1,000 to ₦2,500.50.')).toBeInTheDocument();
    expect(screen.getByText('Draft. No price yet.')).toBeInTheDocument();
    expect(screen.getByText('Showing 3 products. Your store can have 500.')).toHaveAttribute('role', 'status');
    expect(screen.getByRole('link', { name: 'Add a product' })).toHaveAttribute('href', '/store/products/new');
    expect(container.querySelectorAll('img')).toHaveLength(2);
    await waitFor(() => expect(document.title).toBe('Products | OnVendorsite'));
    await checkAccessibility(container);
  });

  it('searches and filters only when asked', async () => {
    const answer = vi.fn(async (rest) =>
      okReply(rest ? productListing([], { counts: { draft: 3, published: 0, archived: 0 } }) : productListing([shoe]))
    );
    const { user } = setup(answer);
    await user.type(await screen.findByLabelText('Search the product names'), ' red shoe ');
    await user.selectOptions(screen.getByLabelText('Show'), 'Published');
    expect(answer).toHaveBeenCalledTimes(1);
    await user.click(button('Show products'));
    expect(await screen.findByText('No products match.')).toBeInTheDocument();
    expect(answer).toHaveBeenLastCalledWith('?search=red+shoe&status=published');
    expect(screen.getByLabelText('Search the product names')).toHaveValue(' red shoe ');
    expect(button('Show products')).toHaveFocus();
  });

  it('goes through the pages, with focus on the heading', async () => {
    const counts = { draft: 21, published: 0, archived: 0 };
    const { user } = setup(async (rest) =>
      okReply(
        rest === '?page=2'
          ? productListing([bag], { page: 2, total: 21, counts })
          : productListing(Array.from({ length: 20 }, (_, i) => productLine({ id: `x${i}` })), { total: 21, counts })
      )
    );
    expect(await screen.findByText(/^Showing 1 to 20 of 21 products/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Previous page' })).not.toBeInTheDocument();
    await user.click(button('Next page'));
    expect(await screen.findByText(/^Showing 21 to 21 of 21 products/)).toBeInTheDocument();
    await waitFor(async () => expect(await products()).toHaveFocus());
    expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument();
    await user.click(button('Previous page'));
    expect(await screen.findByText(/^Showing 1 to 20/)).toBeInTheDocument();
  });

  it('says when there is nothing yet, or no store, or no change is possible', async () => {
    const first = setup(async () => okReply(productListing()));
    expect(await screen.findByText('You have not added a product yet.')).toBeInTheDocument();
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
    first.unmount();

    const second = setup(async () => errorReply(403, { code: 'NO_STORE', message: 'After your approval.' }));
    expect(await screen.findByText('After your approval.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add a product' })).not.toBeInTheDocument();
    second.unmount();

    const third = setup(async () => okReply(productListing([shoe], { canEdit: false })));
    expect(await screen.findByText(/Your store is suspended/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Red running shoe' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add a product' })).not.toBeInTheDocument();
    third.unmount();

    setup(async () => okReply(productListing([shoe], { limit: 1 })));
    await screen.findByRole('link', { name: 'Red running shoe' });
    expect(screen.queryByRole('link', { name: 'Add a product' })).not.toBeInTheDocument();
  });

  it('can try again after a failure, and keeps what was typed', async () => {
    const answer = vi
      .fn()
      .mockResolvedValueOnce(okReply(productListing([shoe])))
      .mockResolvedValueOnce(lost)
      .mockResolvedValue(okReply(productListing([shoe])));
    const { user } = setup(answer);
    await user.type(await screen.findByLabelText('Search the product names'), 'red');
    await user.click(button('Show products'));
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your products.');
    expect(screen.getByLabelText('Search the product names')).toHaveValue('red');
    await user.click(button('Try again'));
    expect(await screen.findByRole('link', { name: 'Red running shoe' })).toBeInTheDocument();
    await waitFor(async () => expect(await products()).toHaveFocus());
    expect(answer).toHaveBeenLastCalledWith('?search=red');
  });
});
