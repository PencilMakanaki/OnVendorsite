import { phoneProblem } from '../../features/account/form-validation.js';

export const GUARANTORS = [
  { slot: 'first', title: 'First guarantor' },
  { slot: 'second', title: 'Second guarantor' },
];

export const GUARANTOR_FIELDS = GUARANTORS.flatMap(({ slot }) => [
  `${slot}.name`,
  `${slot}.phone`,
  `${slot}.address`,
]);

// The phone and the address are protected, so the saved ones never fill the boxes.
export function guarantorsValues({ guarantors }) {
  const values = {};
  for (const { slot } of GUARANTORS) {
    values[`${slot}.name`] = guarantors[slot].name ?? '';
    values[`${slot}.phone`] = '';
    values[`${slot}.address`] = '';
  }
  return values;
}

export function guarantorsProblems(values) {
  const errors = {};
  for (const { slot, title } of GUARANTORS) {
    const id = `${slot}.phone`;
    const problem = values[id].trim() ? phoneProblem(values[id]) : '';
    if (problem) errors[id] = `${title}: ${problem}`;
  }
  return errors;
}

// A blank phone or address leaves the saved one alone (decision 104).
export function guarantorsBody(values) {
  return Object.fromEntries(
    GUARANTORS.map(({ slot }) => [
      slot,
      {
        name: values[`${slot}.name`].trim(),
        phone: values[`${slot}.phone`].trim(),
        address: values[`${slot}.address`].trim(),
      },
    ])
  );
}
