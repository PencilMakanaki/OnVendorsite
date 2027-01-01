import mongoose from 'mongoose';
import {
  BANNER_POSITIONS,
  MAX_ABOUT_LENGTH,
  MAX_SHORT_DESCRIPTION_LENGTH,
  MAX_SLUG_LENGTH,
  SLUG_PATTERN,
  STORE_STATUSES,
} from './store.constants.js';

// Only what the public may one day see is copied from the application. The ID, bank and
// guarantor details stay there (decision 154).
const storeSchema = new mongoose.Schema(
  {
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true, // one store per vendor
      immutable: true,
    },
    applicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Application',
      required: true,
      immutable: true,
    },
    // The business name that was approved. No vendor route may change it.
    name: { type: String, required: true, trim: true, maxlength: 150 },
    slug: {
      type: String,
      required: true,
      unique: true,
      maxlength: MAX_SLUG_LENGTH,
      match: [SLUG_PATTERN, 'A slug is lowercase words joined by hyphens.'],
    },
    categorySlug: { type: String, required: true, trim: true, maxlength: 80 },
    // Written by the vendor, as plain text (decision 155).
    shortDescription: { type: String, maxlength: MAX_SHORT_DESCRIPTION_LENGTH },
    about: { type: String, maxlength: MAX_ABOUT_LENGTH },
    // Pictures from the store's own library (decision 157).
    logoId: { type: mongoose.Schema.Types.ObjectId, ref: 'MediaAsset' },
    bannerId: { type: mongoose.Schema.Types.ObjectId, ref: 'MediaAsset' },
    bannerPosition: { type: String, enum: [...BANNER_POSITIONS] },
    // Counts changes, so that they take turns (see store-change.js).
    changes: { type: Number },
    status: { type: String, required: true, enum: [...STORE_STATUSES], default: 'active' },
  },
  { timestamps: true }
);

export const Store = mongoose.model('Store', storeSchema);
