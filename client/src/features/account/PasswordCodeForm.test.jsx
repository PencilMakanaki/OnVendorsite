import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PasswordCodeForm from './PasswordCodeForm.jsx';
import { checkAccessibility } from '../../test/axe.js';
import { okReply, errorReply } from '../../test/fake-api.js';

function setup(onSubmit = vi.fn(async () => okReply({ message: 'done' }))) {
  const user = userEvent.setup();
  const view = render(
    <main>
      <h1>Test page</h1>
      <PasswordCodeForm
        idPrefix="disable"
        title="Turn off two-step verification"
        description="This logs you out of all your other devices."
        submitLabel="Turn off"
        onSubmit={onSubmit}
      />
    </main>
  );
  return { user, onSubmit, ...view };
}

const fill = async (user, password = 'a-long-test-password', code = '123 456') => {
  await user.type(screen.getByLabelText('Password'), password);
  await user.type(screen.getByLabelText('Verification code'), code);
};
const submit = (user) => user.click(screen.getByRole('button', { name: 'Turn off' }));

describe('PasswordCodeForm', () => {
  it('is a labelled region with a heading, its description and numeric one-time-code entry', () => {
    setup();
    expect(screen.getByRole('region', { name: 'Turn off two-step verification' })).toBeInTheDocument();
    expect(screen.getByText('This logs you out of all your other devices.')).toBeInTheDocument();
    const code = screen.getByLabelText('Verification code');
    expect(code).toHaveAttribute('inputmode', 'numeric');
    expect(code).toHaveAttribute('autocomplete', 'one-time-code');
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password');
  });

  it('needs both fields before asking, and puts focus on the summary', async () => {
    const { user, onSubmit } = setup();
    await submit(user);

    expect(screen.getByRole('alert')).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Enter your password' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Enter the 6-digit code from your authenticator app' })).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('sends the password and the code without spaces', async () => {
    const { user, onSubmit } = setup();
    await fill(user);
    await submit(user);
    expect(onSubmit).toHaveBeenCalledWith({ password: 'a-long-test-password', code: '123456' });
  });

  it('empties the fields after success', async () => {
    const { user } = setup();
    await fill(user);
    await submit(user);
    expect(await screen.findByLabelText('Password')).toHaveValue('');
    expect(screen.getByLabelText('Verification code')).toHaveValue('');
  });

  it('shows the server message and keeps what was typed when it is wrong', async () => {
    const onSubmit = vi.fn(async () =>
      errorReply(400, { code: 'VERIFICATION_FAILED', message: 'The password or code is incorrect.' })
    );
    const { user } = setup(onSubmit);
    await fill(user);
    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('The password or code is incorrect.');
    expect(screen.getByLabelText('Password')).toHaveValue('a-long-test-password');
  });

  it('shows the wait the server asks for and holds the button', async () => {
    const onSubmit = vi.fn(async () =>
      errorReply(429, {
        code: 'TOO_MANY_ATTEMPTS',
        message: 'Too many failed attempts. Please wait before trying again.',
        retryAfterSeconds: 30,
      })
    );
    const { user } = setup(onSubmit);
    await fill(user);
    await submit(user);

    expect(
      await screen.findByText('You can try again in 30 seconds.', { selector: 'p:not([role="status"])' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn off' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('has no automatic accessibility violations, empty and with errors', async () => {
    const { user, container } = setup();
    expect(await checkAccessibility(container)).toEqual([]);
    await submit(user);
    expect(await checkAccessibility(container)).toEqual([]);
  });
});