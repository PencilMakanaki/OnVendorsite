import { emailProblem, phoneProblem } from '../../features/account/form-validation.js';
import { DAYS } from './hours.js';

export const BRANCHES_PATH = '/store/branches';
export const NEW_BRANCH_PATH = `${BRANCHES_PATH}/new`;
export const branchPath = (id) => `${BRANCHES_PATH}/${id}`;
export const loadBranches = (api) => api.get('/vendor/store/branches');

const hourField = (day, part) => `hours.${day}.${part}`;
export const BRANCH_FIELDS = [
  'name',
  'address.line1',
  'address.city',
  'address.state',
  'location.latitude',
  'location.longitude',
  'phone',
  'email',
  ...DAYS.flatMap(({ key }) => ['kind', 'open', 'close'].map((part) => hourField(key, part))),
];

const asText = (number) => (number === null || number === undefined ? '' : String(number));

// The boxes for a place, from a branch or from the business details of the application.
export const placeValues = (address, location) => ({
  'address.line1': address?.line1 ?? '',
  'address.city': address?.city ?? '',
  'address.state': address?.state ?? '',
  'location.latitude': asText(location?.latitude),
  'location.longitude': asText(location?.longitude),
});

// "branch" is null for a new one.
export function branchValues(branch) {
  const values = {
    name: branch?.name ?? '',
    ...placeValues(branch?.address, branch?.location),
    phone: branch?.phone ?? '',
    email: branch?.email ?? '',
  };
  for (const { key } of DAYS) {
    const day = branch?.hours[key];
    values[hourField(key, 'kind')] = day?.kind ?? '';
    values[hourField(key, 'open')] = day?.open ?? '';
    values[hourField(key, 'close')] = day?.close ?? '';
  }
  return values;
}

// Monday's hours for Tuesday to Friday.
export function copyMonday(values) {
  const copied = { ...values };
  for (const { key } of DAYS.slice(1, 5)) {
    for (const part of ['kind', 'open', 'close']) {
      copied[hourField(key, part)] = values[hourField('monday', part)];
    }
  }
  return copied;
}

const NUMBER = /^-?\d+(\.\d+)?$/;
// The same generous edges around Nigeria as the server.
const AREA = { latitude: [4, 14], longitude: [2.5, 15] };

function coordinateProblem(text, name) {
  if (!text) return `Enter the ${name}`;
  if (!NUMBER.test(text)) return `The ${name} must be a number with a full stop, for example 6.5`;
  const [min, max] = AREA[name];
  return Number(text) < min || Number(text) > max
    ? `This ${name} is not in Nigeria. Check that the two numbers are not swapped`
    : '';
}

function hoursProblems(values, set) {
  DAYS.forEach(({ key, label }, index) => {
    const get = (part, day = key) => values[hourField(day, part)];
    if (!get('kind')) set(hourField(key, 'kind'), `Choose whether you are open on ${label}`);
    if (get('kind') !== 'hours') return;

    const [open, close] = [get('open'), get('close')];
    if (!open) set(hourField(key, 'open'), `Choose when you open on ${label}`);
    if (!close) set(hourField(key, 'close'), `Choose when you close on ${label}`);
    if (!open || !close) return;
    if (open === close) {
      set(hourField(key, 'close'), `${label} opens and closes at the same time. Choose open all day and night instead`);
      return;
    }
    const next = DAYS[(index + 1) % DAYS.length];
    const nextOpen = get('kind', next.key) === 'hours' ? get('open', next.key) : '';
    if (close < open && nextOpen && close > nextOpen) {
      set(hourField(key, 'close'), `${label} closes after ${next.label} has already opened`);
    }
  });
}

export function branchProblems(values) {
  const problems = {};
  const set = (field, message) => {
    if (message) problems[field] = message;
  };
  set('name', values.name.trim() ? '' : 'Enter a name for the branch');
  set('address.line1', values['address.line1'].trim() ? '' : 'Enter the street address');
  set('address.city', values['address.city'].trim() ? '' : 'Enter the city or town');
  set('address.state', values['address.state'] ? '' : 'Choose the state');
  for (const name of ['latitude', 'longitude']) {
    set(`location.${name}`, coordinateProblem(values[`location.${name}`].trim(), name));
  }
  set('phone', values.phone.trim() ? phoneProblem(values.phone) : 'Enter a phone number for the branch');
  set('email', values.email.trim() ? emailProblem(values.email) : '');
  hoursProblems(values, set);
  return problems;
}

export function branchBody(values) {
  const day = (key) => {
    const kind = values[hourField(key, 'kind')];
    if (kind !== 'hours') return { kind };
    return { kind, open: values[hourField(key, 'open')], close: values[hourField(key, 'close')] };
  };
  return {
    name: values.name.trim(),
    address: {
      line1: values['address.line1'].trim(),
      city: values['address.city'].trim(),
      state: values['address.state'],
    },
    location: {
      latitude: Number(values['location.latitude']),
      longitude: Number(values['location.longitude']),
    },
    phone: values.phone.trim(),
    email: values.email.trim(),
    hours: Object.fromEntries(DAYS.map(({ key }) => [key, day(key)])),
  };
}

const sameName = (a, b) =>
  a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase();
export const hasBranchNamed = (branches, name) => branches.some((item) => sameName(item.name, name));
