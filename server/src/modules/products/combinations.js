const same = (text) => text.toLowerCase();

// Every combination of the choices, in order. Without options there is exactly one, and it
// has no choices.
export function combinationsOf(options) {
  return options.reduce(
    (found, { values }) => found.flatMap((start) => values.map((value) => [...start, value])),
    [[]]
  );
}

export const toChoices = (options, values) =>
  values.map((value, index) => ({ option: options[index].name, value }));

// The same combination always gives the same key, whatever its capitals or the order of the options.
export const choiceKeyOf = (choices) =>
  JSON.stringify(
    choices.map(({ option, value }) => [same(option), same(value)]).sort(([a], [b]) => (a < b ? -1 : 1))
  );

export const hasDuplicates = (texts) => new Set(texts.map(same)).size !== texts.length;
