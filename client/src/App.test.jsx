import { idleApi } from './test/fake-api.js';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import App from './App.jsx';
import { checkAccessibility } from './test/axe.js';

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App api={idleApi()} />
    </MemoryRouter>
  );
}

describe('the storefront shell', () => {
  it('has the four landmarks and exactly one level-one heading', () => {
    renderAt('/');
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('makes the skip link the first thing a keyboard user reaches', async () => {
    renderAt('/');
    await userEvent.tab();
    const skip = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skip).toHaveFocus();
    expect(skip).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });

  it('sets the page title', () => {
    renderAt('/');
    expect(document.title).toBe('Home | OnVendorsite');
  });

  it('shows a not found page for unknown addresses', () => {
    renderAt('/nowhere');
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(document.title).toBe('Page not found | OnVendorsite');
  });

  it('does not take focus on first load', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it('moves focus to the new heading and updates the title after navigating', async () => {
    renderAt('/nowhere');
    await userEvent.click(screen.getByRole('link', { name: 'Go to the home page' }));

    const heading = screen.getByRole('heading', { level: 1, name: 'Welcome to OnVendorsite' });
    expect(heading).toHaveFocus();
    expect(document.title).toBe('Home | OnVendorsite');
  });

  it('marks the current page in the navigation', () => {
    renderAt('/');
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  });

  it('has no automatic accessibility violations on the home page', async () => {
    const { container } = renderAt('/');
    expect(await checkAccessibility(container)).toEqual([]);
  });

  it('has no automatic accessibility violations on the not found page', async () => {
    const { container } = renderAt('/nowhere');
    expect(await checkAccessibility(container)).toEqual([]);
  });
});