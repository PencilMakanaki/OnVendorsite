import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');

const colours = {};
for (const match of css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
  colours[match[1]] = match[2];
}

// WCAG relative luminance and contrast ratio.
function luminance(hex) {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(first, second) {
  const a = luminance(colours[first]);
  const b = luminance(colours[second]);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// [foreground, background, minimum ratio, what it is used for]
const pairs = [
  ['color-text', 'color-bg', 4.5, 'body text'],
  ['color-text', 'color-surface', 4.5, 'body text on panels'],
  ['color-text-muted', 'color-bg', 4.5, 'secondary text'],
  ['color-text-muted', 'color-surface', 4.5, 'secondary text on panels'],
  ['color-primary', 'color-bg', 4.5, 'links'],
  ['color-primary', 'color-surface', 4.5, 'links on panels'],
  ['color-text-on-primary', 'color-primary', 4.5, 'button text'],
  ['color-text-on-primary', 'color-primary-hover', 4.5, 'button text on hover'],
  ['color-error', 'color-bg', 4.5, 'error text'],
  ['color-error', 'color-surface', 4.5, 'error text on panels'],
  ['color-success', 'color-bg', 4.5, 'success text'],
  ['color-border', 'color-bg', 3, 'form field borders'],
  ['color-border', 'color-surface', 3, 'form field borders on panels'],
  ['color-focus', 'color-bg', 3, 'focus ring'],
  ['color-focus', 'color-surface', 3, 'focus ring on panels'],
];

describe('colour tokens', () => {
  it('are all six-digit hex colours that the test could read', () => {
    for (const name of new Set(pairs.flatMap(([first, second]) => [first, second]))) {
      expect(colours[name], name).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });

  it.each(pairs)('%s on %s meets %s:1 (%s)', (first, second, minimum) => {
    expect(contrast(first, second)).toBeGreaterThanOrEqual(minimum);
  });
});