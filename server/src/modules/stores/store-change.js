import mongoose from 'mongoose';
import { recordAudit } from '../audit/audit.service.js';
import { Store } from './store.model.js';

// Every change that depends on other things in the same store runs here: branches, pictures,
// the logo and the banner. Counting the change on the store makes two simultaneous changes take
// turns, so limits and links between them stay right. "work" gets { store, session, audit } and
// returns the outcome. It can run more than once. Returns { status: 'not_active' } when the
// vendor has no active store.
export async function changeStore({ vendor, ip }, work) {
  const session = await mongoose.startSession();
  let outcome;
  try {
    await session.withTransaction(async () => {
      const store = await Store.findOneAndUpdate(
        { vendorId: vendor._id, status: 'active' },
        { $inc: { changes: 1 } },
        { session, timestamps: false, returnDocument: 'after' }
      );
      if (!store) {
        outcome = { status: 'not_active' };
        return;
      }
      const audit = (action, targetType, targetId, details) =>
        recordAudit({ actor: vendor, action, targetType, targetId, details, ip, session });
      outcome = await work({ store, session, audit });
    });
  } finally {
    await session.endSession();
  }
  return outcome;
}
