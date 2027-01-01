import { Application } from './application.model.js';
import { call, makeUser, sessionFor } from './application-test-helpers.js';
import { fillApplication } from './application-fixtures.js';

// A staff or admin account holding exactly the permissions given (decision 123).
export async function makeReviewer(role, permissions) {
  const user = await makeUser(role, { permissions });
  return { user, tokens: await sessionFor(user, role) };
}

export const makeAgent = (overrides = {}) => makeUser('agent', overrides);

// "path" starts after /api/v1/review.
export const review = (tokens, method, path, body, options) =>
  call(tokens, method, `/review${path}`, body, options);

// A vendor with a complete application that has really been submitted.
export async function submittedApplication() {
  const vendor = await makeUser('vendor');
  const tokens = await sessionFor(vendor);

  const started = await call(tokens, 'post', '/vendor/application', {});
  if (started.status !== 201) throw new Error(`Could not start: ${JSON.stringify(started.body)}`);
  await fillApplication(tokens);
  const done = await call(tokens, 'post', '/vendor/application/submit', {});
  if (done.status !== 200) throw new Error(`Could not submit: ${JSON.stringify(done.body)}`);

  const application = await Application.findOne({ vendorId: vendor._id });
  return { vendor, tokens, application };
}

// An application written straight to the database, for tests of lists and states.
// Pass submittedAt: null for one that was never submitted.
export async function quickApplication(options = {}) {
  const {
    vendor,
    status = 'awaiting_assignment',
    submittedAt = new Date(),
    businessName = 'Quick Stores',
    categorySlug = 'electronics',
    ...rest
  } = options;
  const owner = vendor ?? (await makeUser('vendor'));
  return Application.create({
    vendorId: owner._id,
    status,
    submittedAt,
    business: { businessName, categorySlug },
    ...rest,
  });
}