import mongoose from 'mongoose';
import { CONTENT_TYPES, KIND_NAMES, MAX_FILE_BYTES, kindOfSlot, slotsFor } from './document.constants.js';

// There is no file name field on purpose: names often hold personal data, and a stored name is
// a path-injection risk (decision 112).
const documentSchema = new mongoose.Schema(
  {
    applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, required: true, enum: [...KIND_NAMES] },
    slot: {
      type: String,
      required: true,
      validate: {
        validator(value) {
          return kindOfSlot(value) === this.kind && slotsFor(this.kind).includes(value);
        },
        message: 'That slot does not belong to this kind of document.',
      },
    },
    format: { type: String, required: true, enum: ['jpeg', 'png', 'pdf'] },
    contentType: { type: String, required: true, enum: Object.values(CONTENT_TYPES) },
    size: { type: Number, required: true, min: 1, max: MAX_FILE_BYTES },
    contentHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    storageKey: { type: String, required: true, unique: true, match: /^[a-f0-9]{32}$/ },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// One file per slot in an application (decision 113).
documentSchema.index({ applicationId: 1, slot: 1 }, { unique: true });
documentSchema.index({ applicationId: 1, contentHash: 1 });

export const VendorDocument = mongoose.model('VendorDocument', documentSchema);