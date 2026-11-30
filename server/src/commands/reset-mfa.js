import { parseArgs } from 'node:util';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { resetMfaForUser } from '../modules/auth/mfa-reset.service.js';

const USAGE =
  'Usage: npm run mfa:reset --workspace server -- --email <address> --confirm <same address>';

let args;
try {
  args = parseArgs({
    options: { email: { type: 'string' }, confirm: { type: 'string' } },
    strict: true,
  }).values;
} catch (error) {
  console.error(error.message);
  console.error(USAGE);
  process.exit(1);
}

const email = args.email?.trim().toLowerCase();
const confirm = args.confirm?.trim().toLowerCase();

if (!email || !confirm) {
  console.error('Both --email and --confirm are required.');
  console.error(USAGE);
  process.exit(1);
}
if (email !== confirm) {
  console.error('The two email addresses do not match. Nothing was changed.');
  process.exit(1);
}

let exitCode = 0;
try {
  await connectDatabase();
  const result = await resetMfaForUser(email);

  if (result.status === 'ok') {
    console.log(`MFA reset for ${email}. Sessions revoked: ${result.sessionsRevoked}.`);
    console.log('The password was not changed. The person must set up MFA again at next login.');
    console.log(`AUDIT: MFA reset for ${email} (${result.role}) at ${new Date().toISOString()}`);
  } else {
    exitCode = 1;
    console.error('No account with that email address was found. Nothing was changed.');
  }
} catch (error) {
  console.error('Command failed:', error.message);
  exitCode = 1;
} finally {
  await disconnectDatabase().catch(() => {});
}
process.exit(exitCode);