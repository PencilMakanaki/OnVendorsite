import mongoose from 'mongoose';
import {
  IMAGE_FORMATS,
  MAX_DESCRIPTION_LENGTH,
  MEDIA_SOURCES,
} from './media.constants.js';

// There is no file name field on purpose: names often hold personal data.
const mediaSchema = new mongoose.Schema(
  {
    storeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Store',
      required: true,
      immutable: true,
    },
    // Read out to people who cannot see the picture.
    description: { type: String, required: true, trim: true, maxlength: MAX_DESCRIPTION_LENGTH },
    source: { type: String, required: true, enum: [...MEDIA_SOURCES], immutable: true },
    // What was uploaded. What we keep is always WebP.
    originalFormat: { type: String, required: true, enum: [...IMAGE_FORMATS] },
    // Of the largest copy.
    width: { type: Number, required: true, min: 1 },
    height: { type: Number, required: true, min: 1 },
    bytes: { type: Number, required: true, min: 1 },
    imageKey: {
      type: String,
      required: true,
      unique: true,
      immutable: true,
      match: /^[a-f0-9]{32}$/,
    },
  },
  { timestamps: true }
);

mediaSchema.index({ storeId: 1, createdAt: -1 });

export const MediaAsset = mongoose.model('MediaAsset', mediaSchema);
