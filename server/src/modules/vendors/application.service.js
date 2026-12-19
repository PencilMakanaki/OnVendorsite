import mongoose from 'mongoose';
import { Application } from './application.model.js';
import { Category } from '../catalog/category.model.js';
import { recordAudit } from '../audit/audit.service.js';
import { encryptField, fieldContext } from '../../utils/field-crypto.js';
import { EDITABLE_STATUSES, FIELD } from './application.constants.js';
import { SENSITIVE_SELECT } from './application.presenter.js';

// The live application, or else the most recent one. Always found through the signed-in
// vendor's own id, never through an id in the request (decision 103).
export async function findCurrentApplication(vendorId) {
  const live = await Application.findOne({ vendorId, live: true }).select(SENSITIVE_SELECT);
  if (live) return live;
  return Application.findOne({ vendorId }).sort({ createdAt: -1 }).select(SENSITIVE_SELECT);
}

// Returns { status: 'ok', application } or 'approved' or 'exists'.
export async function createApplication({ vendor, ip }) {
  if (await Application.exists({ vendorId: vendor._id, status: 'approved' })) {
    return { status: 'approved' };
  }
  if (await Application.exists({ vendorId: vendor._id, live: true })) return { status: 'exists' };

  const earlier = await Application.findOne({ vendorId: vendor._id, live: false })
    .sort({ createdAt: -1 })
    .select('_id');

  // The draft and its audit record are written together, or neither is (decision 107).
  const session = await mongoose.startSession();
  try {
    let created;
    await session.withTransaction(async () => {
      const [application] = await Application.create(
        [{ vendorId: vendor._id, status: 'draft', previousApplicationId: earlier?._id }],
        { session }
      );
      await recordAudit({
        actor: vendor,
        action: 'application.created',
        targetType: 'application',
        targetId: application._id,
        details: { previous: Boolean(earlier) },
        ip,
        session,
      });
      created = application;
    });
    return { status: 'ok', application: created };
  } catch (error) {
    // The database refused a second live application for this vendor.
    if (error?.code === 11000) return { status: 'exists' };
    throw error;
  } finally {
    await session.endSession();
  }
}

const newParts = () => ({ set: {}, unset: {} });
const hasKeys = (value) => Boolean(value) && Object.keys(value).length > 0;

// An omitted value clears the field (decision 104).
function put(parts, path, value) {
  if (value === undefined) parts.unset[path] = '';
  else parts.set[path] = value;
}

// A protected value changes only when it is typed again (decision 104).
function putProtected(parts, path, value, applicationId, fieldName) {
  if (value === undefined) return;
  parts.set[path] = encryptField(value, fieldContext('application', applicationId, fieldName));
}

function buildPersonal(id, data) {
  const parts = newParts();
  put(parts, 'personal.residentialAddress', hasKeys(data.residentialAddress) ? data.residentialAddress : undefined);
  put(parts, 'personal.idType', data.idType);
  put(parts, 'personal.idExpiry', data.idExpiry ? new Date(`${data.idExpiry}T00:00:00.000Z`) : undefined);
  putProtected(parts, 'personal.idNumberEnc', data.idNumber, id, FIELD.idNumber);
  return parts;
}

async function buildBusiness(id, data) {
  if (data.categorySlug !== undefined) {
    const category = await Category.findOne({ slug: data.categorySlug, active: true }).select('_id');
    if (!category) return { invalid: { categorySlug: 'Choose a category from the list.' } };
  }

  const parts = newParts();
  put(parts, 'business.businessName', data.businessName);
  put(parts, 'business.cacNumber', data.cacNumber);
  put(parts, 'business.registrationType', data.registrationType);
  put(parts, 'business.businessAddress', hasKeys(data.businessAddress) ? data.businessAddress : undefined);
  put(parts, 'business.gps', data.gps);
  put(parts, 'business.categorySlug', data.categorySlug);
  put(parts, 'business.tin', data.tin);
  return parts;
}

function buildBank(id, data) {
  const parts = newParts();
  put(parts, 'bank.bankName', data.bankName);
  put(parts, 'bank.accountName', data.accountName);
  putProtected(parts, 'bank.accountNumberEnc', data.accountNumber, id, FIELD.bankAccountNumber);
  return parts;
}

const SLOTS = {
  first: { phone: FIELD.guarantorFirstPhone, address: FIELD.guarantorFirstAddress },
  second: { phone: FIELD.guarantorSecondPhone, address: FIELD.guarantorSecondAddress },
};

function buildGuarantors(id, data) {
  const parts = newParts();
  for (const [slot, names] of Object.entries(SLOTS)) {
    const guarantor = data[slot] ?? {};
    put(parts, `guarantors.${slot}.name`, guarantor.name);
    putProtected(parts, `guarantors.${slot}.phoneEnc`, guarantor.phone, id, names.phone);
    putProtected(parts, `guarantors.${slot}.addressEnc`, guarantor.address, id, names.address);
  }
  return parts;
}

const BUILDERS = {
  personal: buildPersonal,
  business: buildBusiness,
  bank: buildBank,
  guarantors: buildGuarantors,
};

// Returns { status: 'ok' | 'no_application' | 'not_editable' | 'invalid', fields? }.
export async function saveSection(vendorId, section, data) {
  const application = await Application.findOne({ vendorId, live: true }).select('status');
  if (!application) return { status: 'no_application' };
  if (!EDITABLE_STATUSES.includes(application.status)) return { status: 'not_editable' };

  const built = await BUILDERS[section](application._id, data);
  if (built.invalid) return { status: 'invalid', fields: built.invalid };

  const update = { $set: { ...built.set, updatedAt: new Date() } };
  if (Object.keys(built.unset).length > 0) update.$unset = built.unset;

  // One atomic update that touches only this section, and only while it is still editable.
  const result = await Application.updateOne(
    { _id: application._id, vendorId, live: true, status: { $in: EDITABLE_STATUSES } },
    update
  );
  return result.matchedCount === 1 ? { status: 'ok' } : { status: 'not_editable' };
}