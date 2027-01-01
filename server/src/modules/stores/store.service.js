import mongoose from 'mongoose';
import { recordAudit } from '../audit/audit.service.js';
import { Store } from './store.model.js';
import { firstFreeSlug, slugFromName } from './slug.js';

export const findStoreForVendor = (vendorId) => Store.findOne({ vendorId });

async function freeSlug(name, session) {
  const base = slugFromName(name);
  // "base" holds only a-z, 0-9 and hyphens, so it is safe inside a pattern.
  const similar = await Store.find({ slug: new RegExp(`^${base}(-[0-9]+)?$`) })
    .select('slug')
    .session(session);
  return firstFreeSlug(base, similar.map((store) => store.slug));
}

// Runs inside the approval's transaction: if the store or its audit record cannot be written,
// the approval is undone too. If two stores want the same slug at once, the database makes
// one transaction run again, and it then sees the slug is taken.
export async function createStoreForApplication({ application, actor, ip, session }) {
  if (!session) throw new Error('A store is created only inside the approval transaction.');

  const name = application.business?.businessName;
  const [store] = await Store.create(
    [
      {
        vendorId: application.vendorId,
        applicationId: application._id,
        name,
        slug: await freeSlug(name, session),
        categorySlug: application.business?.categorySlug,
      },
    ],
    { session }
  );

  await recordAudit({
    actor,
    action: 'store.created',
    targetType: 'store',
    targetId: store._id,
    details: { applicationId: String(application._id) },
    ip,
    session,
  });
  return store;
}

const PROFILE_FIELDS = ['shortDescription', 'about'];

// Returns { status: 'ok' | 'not_active' }. Saving the same text again changes nothing and
// leaves no audit record.
export async function saveStoreProfile({ vendor, data, ip }) {
  const session = await mongoose.startSession();
  let outcome;
  try {
    await session.withTransaction(async () => {
      // This function can run again after a conflict, so it starts from a clean slate.
      outcome = { status: 'ok' };

      const store = await Store.findOne({ vendorId: vendor._id, status: 'active' }).session(session);
      if (!store) {
        outcome = { status: 'not_active' };
        return;
      }
      const changed = PROFILE_FIELDS.filter((field) => (store[field] ?? '') !== data[field]);
      if (changed.length === 0) return;

      for (const field of changed) store[field] = data[field];
      await store.save({ session });

      // Which texts changed, but never the texts themselves (decision 155).
      await recordAudit({
        actor: vendor,
        action: 'store.profile_updated',
        targetType: 'store',
        targetId: store._id,
        details: { changed: changed.join(', ') },
        ip,
        session,
      });
    });
  } finally {
    await session.endSession();
  }
  return outcome;
}
