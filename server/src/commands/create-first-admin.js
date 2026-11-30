import { parseArgs } from 'node:util';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { createFirstAdminInvitation } from '../modules/invitations/invitation.service.js';

const USAGE =
  'Usage: npm run admin:create --workspace server -- --email <address> --first-name <name> --last-name <name>';

let args;
try {
  args = parseArgs({
    options: {
      email: { type: 'string' },
      'first-name': { type: 'string' },
      'last-name': { type: 'string' },
    },
    strict: true,
  }).values;
} catch (error) {
  console.error(error.message);
  console.error(USAGE);
  process.exit(1);
}

if (!args.email || !args['first-name'] || !args['last-name']) {
  console.error('All three options are required.');
  console.error(USAGE);
  process.exit(1);
}

let exitCode = 0;
try {
  await connectDatabase();
  const result = await createFirstAdminInvitation({
    email: args.email,
    firstName: args['first-name'],
    lastName: args['last-name'],
  });

  if (result.status === 'ok') {
    console.log('First administrator invitation created.');
    console.log('Open this link in a browser within 48 hours. It works once:');
    console.log('');
    console.log(result.link);
    console.log('');
    console.log('Anyone who sees this link can use it. Clear the terminal when you are done.');
    console.log(`AUDIT: first-admin invitation created for ${result.invitation.email} at ${new Date().toISOString()}`);
  } else {
    exitCode = 1;
    const reasons = {
      admin_exists:
        'An active administrator already exists. Invite more administrators from the admin portal.',
      email_in_use: 'That email address already has an account.',
      conflict: 'Another invitation for this email was just created. Try again.',
      invalid: result.message,
    };
    console.error(reasons[result.status] ?? 'The invitation could not be created.');
  }
} catch (error) {
  console.error('Command failed:', error.message);
  exitCode = 1;
} finally {
  await disconnectDatabase().catch(() => {});
}
process.exit(exitCode);