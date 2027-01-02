import { z } from 'zod';
import { plainLine, plainText } from '../../utils/plain-text.js';
import { combinationsOf, hasDuplicates } from './combinations.js';
import {
  CONDITIONS,
  MAX_BRAND_LENGTH,
  MAX_CHOICES,
  MAX_CHOICE_LENGTH,
  MAX_COMBINATIONS,
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  MAX_OPTIONS,
  MAX_OPTION_NAME_LENGTH,
  MAX_PHOTOS,
  MAX_PRICE,
  MAX_SKU_LENGTH,
  MIN_PRICE,
  PRODUCT_STATUSES,
} from './product.constants.js';

const oneLine = (text) => text.replace(/\s+/g, ' ');

const option = z.strictObject({
  name: plainLine('The option name', MAX_OPTION_NAME_LENGTH),
  values: z
    .array(plainLine('The choice', MAX_CHOICE_LENGTH), { message: 'Add at least one choice.' })
    .min(1, 'Add at least one choice.')
    .max(MAX_CHOICES, `An option can have up to ${MAX_CHOICES} choices.`)
    .refine((values) => !hasDuplicates(values), 'Two choices are the same.'),
});

const PRICE_MESSAGE = 'Enter a price from ₦1 to ₦1,000,000,000.';
const variant = z.strictObject({
  choices: z.array(plainLine('The choice', MAX_CHOICE_LENGTH)).max(MAX_OPTIONS),
  // Whole kobo, so no fraction is ever rounded.
  price: z
    .number({ message: PRICE_MESSAGE })
    .int(PRICE_MESSAGE)
    .min(MIN_PRICE, PRICE_MESSAGE)
    .max(MAX_PRICE, PRICE_MESSAGE)
    .nullable(),
  sku: plainText('The stock code', MAX_SKU_LENGTH, oneLine),
  active: z.boolean({ message: 'Say whether this combination is for sale.' }),
});

// The product is sent whole each time, so a half-sent form can never clear a detail. Only the
// name must be filled in: the rest is checked at publishing (see product.checks.js).
const details = {
  name: plainLine('The product name', MAX_NAME_LENGTH),
  description: plainText('The description', MAX_DESCRIPTION_LENGTH),
  categorySlug: z.string({ message: 'Choose a category from the list.' }).trim().max(80),
  condition: z.enum(['', ...CONDITIONS], { message: 'Choose a condition from the list.' }),
  brand: plainText('The brand', MAX_BRAND_LENGTH, oneLine),
  photoIds: z
    .array(z.string().regex(/^[0-9a-f]{24}$/, 'Choose pictures from your library.'), {
      message: 'Choose pictures from your library.',
    })
    .max(MAX_PHOTOS, `A product can have up to ${MAX_PHOTOS} photos.`)
    .refine((ids) => new Set(ids).size === ids.length, 'The same picture is chosen twice.'),
  photosConfirmed: z.boolean({ message: 'Say whether the photos show the real item.' }),
  options: z
    .array(option, { message: 'The options are missing.' })
    .max(MAX_OPTIONS, `A product can have up to ${MAX_OPTIONS} options.`)
    .refine((options) => !hasDuplicates(options.map(({ name }) => name)), 'Two options have the same name.'),
  variants: z
    .array(variant, { message: 'The prices are missing.' })
    .max(MAX_COMBINATIONS, `A product can have up to ${MAX_COMBINATIONS} combinations.`),
};

// Every combination exactly once, in any order.
function checkCombinations({ options, variants }, context) {
  const add = (path, message) => context.addIssue({ code: 'custom', path: [path], message });
  const count = options.reduce((total, { values }) => total * values.length, 1);
  if (count > MAX_COMBINATIONS) {
    add('options', `These options make ${count} combinations. The most is ${MAX_COMBINATIONS}.`);
    return;
  }
  const key = (choices) => JSON.stringify(choices.map((choice) => choice.toLowerCase()));
  const wanted = new Set(combinationsOf(options).map(key));
  const given = new Set(variants.map(({ choices }) => key(choices)));
  const matches = variants.length === wanted.size && [...wanted].every((item) => given.has(item));
  if (!matches) add('variants', 'The prices do not match the options. Each combination is needed once.');

  const codes = variants.map(({ sku }) => sku).filter(Boolean);
  if (hasDuplicates(codes)) add('variants', 'Two combinations have the same stock code.');
}

export const newProductSchema = z.strictObject(details).superRefine(checkCombinations);
export const productSchema = z
  .strictObject({
    ...details,
    version: z.number({ message: 'The version is missing.' }).int().min(1),
  })
  .superRefine(checkCombinations);

export const listQuerySchema = z.strictObject({
  status: z.enum(PRODUCT_STATUSES, { message: 'That is not a product status.' }).optional(),
  search: z.string().trim().max(100).default(''),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
