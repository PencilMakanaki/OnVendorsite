import { idleApi } from '../../test/fake-api.js';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import App from '../../App.jsx';
import { checkAccessibility } from '../../test/axe.js';

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App api={idleApi()} />
    </MemoryRouter>
  );
}

describe('the draft legal pages', () => {
  it('shows the Terms page with a draft notice and its own title', () => {
    renderAt('/terms');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Terms and Conditions' })
    ).toBeInTheDocument();
    expect(document.title).toBe('Terms and Conditions | OnVendorsite');
    expect(screen.getByRole('status')).toHaveTextContent(/draft/i);
  });

  it('shows the Privacy page with a draft notice and its own title', () => {
    renderAt('/privacy');
    expect(screen.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeInTheDocument();
    expect(document.title).toBe('Privacy Policy | OnVendorsite');
    expect(screen.getByRole('status')).toHaveTextContent(/draft/i);
  });

  it('is reachable from the footer, and focus moves to the new heading', async () => {
    const user = userEvent.setup();
    renderAt('/');
    expect(screen.getByRole('navigation', { name: 'Legal' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Terms and Conditions' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Terms and Conditions' })).toHaveFocus();

    await user.click(screen.getByRole('link', { name: 'Privacy Policy' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toHaveFocus();
  });

  it('has no automatic accessibility violations on the Terms page', async () => {
    const { container } = renderAt('/terms');
    expect(await checkAccessibility(container)).toEqual([]);
  });

  it('has no automatic accessibility violations on the Privacy page', async () => {
    const { container } = renderAt('/privacy');
    expect(await checkAccessibility(container)).toEqual([]);
  });
});