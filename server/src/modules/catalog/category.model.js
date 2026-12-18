import mongoose from 'mongoose';

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const categorySchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: 80,
      match: [SLUG_PATTERN, 'A slug is lowercase words joined by hyphens.'],
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    // A category can sit inside another one (subcategories, Part 9 of the blueprint).
    parentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// A name can appear under different parents, but only once under the same one.
categorySchema.index({ parentId: 1, name: 1 }, { unique: true });
categorySchema.index({ active: 1, sortOrder: 1 });

export const Category = mongoose.model('Category', categorySchema);