import { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import TextAreaField from './TextAreaField.jsx';

function Example({ start = '' }) {
  const [value, setValue] = useState(start);
  return (
    <TextAreaField
      id="note"
      label="Note"
      hint="Say something."
      optional
      limit={100}
      value={value}
      onChange={(event) => setValue(event.target.value)}
    />
  );
}
const type = (length) =>
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'a'.repeat(length) } });
const pause = () => act(() => vi.advanceTimersByTime(1000));

afterEach(() => vi.useRealTimers());

describe('TextAreaField', () => {
  it('ties the label, hint and limit to the box, and shows the count', () => {
    render(<Example start="abc" />);
    const box = screen.getByRole('textbox', { name: /^Note ?\(optional\)$/ });
    expect(box).toHaveAccessibleDescription('Say something. Up to 100 characters.');
    expect(box).not.toHaveAttribute('aria-required');
    expect(screen.getByText('3 of 100 characters used')).toBeInTheDocument();
  });

  it('announces the count only near the limit, and only after a pause', () => {
    vi.useFakeTimers();
    render(<Example />);
    const status = screen.getByRole('status');
    type(50);
    pause();
    expect(status).toBeEmptyDOMElement();

    type(95);
    expect(status).toBeEmptyDOMElement();
    pause();
    expect(status).toHaveTextContent('5 characters left.');

    type(103);
    pause();
    expect(status).toHaveTextContent('3 characters too many.');
    type(10);
    pause();
    expect(status).toBeEmptyDOMElement();
  });

  it('says nothing about a saved long text until the person types', () => {
    vi.useFakeTimers();
    render(<Example start={'a'.repeat(99)} />);
    pause();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
