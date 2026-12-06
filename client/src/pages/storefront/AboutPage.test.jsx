import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { renderApp } from '../../test/render-app.jsx';
import { checkAccessibility } from '../../test/axe.js';
import { signedInApi } from '../../test/fake-api.js';
import { ABOUT } from '../../content/about-content.js';

const heading = () => screen.findByRole('heading', { level: 1, name: 'About OnVendorsite' });

describe('AboutPage', () => {
  it('has one level-one heading and its own title', async () => {
    renderApp({ entry: '/about' });
    await heading();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    await waitFor(() => expect(document.title).toBe('About Us | OnVendorsite'));
  });

  it('shows the tagline and the whole introduction from the content file', async () => {
    renderApp({ entry: '/about' });
    await heading();
    const main = screen.getByRole('main');
    expect(within(main).getByText(ABOUT.tagline)).toBeInTheDocument();
    expect(ABOUT.intro).toHaveLength(4);
    for (const paragraph of ABOUT.intro) {
      expect(within(main).getByText(paragraph)).toBeInTheDocument();
    }
  });

  it('keeps the approved wording of the key sentences, typed out here on purpose', async () => {
    renderApp({ entry: '/about' });
    await heading();
    const main = screen.getByRole('main');
    expect(
      within(main).getByText('Bringing Businesses and Customers Closer, Everywhere.')
    ).toBeInTheDocument();
    expect(
      within(main).getByText(
        'To empower businesses of all sizes by providing an accessible digital marketplace that connects vendors with customers, simplifies commerce and creates opportunities for business growth across Nigeria.'
      )
    ).toBeInTheDocument();
    expect(
      within(main).getByText(
        'To become a trusted and accessible nationwide marketplace where businesses can reach customers regardless of their location, and customers can conveniently discover and purchase products from businesses across the country.'
      )
    ).toBeInTheDocument();
    expect(
      within(main).getByText('One Marketplace. Multiple Businesses. More Opportunities.')
    ).toBeInTheDocument();
    expect(
      within(main).getByText('Discover businesses. Shop with confidence. Grow together.')
    ).toBeInTheDocument();
  });

  it('lists the five sections in order, each as a level-two heading', async () => {
    renderApp({ entry: '/about' });
    await heading();
    const names = screen.getAllByRole('heading', { level: 2 }).map((item) => item.textContent);
    expect(names).toEqual([
      'Our Mission',
      'Our Vision',
      'What We Do',
      'Our Values',
      'Our Commitment',
    ]);
  });

  it('lists the five audiences in order, each as a level-three heading', async () => {
    renderApp({ entry: '/about' });
    await heading();
    const names = screen.getAllByRole('heading', { level: 3 }).map((item) => item.textContent);
    expect(names).toEqual([
      'For Vendors',
      'For Customers',
      'For Delivery Partners',
      'For Agents',
      'For Staff',
    ]);
  });

  it('shows the six values as terms with a description each', async () => {
    const { container } = renderApp({ entry: '/about' });
    await heading();
    const terms = [...container.querySelectorAll('.about-values dt')].map((item) => item.textContent);
    expect(terms).toEqual([
      'Accessibility',
      'Trust',
      'Opportunity',
      'Innovation',
      'Transparency',
      'Security',
    ]);
    expect(container.querySelectorAll('.about-values dd')).toHaveLength(6);
  });

  it('links to the Terms and the Privacy pages', async () => {
    renderApp({ entry: '/about' });
    await heading();
    const main = screen.getByRole('main');
    expect(within(main).getByRole('link', { name: 'Terms and Conditions' })).toHaveAttribute('href', '/terms');
    expect(within(main).getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy');
  });

  it('contains no email addresses or long numbers, because no contact details were supplied', async () => {
    renderApp({ entry: '/about' });
    await heading();
    const text = screen.getByRole('main').textContent;
    expect(text).not.toMatch(/@/);
    expect(text).not.toMatch(/\d{5,}/);
  });

  it('is in the main navigation and marked as the current page', async () => {
    renderApp({ entry: '/about' });
    await heading();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'About Us' })).toHaveAttribute('aria-current', 'page');
  });

  it('is shown to a signed-in person too, without a redirect', async () => {
    renderApp({ entry: '/about', api: signedInApi() });
    expect(await heading()).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Log out' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'About OnVendorsite' })).toBeInTheDocument();
  });

  it('is reached from the navigation, and focus moves to the new heading', async () => {
    const { user } = renderApp({ entry: '/' });
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    await user.click(within(nav).getByRole('link', { name: 'About Us' }));

    const page = await heading();
    await waitFor(() => expect(page).toHaveFocus());
  });

  it('has no automatic accessibility violations', async () => {
    const { container } = renderApp({ entry: '/about' });
    await heading();
    expect(await checkAccessibility(container)).toEqual([]);
  });
});