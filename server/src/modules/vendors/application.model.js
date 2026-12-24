import mongoose from 'mongoose';
import {
  APPLICATION_STATUSES,
  ID_TYPES,
  REGISTRATION_TYPES,
  isLiveStatus,
} from './application.constants.js';
import { MAX_NOTES_LENGTH, RECOMMENDATIONS } from '../agent/agent.constants.js';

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

// Added to with $push and never overwritten (decision 121).
const historySchema = new mongoose.Schema(
  {
    from: { type: String, enum: [...APPLICATION_STATUSES] },
    to: { type: String, required: true, enum: [...APPLICATION_STATUSES] },
    at: { type: Date, required: true },
    byId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byRole: { type: String },
  },
  { _id: false }
);

const checklistSchema = new mongoose.Schema(
  {
    guarantorsContacted: { type: Boolean, required: true },
    documentsReviewed: { type: Boolean, required: true },
    businessVisited: { type: Boolean, required: true },
    productsInspected: { type: Boolean, required: true },
  },
  { _id: false }
);

// An agent's report. Added to with $push and never overwritten (decision 129).
const reportSchema = new mongoose.Schema(
  {
    agentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recommendation: { type: String, required: true, enum: [...RECOMMENDATIONS] },
    checklist: { type: checklistSchema, required: true },
    notes: text(MAX_NOTES_LENGTH),
    at: { type: Date, required: true },
  },
  { _id: false }
);

// The latest decision and the message for the applicant (decision 134). A later decision
// replaces it, and the earlier ones stay in the history and the audit log.
const decisionSchema = new mongoose.Schema(
  {
    outcome: {
      type: String,
      required: true,
      enum: ['approved', 'changes_requested', 'rejected'],
    },
    message: text(1000),
    at: { type: Date, required: true },
    byId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { _id: false }
);

const applicationSchema = new mongoose.Schema(
  {
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, required: true, enum: [...APPLICATION_STATUSES], default: 'draft' },
    live: { type: Boolean, default: true },
    previousApplicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application' },
    submittedAt: Date,
    withdrawnAt: Date,
    history: { type: [historySchema], default: [] },
    reports: { type: [reportSchema], default: [] },
    lastDecision: decisionSchema,

    // Who reviews it (decisions 124 and 125).
    assignedAgentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    assignedAt: Date,
    assignedById: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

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
// For the reviewer list and for an agent's own queue.
applicationSchema.index({ status: 1, submittedAt: 1 });
applicationSchema.index({ assignedAgentId: 1, status: 1 });

export const Application = mongoose.model('Application', applicationSchema);