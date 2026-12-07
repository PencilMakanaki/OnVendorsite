import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RecoveryCodes from './RecoveryCodes.jsx';
import { checkAccessibility } from '../test/axe.js';

const CODES = ['aaaa-bbbb-cccc-dddd', 'eeee-ffff-gggg-hhhh', 'jjjj-kkkk-mmmm-nnnn'];

function setup() {
  const user = userEvent.setup();
  const onDone = vi.fn(async () => {});
  const view = render(
    <RecoveryCodes codes={CODES} intro="Two-step verification is now on." onDone={onDone} />
  );
  return { user, onDone, ...view };
}

describe('RecoveryCodes', () => {
  it('lists every code and says they are shown only once', () => {
    setup();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(CODES);
    expect(screen.getByText(/shown only now/)).toBeInTheDocument();
    expect(screen.getByText('Two-step verification is now on.')).toBeInTheDocument();
  });

  it('refuses to continue until the box is ticked, shows why and focuses the box', async () => {
    const { user, onDone } = setup();
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(onDone).not.toHaveBeenCalled();
    const box = screen.getByRole('checkbox', { name: 'I have saved my recovery codes' });
    expect(box).toHaveFocus();
    expect(box).toHaveAccessibleDescription(/Tick the box to confirm/);
  });

  it('continues once the box is ticked', async () => {
    const { user, onDone } = setup();
    await user.click(screen.getByRole('checkbox', { name: 'I have saved my recovery codes' }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('copies all the codes, one per line, and says so', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Copy codes' }));
    expect(await navigator.clipboard.readText()).toBe(CODES.join('\n'));
    expect(screen.getByText('Copied to the clipboard. Paste it somewhere safe.')).toBeInTheDocument();
  });

  it('says so, and how to copy by hand, when copying fails', async () => {
    const { user } = setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('blocked'));
    await user.click(screen.getByRole('button', { name: 'Copy codes' }));
    expect(
      await screen.findByText('Could not copy automatically. Select the codes and copy them yourself.')
    ).toBeInTheDocument();
  });

  it('uses the label it is given on the continue button', () => {
    render(<RecoveryCodes codes={CODES} intro="x" continueLabel="I have saved them" onDone={async () => {}} />);
    expect(screen.getByRole('button', { name: 'I have saved them' })).toBeInTheDocument();
  });

  it('has no automatic accessibility violations, with and without the error', async () => {
    const { user, container } = setup();
    expect(await checkAccessibility(container)).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await checkAccessibility(container)).toEqual([]);
  });
});