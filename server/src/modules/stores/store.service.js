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
