import mongoose from 'mongoose';
import {
  APPLICATION_STATUSES,
  ID_TYPES,
  REGISTRATION_TYPES,
  isLiveStatus,
} from './application.constants.js';

const text = (max) => ({ type: String, trim: true, maxlength: max });

const addressSchema = new mongoose.Schema(
  { line1: text(200), city: text(100), state: text(100) },
  { _id: false }
);

// The protected values are stored encrypted and hidden from queries unless asked for.
const guarantorSchema = new mongoose.Schema(
  {
    name: text(150),
    phoneEnc: { type: String, select: false },
    addressEnc: { type: String, select: false },
  },
  { _id: false }
);

const applicationSchema = new mongoose.Schema(
  {
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, required: true, enum: [...APPLICATION_STATUSES], default: 'draft' },
    live: { type: Boolean, default: true },
    previousApplicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application' },

    personal: {
      residentialAddress: addressSchema,
      idType: { type: String, enum: [...ID_TYPES] },
      idNumberEnc: { type: String, select: false },
      idExpiry: Date,
    },
    business: {
      businessName: text(150),
      cacNumber: text(30),
      registrationType: { type: String, enum: [...REGISTRATION_TYPES] },
      businessAddress: addressSchema,
      gps: {
        latitude: { type: Number, min: -90, max: 90 },
        longitude: { type: Number, min: -180, max: 180 },
      },
      categorySlug: text(80),
      tin: text(30),
    },
    bank: {
      bankName: text(100),
      accountName: text(150),
      accountNumberEnc: { type: String, select: false },
    },
    guarantors: { first: guarantorSchema, second: guarantorSchema },
  },
  { timestamps: true }
);

// "live" always follows the status when a document is saved.
applicationSchema.pre('validate', function () {
  this.live = isLiveStatus(this.status);
});

// A vendor can have only one live application at a time (decision 103).
applicationSchema.index({ vendorId: 1 }, { unique: true, partialFilterExpression: { live: true } });
applicationSchema.index({ vendorId: 1, createdAt: -1 });

export const Application = mongoose.model('Application', applicationSchema);