import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Button from './Button.jsx';
import TextField from './TextField.jsx';
import Alert from './Alert.jsx';
import ErrorSummary from './ErrorSummary.jsx';
import { checkAccessibility } from '../test/axe.js';

// A field that keeps its own value, like a real form would.
function Controlled(props) {
  const [value, setValue] = useState('');
  return <TextField {...props} value={value} onChange={(event) => setValue(event.target.value)} />;
}

describe('Button', () => {
  it('is a plain button unless told otherwise', () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'button');
  });

  it('calls onClick when pressed', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

   it('stays in the Tab order, says it is disabled and ignores clicks while busy', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button busy onClick={onClick}>
        Save
      </Button>
    );
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();

    // The first Tab from the top of the page must land on it.
    await user.tab();
    expect(button).toHaveFocus();

    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(button).toHaveFocus();
  });
  
  it('does not submit a form while busy', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" busy>
          Create account
        </Button>
      </form>
    );
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits a form when not busy', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit">Create account</Button>
      </form>
    );
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe('TextField', () => {
  it('connects the label to the input', () => {
    render(<Controlled id="email" label="Email address" />);
    expect(screen.getByLabelText('Email address')).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByRole('textbox', { name: 'Email address' })).toBeInTheDocument();
  });

  it('describes the input with its hint', () => {
    render(<Controlled id="email" label="Email address" hint="We will send a code here." />);
    expect(screen.getByLabelText('Email address')).toHaveAccessibleDescription(
      'We will send a code here.'
    );
  });

  it('marks an error on the input and reads it out after the hint', () => {
    render(
      <Controlled
        id="email"
        label="Email address"
        hint="We will send a code here."
        error="Enter an email address."
      />
    );
    const input = screen.getByLabelText('Email address');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(/We will send a code here/);
    expect(input).toHaveAccessibleDescription(/Error: Enter an email address\./);
  });

  it('has no invalid state and no description when there is nothing to say', () => {
    render(<Controlled id="email" label="Email address" />);
    const input = screen.getByLabelText('Email address');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
  });

  it('marks required fields, and says so in the label when a field is optional', () => {
    render(
      <>
        <Controlled id="email" label="Email address" />
        <Controlled id="phone" label="Phone number" optional />
      </>
    );
    expect(screen.getByLabelText('Email address')).toHaveAttribute('aria-required', 'true');

    const phone = screen.getByLabelText('Phone number (optional)');
    expect(phone).not.toHaveAttribute('aria-required');
  });

  it('shows what the person types', async () => {
    const user = userEvent.setup();
    render(<Controlled id="email" label="Email address" autoComplete="email" />);
    const input = screen.getByLabelText('Email address');
    await user.type(input, 'ada@example.com');
    expect(input).toHaveValue('ada@example.com');
    expect(input).toHaveAttribute('autocomplete', 'email');
  });

  it('allows pasting into a password field', async () => {
    const user = userEvent.setup();
    render(<Controlled id="password" label="Password" type="password" autoComplete="new-password" />);
    const input = screen.getByLabelText('Password');
    await user.click(input);
    await user.paste('a-long-test-password');
    expect(input).toHaveValue('a-long-test-password');
  });
});

describe('Alert', () => {
  it('announces errors at once and starts with a text label', () => {
    render(<Alert variant="error">Something went wrong.</Alert>);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Error: Something went wrong.');
  });

  it('announces success politely', () => {
    render(<Alert variant="success">Your account is ready.</Alert>);
    expect(screen.getByRole('status')).toHaveTextContent('Success: Your account is ready.');
  });

  it('announces notes politely', () => {
    render(<Alert>All fields are required unless marked optional.</Alert>);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Note: All fields are required unless marked optional.'
    );
  });
});

describe('ErrorSummary', () => {
  const errors = [
    { id: 'email', message: 'Enter your email address' },
    { id: 'password', message: 'Enter a password' },
  ];

  it('shows nothing when there are no errors', () => {
    const { container } = render(<ErrorSummary errors={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lists each error as a link to its field, under a heading', () => {
    render(<ErrorSummary errors={errors} />);
    expect(screen.getByRole('heading', { level: 2, name: 'There is a problem' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Enter your email address' })).toHaveAttribute(
      'href',
      '#email'
    );
    expect(screen.getByRole('link', { name: 'Enter a password' })).toHaveAttribute(
      'href',
      '#password'
    );
  });

  it('moves focus to the field when its link is used', async () => {
    const user = userEvent.setup();
    render(
      <>
        <ErrorSummary errors={errors} />
        <Controlled id="email" label="Email address" />
        <Controlled id="password" label="Password" type="password" />
      </>
    );
    await user.click(screen.getByRole('link', { name: 'Enter a password' }));
    expect(screen.getByLabelText('Password')).toHaveFocus();
  });

  it('takes focus only when the submit signal rises, never on first render', () => {
    const { rerender } = render(<ErrorSummary errors={errors} focusSignal={0} />);
    const summary = screen.getByRole('alert');
    expect(summary).not.toHaveFocus();

    rerender(<ErrorSummary errors={errors} focusSignal={1} />);
    expect(summary).toHaveFocus();
  });
});

function DemoForm({ withErrors }) {
  const errors = withErrors
    ? [
        { id: 'email', message: 'Enter your email address' },
        { id: 'password', message: 'Enter a password' },
      ]
    : [];

  return (
    <main>
      <h1>Create account</h1>
      <ErrorSummary errors={errors} focusSignal={0} />
      <Alert>All fields are required unless marked optional.</Alert>
      <form noValidate>
        <TextField
          id="email"
          label="Email address"
          type="email"
          autoComplete="email"
          value=""
          onChange={() => {}}
          error={withErrors ? 'Enter your email address' : undefined}
        />
        <TextField
          id="phone"
          label="Phone number"
          optional
          type="tel"
          autoComplete="tel"
          hint="For example 08031234567."
          value=""
          onChange={() => {}}
        />
        <TextField
          id="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          value=""
          onChange={() => {}}
          error={withErrors ? 'Enter a password' : undefined}
        />
        <Button type="submit">Create account</Button>
      </form>
    </main>
  );
}

describe('the components together', () => {
  it('have no automatic accessibility violations in a form', async () => {
    const { container } = render(<DemoForm withErrors={false} />);
    expect(await checkAccessibility(container)).toEqual([]);
  });

  it('have no automatic accessibility violations in a form with errors', async () => {
    const { container } = render(<DemoForm withErrors />);
    expect(await checkAccessibility(container)).toEqual([]);
  });
});