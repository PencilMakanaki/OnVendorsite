import { randomBytes } from 'node:crypto';
import { User } from '../users/user.model.js';
import { hashPassword } from '../auth/password.service.js';
import { Application } from '../vendors/application.model.js';
import { submitReport } from '../agent/agent-report.service.js';
import { Store } from '../stores/store.model.js';
import { findStoreForVendor } from '../stores/store.service.js';
import { ASSIGNABLE_STATUSES, assignApplication } from './review.service.js';
import { decideApplication } from './review-decision.service.js';

const TEST_EMAIL = /^vendor-test[^@]*@/;
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

// ".invalid" can never be a real address, so no email can reach these accounts.
export const TEST_AGENT_EMAIL = 'approve-test-agent@onvendorsite.invalid';
export const TEST_REVIEWER_EMAIL = 'approve-test-reviewer@onvendorsite.invalid';

export function isLocalDatabase(uri) {
  const match = /^mongodb:\/\/(?:[^@/]*@)?([^/?]+)/.exec(uri ?? '');
  if (!match) return false;
  return match[1].split(',').every((host) => LOCAL_HOSTS.includes(host.replace(/:\d+$/, '')));
}

// Returns the reason this may not run, or null. "nodeEnv" must be the real setting, not a
// default, so a server with the setting missing is refused.
export function refusalReason({ nodeEnv, mongodbUri, email }) {
  if (nodeEnv !== 'development') return 'This command works only when NODE_ENV is "development".';
  if (!isLocalDatabase(mongodbUri)) return 'This command works only on a database on this computer.';
  if (!TEST_EMAIL.test(email)) {
    return 'This command works only for accounts whose email starts with "vendor-test".';
  }
  return null;
}

// Nobody can log in to these: the password is random and thrown away, and the account is
// deactivated, so its password cannot be reset either.
async function testAccount({ email, role, lastName }) {
  const existing = await User.findOne({ email });
  if (existing) return existing;
  return User.create({
    email,
    firstName: 'Test',
    lastName,
    passwordHash: await hashPassword(randomBytes(32).toString('base64url')),
    role,
    status: 'deactivated',
  });
}

const stopUnlessOk = (step, result) => {
  if (result.status !== 'ok') throw new Error(`The ${step} step was refused (${result.status}).`);
};

// Takes a sent application through the real assign, report and approve code. If it stops part
// of the way, running it again carries on from there.
// Returns { status: 'ok', store } or { status: 'refused', reason } or
// { status: 'no_vendor' | 'not_sent' | 'already_approved' | 'cancelled' }.
export async function approveTestVendor({ email, nodeEnv, mongodbUri, confirm }) {
  const reason = refusalReason({ nodeEnv, mongodbUri, email });
  if (reason) return { status: 'refused', reason };

  const vendor = await User.findOne({ email, role: 'vendor' });
  if (!vendor) return { status: 'no_vendor' };

  const application = await Application.findOne({ vendorId: vendor._id, live: true }).select(
    'status business.businessName'
  );
  if (application?.status === 'approved') return { status: 'already_approved' };
  const assignable = ASSIGNABLE_STATUSES.includes(application?.status);
  if (!assignable && application?.status !== 'report_received') return { status: 'not_sent' };

  if (!(await confirm({ email, businessName: application.business.businessName }))) {
    return { status: 'cancelled' };
  }

  // The unique indexes must exist before the first store is written.
  await Store.init();

  const applicationId = application._id;
  const reviewer = await testAccount({
    email: TEST_REVIEWER_EMAIL,
    role: 'staff',
    lastName: 'Reviewer (automatic)',
  });

  if (assignable) {
    const agent = await testAccount({
      email: TEST_AGENT_EMAIL,
      role: 'agent',
      lastName: 'Agent (automatic)',
    });
    // Only an active agent can be given a case, so the account is active just for that step.
    await User.updateOne({ _id: agent._id }, { $set: { status: 'active' } });
    try {
      stopUnlessOk('assign', await assignApplication({ reviewer, applicationId, agentId: agent._id }));
    } finally {
      await User.updateOne({ _id: agent._id }, { $set: { status: 'deactivated' } });
    }
    stopUnlessOk(
      'report',
      await submitReport({
        agent,
        applicationId,
        data: {
          recommendation: 'approve',
          // Nobody visited anything, and the record says so.
          checklist: {
            guarantorsContacted: false,
            documentsReviewed: false,
            businessVisited: false,
            productsInspected: false,
          },
          notes: 'Made by the vendor:approve-test command. No real checks were done.',
        },
      })
    );
  }

  stopUnlessOk(
    'approve',
    await decideApplication({ reviewer, applicationId, data: { decision: 'approve' } })
  );
  return { status: 'ok', store: await findStoreForVendor(vendor._id) };
}
