export const STORE_PATH = '/store';
export const loadStore = (api) => api.get('/vendor/store');

// The server has its own copy of these two numbers, and both must change together.
export const LIMITS = { shortDescription: 160, about: 1500 };
export const STORE_FIELDS = Object.keys(LIMITS);
const NAMES = { shortDescription: 'The short description', about: 'The text about your store' };

export const storeValues = ({ shortDescription, about }) => ({ shortDescription, about });

export function storeProblems(values) {
  const problems = {};
  for (const field of STORE_FIELDS) {
    const length = values[field].trim().length;
    if (length > LIMITS[field]) {
      problems[field] =
        `${NAMES[field]} must be ${LIMITS[field].toLocaleString('en')} characters or fewer. ` +
        `It has ${length.toLocaleString('en')}`;
    }
  }
  return problems;
}

const STATUS_TEXT = new Map([
  ['active', 'Active'],
  ['suspended', 'Suspended'],
]);
export const storeStatus = (store) => STATUS_TEXT.get(store.status) ?? 'Not active';

export const SUSPENDED_TEXT = 'Your store is suspended, so you cannot change it right now.';
