import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { env } from '../config/env.js';
import { approveTestVendor, refusalReason } from '../modules/review/approve-test-vendor.service.js';

const USAGE = 'Usage: npm run vendor:approve-test --workspace server -- --email <vendor-test address>';

let args;
try {
  args = parseArgs({ options: { email: { type: 'string' } }, strict: true }).values;
} catch (error) {
  console.error(error.message);
  console.error(USAGE);
  process.exit(1);
}

const email = args.email?.trim().toLowerCase();
if (!email) {
  console.error('--email is required.');
  console.error(USAGE);
  process.exit(1);
}

// env.nodeEnv falls back to "development", so the real setting is read here.
const settings = { email, nodeEnv: process.env.NODE_ENV, mongodbUri: env.mongodbUri };

// Refused before connecting to anything.
const reason = refusalReason(settings);
if (reason) {
  console.error(`${reason} Nothing was changed.`);
  process.exit(1);
}

async function confirm({ businessName }) {
  console.log(`This approves the test application of ${email} ("${businessName}") and creates its store.`);
  console.log('No real checks are done. It cannot be undone.');
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    // If the input closes without an answer, that counts as no.
    const closed = new Promise((resolve) => prompt.once('close', () => resolve('')));
    const answer = await Promise.race([prompt.question('Type yes to continue: '), closed]);
    return answer.trim().toLowerCase() === 'yes';
  } finally {
    prompt.close();
  }
}

const REASONS = {
  no_vendor: 'No vendor account with that email address was found.',
  not_sent: 'That vendor has no application waiting for review. Fill one in and send it first.',
  already_approved: 'That application has already been approved.',
  cancelled: 'Cancelled.',
};

let exitCode = 0;
try {
  await connectDatabase();
  const result = await approveTestVendor({ ...settings, confirm });

  if (result.status === 'ok') {
    console.log('');
    console.log(`Approved. Store created: ${result.store.name} (web address name: ${result.store.slug}).`);
    console.log(`AUDIT: test approval of ${email} at ${new Date().toISOString()}`);
  } else {
    exitCode = 1;
    console.error(`${result.reason ?? REASONS[result.status]} Nothing was changed.`);
  }
} catch (error) {
  console.error('Command failed:', error.message);
  console.error('It may have stopped part of the way. Running it again carries on from there.');
  exitCode = 1;
} finally {
  await disconnectDatabase().catch(() => {});
}
process.exit(exitCode);
