import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import { recordAudit } from '../audit/audit.service.js';
import { Store } from '../stores/store.model.js';
import { Branch } from './branch.model.js';
import { branchDetails } from './branch.presenter.js';

const nameKeyFor = (name) => name.toLowerCase();

const toFields = ({ location, ...details }) => ({
  ...details,
  nameKey: nameKeyFor(details.name),
  location: { type: 'Point', coordinates: [location.longitude, location.latitude] },
});

// The main branch first, then the open ones, then by name.
export function listBranches(storeId) {
  return Branch.find({ storeId }).sort({ main: -1, status: -1, nameKey: 1 });
}

// Every change to a store's branches runs here. Counting the change on the store makes two
// simultaneous changes take turns, so the limit, the names and the main branch stay right.
// "work" gets { store, session, audit } and returns the outcome. It can run more than once.
async function changeBranches({ vendor, ip }, work) {
  const session = await mongoose.startSession();
  let outcome;
  try {
    await session.withTransaction(async () => {
      const store = await Store.findOneAndUpdate(
        { vendorId: vendor._id, status: 'active' },
        { $inc: { branchChanges: 1 } },
        { session, timestamps: false }
      );
      if (!store) {
        outcome = { status: 'not_active' };
        return;
      }
      const audit = (action, branch, details = {}) =>
        recordAudit({
          actor: vendor,
          action,
          targetType: 'branch',
          targetId: branch._id,
          details: { storeId: String(store._id), ...details },
          ip,
          session,
        });
      outcome = await work({ store, session, audit });
    });
  } finally {
    await session.endSession();
  }
  return outcome;
}

// Another vendor's branch is simply not found.
function changeBranch({ vendor, branchId, ip }, work) {
  return changeBranches({ vendor, ip }, async (context) => {
    const { store, session } = context;
    const branch = await Branch.findOne({ _id: branchId, storeId: store._id }).session(session);
    return branch ? work({ ...context, branch }) : { status: 'not_found' };
  });
}

const nameTaken = (store, name, session, exceptId) =>
  Branch.exists({
    storeId: store._id,
    nameKey: nameKeyFor(name),
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  }).session(session);

const hasMain = (store, session) => Branch.exists({ storeId: store._id, main: true }).session(session);

// Returns { status: 'ok', branch } or { status: 'not_active' | 'name_taken' | 'limit' }.
export function addBranch({ vendor, data, ip }) {
  return changeBranches({ vendor, ip }, async ({ store, session, audit }) => {
    if (await nameTaken(store, data.name, session)) return { status: 'name_taken' };
    const count = await Branch.countDocuments({ storeId: store._id }).session(session);
    if (count >= env.maxBranchesPerStore) return { status: 'limit' };

    // The first open branch is the main one (decision 156).
    const main = !(await hasMain(store, session));
    const [branch] = await Branch.create([{ storeId: store._id, ...toFields(data), main }], {
      session,
    });
    await audit('branch.added', branch, { main });
    return { status: 'ok', branch };
  });
}

// Returns { status: 'ok', branch } or { status: 'not_active' | 'not_found' | 'name_taken' }.
export function updateBranch({ vendor, branchId, data, ip }) {
  return changeBranch({ vendor, branchId, ip }, async ({ store, session, audit, branch }) => {
    if (await nameTaken(store, data.name, session, branch._id)) return { status: 'name_taken' };

    const before = branchDetails(branch);
    branch.set(toFields(data));
    const after = branchDetails(branch);
    const changed = Object.keys(after).filter(
      (field) => JSON.stringify(after[field]) !== JSON.stringify(before[field])
    );
    if (changed.length === 0) return { status: 'ok', branch };

    await branch.save({ session });
    // Which details changed, but never what they say (decision 156).
    await audit('branch.updated', branch, { changed: changed.join(', ') });
    return { status: 'ok', branch };
  });
}

// Closing a closed branch, and the like below, is fine and changes nothing, so a request can
// safely be sent again after a lost connection.
// Returns { status: 'ok', branch } or { status: 'not_active' | 'not_found' | 'is_main' }.
export function closeBranch({ vendor, branchId, ip }) {
  return changeBranch({ vendor, branchId, ip }, async ({ store, session, audit, branch }) => {
    if (branch.status === 'closed') return { status: 'ok', branch };
    if (branch.main) {
      const others = { storeId: store._id, status: 'open', _id: { $ne: branch._id } };
      if (await Branch.exists(others).session(session)) return { status: 'is_main' };
    }
    branch.set({ status: 'closed', main: false });
    await branch.save({ session });
    await audit('branch.closed', branch);
    return { status: 'ok', branch };
  });
}

export function reopenBranch({ vendor, branchId, ip }) {
  return changeBranch({ vendor, branchId, ip }, async ({ store, session, audit, branch }) => {
    if (branch.status === 'open') return { status: 'ok', branch };
    const main = !(await hasMain(store, session));
    branch.set({ status: 'open', main });
    await branch.save({ session });
    await audit('branch.reopened', branch, { main });
    return { status: 'ok', branch };
  });
}

// Returns { status: 'ok', branch } or { status: 'not_active' | 'not_found' | 'closed' }.
export function makeMainBranch({ vendor, branchId, ip }) {
  return changeBranch({ vendor, branchId, ip }, async ({ store, session, audit, branch }) => {
    if (branch.status === 'closed') return { status: 'closed' };
    if (branch.main) return { status: 'ok', branch };
    // The old one first, because there can never be two.
    await Branch.updateOne({ storeId: store._id, main: true }, { $set: { main: false } }, { session });
    branch.main = true;
    await branch.save({ session });
    await audit('branch.made_main', branch);
    return { status: 'ok', branch };
  });
}
