import { describe, it, expect } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Checkbox from './Checkbox.jsx';
import { checkAccessibility } from '../test/axe.js';

function Controlled({ id = 'rules', label = 'I accept the rules', ...props }) {
  const [checked, setChecked] = useState(false);
  return (
    <Checkbox
      id={id}
      label={label}
      checked={checked}
      onChange={(event) => setChecked(event.target.checked)}
      {...props}
    />
  );
}

describe('Checkbox', () => {
  it('connects the label to the checkbox', () => {
    render(<Controlled />);
    expect(screen.getByRole('checkbox', { name: 'I accept the rules' })).not.toBeChecked();
  });

  it('toggles with a click on the box, a click on the label and the Space key', async () => {
    const user = userEvent.setup();
    render(<Controlled />);
    const box = screen.getByRole('checkbox', { name: 'I accept the rules' });

    await user.click(box);
    expect(box).toBeChecked();

    await user.click(screen.getByText('I accept the rules'));
    expect(box).not.toBeChecked();

    box.focus();
    await user.keyboard(' ');
    expect(box).toBeChecked();
  });

  it('marks an error on the checkbox and reads it out', () => {
    render(<Controlled error="You must accept the rules." />);
    const box = screen.getByRole('checkbox', { name: 'I accept the rules' });
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveAccessibleDescription('Error: You must accept the rules.');
  });

  it('has no invalid state and no description when there is no error', () => {
    render(<Controlled />);
    const box = screen.getByRole('checkbox', { name: 'I accept the rules' });
    expect(box).not.toHaveAttribute('aria-invalid');
    expect(box).not.toHaveAttribute('aria-describedby');
  });

  it('keeps a link inside the label reachable, after the checkbox in the Tab order', async () => {
    const user = userEvent.setup();
    render(
      <Controlled
        label={
          <>
            I accept the <a href="#terms">Terms</a>
          </>
        }
      />
    );

    await user.tab();
    expect(screen.getByRole('checkbox')).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Terms' })).toHaveFocus();
  });

  it('has no automatic accessibility violations, with or without an error', async () => {
    const { container } = render(
      <main>
        <h1>Agree</h1>
        <Controlled id="first" label="I accept the Terms" />
        <Controlled id="second" label="I accept the Privacy Policy" error="You must accept it." />
      </main>
    );
    expect(await checkAccessibility(container)).toEqual([]);
  });
});