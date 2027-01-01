import { z } from 'zod';
import { emailField } from '../auth/auth.validators.js';
import { normalisePhone } from '../auth/phone.js';
import { DAYS, NIGERIAN_STATES, NIGERIA_AREA, TIME_PATTERN } from './branch.constants.js';

const CONTROL = /[\u0000-\u001F\u007F]/;

const line = (label, max) =>
  z
    .string({ message: `${label} is required.` })
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .refine((value) => value.length > 0, `${label} is required.`)
    .refine((value) => value.length <= max, `${label} must be ${max} characters or fewer.`)
    .refine((value) => !CONTROL.test(value), `${label} has characters that cannot be used.`);

const coordinate = (label, { min, max }) =>
  z
    .number({ message: `${label} must be a number.` })
    .refine(
      (value) => value >= min && value <= max,
      `This ${label.toLowerCase()} is not in Nigeria. Check that the two numbers are not swapped.`
    );

const time = (label) =>
  z
    .string({ message: `Choose ${label}.` })
    .regex(TIME_PATTERN, `Choose ${label} on the hour or half hour.`);

const day = z.discriminatedUnion(
  'kind',
  [
    z.strictObject({ kind: z.literal('closed') }),
    z.strictObject({ kind: z.literal('all_day') }),
    z
      .strictObject({
        kind: z.literal('hours'),
        open: time('an opening time'),
        close: time('a closing time'),
      })
      .refine((value) => value.open !== value.close, {
        path: ['close'],
        message: 'The opening and closing times are the same. Choose open all day instead.',
      }),
  ],
  { message: 'Choose closed, open all day, or opening hours.' }
);

const hours = z
  .strictObject(Object.fromEntries(DAYS.map((name) => [name, day])), {
    message: 'Opening hours are required.',
  })
  .superRefine((week, context) => {
    // This can run on a week that already has problems, so it compares only real times.
    const isTime = (value) => TIME_PATTERN.test(value ?? '');
    DAYS.forEach((name, index) => {
      const today = week[name];
      const next = week[DAYS[(index + 1) % DAYS.length]];
      if (![today?.open, today?.close, next?.open].every(isTime)) return;
      if (today.close < today.open && today.close > next.open) {
        context.addIssue({
          code: 'custom',
          path: [name, 'close'],
          message: 'This closing time is after the next day has already opened.',
        });
      }
    });
  });

// The whole branch is sent each time, so a half-sent form can never clear a detail.
export const branchSchema = z.strictObject({
  name: line('The branch name', 100),
  address: z.strictObject(
    {
      line1: line('The street address', 200),
      city: line('The city or town', 100),
      state: z.enum(NIGERIAN_STATES, { message: 'Choose a state from the list.' }),
    },
    { message: 'The address is required.' }
  ),
  location: z.strictObject(
    {
      latitude: coordinate('Latitude', NIGERIA_AREA.latitude),
      longitude: coordinate('Longitude', NIGERIA_AREA.longitude),
    },
    { message: 'The map location is required.' }
  ),
  phone: z
    .string({ message: 'The phone number is required.' })
    .trim()
    .max(30, 'The phone number is too long.')
    .refine(
      (value) => normalisePhone(value) !== null,
      'Enter a Nigerian number like 08031234567, or an international number starting with +.'
    )
    .transform(normalisePhone),
  // Blank means no email.
  email: z.union([z.literal(''), emailField], { message: 'Email address is not valid.' }),
  hours,
});

export const noDetailsSchema = z.strictObject({});
