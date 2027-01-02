import { readPrice } from './money.js';

// The server has its own copy of these numbers, and both must change together.
export const OPTION_LIMITS = { options: 3, name: 40, choices: 20, choice: 50, combinations: 100, sku: 40 };

export const tidy = (text) => text.replace(/\s+/g, ' ').trim();
const plain = (text) => tidy(text).toLowerCase();

// In the form an option is { key, name, values, typed }. "key" never changes, so a new name keeps
// its prices. "typed" is a choice that is still in the box. "cells" holds what was typed for each
// combination, by its key, also for combinations that are not there at the moment, so a price
// comes back when a choice does.
export const EMPTY_CELL = { price: '', sku: '', active: true };

const keyOf = (pairs) => JSON.stringify(pairs.map(([key, value]) => [key, plain(value)]).sort());

// Every combination as { key, pairs, choices }. Without options there is exactly one. An option
// without choices does not count yet.
export function combinationsOf(options) {
  const lists = options.filter(({ values }) => values.length > 0);
  return lists
    .reduce(
      (found, { key, values }) => found.flatMap((pairs) => values.map((value) => [...pairs, [key, value]])),
      [[]]
    )
    .map((pairs) => ({ key: keyOf(pairs), pairs, choices: pairs.map(([, value]) => value) }));
}

export const cellOf = ({ cells }, key) => cells[key] ?? EMPTY_CELL;

export const withCell = (values, key, changes) => ({
  ...values,
  cells: { ...values.cells, [key]: { ...cellOf(values, key), ...changes } },
});

export const withOnePrice = (values, price) =>
  combinationsOf(values.options).reduce((next, { key }) => withCell(next, key, { price }), values);

// Changes the options. When a whole option comes or goes, a combination keeps the price of the one
// it grew out of: "40" becomes "40, Red". Only one can keep the stock code, because it is unique.
export function withOptions(values, options) {
  const before = combinationsOf(values.options);
  const cells = { ...values.cells };
  const codes = new Set();
  for (const { key, pairs } of combinationsOf(options)) {
    if (cells[key]) continue;
    const now = new Map(pairs);
    const source = before.find(
      (old) =>
        old.pairs.length !== pairs.length &&
        old.pairs.every(([option, value]) => !now.has(option) || plain(now.get(option)) === plain(value)) &&
        values.cells[old.key]
    );
    if (!source) continue;
    const from = values.cells[source.key];
    cells[key] = { ...from, sku: codes.has(source.key) ? '' : from.sku };
    codes.add(source.key);
  }
  return { ...values, options, cells };
}

// A key is never used again, or a new option could find the prices of one that was removed.
let made = 0;
export function newOption() {
  made += 1;
  return { key: `new${made}`, name: '', values: [], typed: '' };
}

// Why the typed choice cannot be added, or an empty text.
export function choiceProblem(options, option) {
  const choice = tidy(option.typed);
  if (!choice) return 'Type a choice first';
  if (choice.length > OPTION_LIMITS.choice) {
    return `A choice must be ${OPTION_LIMITS.choice} characters or fewer. It has ${choice.length}`;
  }
  if (option.values.some((value) => plain(value) === plain(choice))) return `${choice} is already there`;
  if (option.values.length >= OPTION_LIMITS.choices) {
    return `An option can have up to ${OPTION_LIMITS.choices} choices`;
  }
  const next = options.map((item) => (item === option ? { ...item, values: [...item.values, choice] } : item));
  const count = combinationsOf(next).length;
  return count > OPTION_LIMITS.combinations
    ? `That would make ${count} combinations. The most is ${OPTION_LIMITS.combinations}`
    : '';
}

// The ids of the boxes of the options and the combinations, in the order of the page.
export const nameId = (option) => `option-${option.key}-name`;
export const choiceId = (option) => `option-${option.key}-choice`;
export const optionFields = ({ options }) => {
  const names = ['options', ...options.flatMap((option) => [nameId(option), choiceId(option)])];
  const boxes = combinationsOf(options).flatMap((_, i) => [`active-${i}`, `price-${i}`, `sku-${i}`]);
  // The one price comes before the options, and the combinations after them.
  return options.some(({ values }) => values.length > 0)
    ? [...names, ...boxes]
    : [...boxes, ...names];
};

export function optionProblems(values) {
  const problems = {};
  const names = new Set();
  for (const option of values.options) {
    const name = tidy(option.name);
    if (!name) problems[nameId(option)] = 'Enter the option name, or remove the option';
    else if (name.length > OPTION_LIMITS.name) {
      problems[nameId(option)] =
        `The option name must be ${OPTION_LIMITS.name} characters or fewer. It has ${name.length}`;
    } else if (names.has(plain(name))) problems[nameId(option)] = `Another option is already called ${name}`;
    names.add(plain(name));

    if (option.typed.trim()) {
      problems[choiceId(option)] = `${tidy(option.typed)} is not added yet. Choose Add choice, or clear the box`;
    } else if (option.values.length === 0) {
      problems[choiceId(option)] = 'Add at least one choice, or remove the option';
    }
  }

  const codes = new Set();
  combinationsOf(values.options).forEach(({ key }, i) => {
    const { price, sku } = cellOf(values, key);
    const { problem } = readPrice(price);
    if (problem) problems[`price-${i}`] = problem;
    const code = plain(sku);
    if (code.length > OPTION_LIMITS.sku) {
      problems[`sku-${i}`] =
        `The stock code must be ${OPTION_LIMITS.sku} characters or fewer. It has ${code.length}`;
    } else if (code && codes.has(code)) {
      problems[`sku-${i}`] = `Another combination already has the stock code ${tidy(sku)}`;
    }
    codes.add(code);
  });
  return problems;
}

// What the server wants: the options, and every combination once. One price is always for sale.
export function optionBody(values) {
  const combinations = combinationsOf(values.options);
  return {
    options: values.options.map(({ name, values: choices }) => ({ name: tidy(name), values: choices })),
    variants: combinations.map(({ key, choices }) => {
      const { price, sku, active } = cellOf(values, key);
      return { choices, price: readPrice(price).kobo ?? null, sku, active: choices.length === 0 || active };
    }),
  };
}

// The box that a message about all combinations is really about.
export function variantsTarget(values) {
  const cells = combinationsOf(values.options).map(({ key }) => cellOf(values, key));
  if (values.options.length > 0 && !cells.some(({ active }) => active)) return 'active-0';
  const empty = cells.findIndex(({ price, active }) => active && !price.trim());
  return `price-${Math.max(0, empty)}`;
}
