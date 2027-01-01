import mongoose from 'mongoose';
import { call, makeUser, sessionFor } from '../vendors/application-test-helpers.js';
import { Store } from '../stores/store.model.js';
import { DAYS } from './branch.constants.js';

let counter = 0;

export async function vendorWithStore(overrides = {}) {
  counter += 1;
  const user = await makeUser('vendor');
  const store = await Store.create({
    vendorId: user._id,
    applicationId: new mongoose.Types.ObjectId(),
    name: 'Vee Stores',
    slug: `vee-stores-${counter}`,
    categorySlug: 'electronics',
    ...overrides,
  });
  return { user, store, tokens: await sessionFor(user) };
}

// Weekdays nine to six, Saturday all day, Sunday closed.
export const weekHours = (overrides = {}) => ({
  ...Object.fromEntries(DAYS.map((day) => [day, { kind: 'hours', open: '09:00', close: '18:00' }])),
  saturday: { kind: 'all_day' },
  sunday: { kind: 'closed' },
  ...overrides,
});

export const branchBody = (overrides = {}) => ({
  name: 'Ikeja shop',
  address: { line1: '1 Test Street', city: 'Ikeja', state: 'Lagos' },
  location: { latitude: 6.6018, longitude: 3.3515 },
  phone: '08031234567',
  email: '',
  hours: weekHours(),
  ...overrides,
});

// "path" starts after /vendor/store/branches.
export const branches = (tokens, path, body, options) =>
  call(tokens, 'post', `/vendor/store/branches${path}`, body, options);
export const listOf = (tokens) => call(tokens, 'get', '/vendor/store/branches');

export async function added(tokens, overrides) {
  const res = await branches(tokens, '', branchBody(overrides));
  if (res.status !== 201) throw new Error(`Could not add: ${JSON.stringify(res.body)}`);
  return res.body.data.branch;
}
