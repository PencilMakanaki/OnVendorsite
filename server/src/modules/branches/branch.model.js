import mongoose from 'mongoose';
import {
  BRANCH_STATUSES,
  CHECK_STATUSES,
  DAYS,
  DAY_KINDS,
  NIGERIAN_STATES,
  TIME_PATTERN,
} from './branch.constants.js';

const text = (max) => ({ type: String, required: true, trim: true, maxlength: max });

const daySchema = new mongoose.Schema(
  {
    kind: { type: String, required: true, enum: [...DAY_KINDS] },
    // Only for "hours". A closing time at or before the opening time means the next day.
    open: { type: String, match: TIME_PATTERN },
    close: { type: String, match: TIME_PATTERN },
  },
  { _id: false }
);

const branchSchema = new mongoose.Schema(
  {
    storeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Store',
      required: true,
      immutable: true,
    },
    name: text(100),
    // The name in small letters, so "Ikeja Shop" and "ikeja shop" count as the same.
    nameKey: text(200),
    address: {
      line1: text(200),
      city: text(100),
      state: { type: String, required: true, enum: [...NIGERIAN_STATES] },
    },
    // GeoJSON, which puts the longitude first.
    location: {
      type: { type: String, required: true, enum: ['Point'] },
      coordinates: {
        type: [Number],
        required: true,
        validate: [(value) => value.length === 2, 'A location is two numbers.'],
      },
    },
    phone: text(20),
    email: { type: String, trim: true, maxlength: 254 },
    hours: Object.fromEntries(DAYS.map((day) => [day, { type: daySchema, required: true }])),
    status: { type: String, required: true, enum: [...BRANCH_STATUSES], default: 'open' },
    main: { type: Boolean, required: true, default: false },
    checkStatus: {
      type: String,
      required: true,
      enum: [...CHECK_STATUSES],
      default: 'not_checked',
    },
  },
  { timestamps: true }
);

branchSchema.index({ storeId: 1, nameKey: 1 }, { unique: true });
// At most one main branch per store, whatever the code above it does.
branchSchema.index({ storeId: 1 }, { unique: true, partialFilterExpression: { main: true } });
// For "vendors near me" later.
branchSchema.index({ location: '2dsphere' });

export const Branch = mongoose.model('Branch', branchSchema);
