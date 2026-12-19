import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { decryptField, fieldContext } from '../../utils/field-crypto.js';
import { User } from '../users/user.model.js';
import { Session } from '../auth/session.model.js';
import { AuditLog } from '../audit/audit.model.js';
import { Category } from '../catalog/category.model.js';
import { seedDefaultCategories } from '../catalog/category.seed.js';
import { Application } from './application.model.js';
import { makeUser, sessionFor, call } from './application-test-helpers.js';

let vendor;
let tokens;

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await User.syncIndexes();
  await Session.syncIndexes();
  await Application.syncIndexes();
  await AuditLog.syncIndexes();
  await Category.syncIndexes();
});

beforeEach(async () => {
  await User.deleteMany({});
  await Session.deleteMany({});
  await Application.deleteMany({});
  await AuditLog.collection.deleteMany({});
  await Category.deleteMany({});
  await seedDefaultCategories();
  vendor = await makeUser('vendor');
  tokens = await sessionFor(vendor);
  await call(tokens, 'post', '/vendor/application', {});
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

const save = (section, body, options) => call(tokens, 'post', `/vendor/application/${section}`, body, options);
const raw = () => Application.collection.findOne({ vendorId: vendor._id });

const PERSONAL = {
  residentialAddress: { line1: '12 Home Street', city: 'Ikorodu', state: 'Lagos' },
  idType: 'national_id',
  idNumber: 'A01234567',
  idExpiry: '2031-05-20',
};
const BANK = { bankName: 'First Example Bank', accountName: 'Vee Ndu Stores', accountNumber: '0123456789' };
const GUARANTORS = {
  first: { name: 'Ada Obi', phone: '08031234567', address: '99 Secret Road, Ikeja' },
  second: { name: 'Bola Ade', phone: '+2348099998888' },
};

describe('the personal section', () => {
  it('saves the details, shows the ID number masked and keeps it encrypted', async () => {
    const res = await save('personal', PERSONAL);
    expect(res.status).toBe(200);
    expect(res.body.data.application.personal).toMatchObject({
      residentialAddress: { line1: '12 Home Street', city: 'Ikorodu', state: 'Lagos' },
      idType: 'national_id',
      idNumber: { provided: true, masked: '****4567' },
      idExpiry: '2031-05-20',
    });

    const stored = await Application.collection.findOne({ vendorId: vendor._id });
    expect(stored.personal.idNumberEnc.startsWith('f1:')).toBe(true);
    expect(JSON.stringify(stored)).not.toContain('A01234567');
  });

  it('clears omitted plain fields, and keeps the ID number unless it is typed again', async () => {
    await save('personal', PERSONAL);

    const partial = await save('personal', { idType: 'voters_card' });
    expect(partial.body.data.application.personal).toMatchObject({
      idType: 'voters_card',
      idExpiry: null,
      residentialAddress: null,
      idNumber: { provided: true, masked: '****4567' },
    });

    const typedAgain = await save('personal', { idType: 'voters_card', idNumber: 'ZZ99887766' });
    expect(typedAgain.body.data.application.personal.idNumber.masked).toBe('****7766');
  });

  it('refuses bad values and unknown fields, and saves nothing', async () => {
    const bad = [
      { idType: 'passport' },
      { idExpiry: '2031-02-31' },
      { idExpiry: '31/12/2031' },
      { idExpiry: '1999-01-01' },
      { idNumber: 'x' },
      { idNumber: 'bad;drop' },
      { idNumber: 12345678 },
      { role: 'admin' },
      { residentialAddress: { line1: 'x', zip: '1' } },
      [],
    ];
    for (const body of bad) {
      const res = await save('personal', body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }

    const stored = await raw();
    expect(stored.personal).toBeUndefined();
  });

  it('treats blank values as not sent, without complaining', async () => {
    await save('personal', PERSONAL);
    const res = await save('personal', { idType: '', idExpiry: null, residentialAddress: { line1: '   ' } });
    expect(res.status).toBe(200);
    expect(res.body.data.application.personal).toMatchObject({
      idType: null,
      idExpiry: null,
      residentialAddress: null,
      idNumber: { provided: true, masked: '****4567' },
    });
  });
});

describe('the business and bank sections', () => {
  it('saves the business details and shows the category name', async () => {
    const res = await save('business', {
      businessName: 'Vee Stores',
      cacNumber: 'RC 1234567',
      registrationType: 'limited_company',
      businessAddress: { line1: '5 Market Road', city: 'Ikeja', state: 'Lagos' },
      gps: { latitude: 6.6018, longitude: 3.3515 },
      categorySlug: 'electronics',
      tin: '1234567-0001',
    });
    expect(res.status).toBe(200);
    expect(res.body.data.application.business).toMatchObject({
      businessName: 'Vee Stores',
      cacNumber: 'RC 1234567',
      registrationType: 'limited_company',
      gps: { latitude: 6.6018, longitude: 3.3515 },
      categorySlug: 'electronics',
      categoryName: 'Electronics',
      tin: '1234567-0001',
    });
  });

  it('refuses an unknown or inactive category, a bad GPS point and other bad values', async () => {
    const unknown = await save('business', { categorySlug: 'nope' });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.fields.categorySlug).toBeDefined();

    await Category.updateOne({ slug: 'electronics' }, { $set: { active: false } });
    expect((await save('business', { categorySlug: 'electronics' })).status).toBe(400);

    const bad = [
      { gps: { latitude: 91, longitude: 3 } },
      { gps: { latitude: 6, longitude: -181 } },
      { gps: { latitude: 6 } },
      { registrationType: 'club' },
      { cacNumber: 'x' },
      { tin: 'ab' },
      { businessName: 'y'.repeat(151) },
      { extra: true },
    ];
    for (const body of bad) {
      expect((await save('business', body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await raw()).business).toBeUndefined();
  });

  it('saves the bank details with the account number masked and encrypted', async () => {
    const res = await save('bank', BANK);
    expect(res.status).toBe(200);
    expect(res.body.data.application.bank).toMatchObject({
      bankName: 'First Example Bank',
      accountName: 'Vee Ndu Stores',
      accountNumber: { provided: true, masked: '****6789' },
    });

    const stored = await raw();
    expect(stored.bank.accountNumberEnc.startsWith('f1:')).toBe(true);
    expect(JSON.stringify(stored)).not.toContain('0123456789');
  });

  it('wants exactly 10 digits for a bank account number', async () => {
    for (const accountNumber of ['12345', '12345678901', 'abcdefghij', '0123 45678', 123456789]) {
      const res = await save('bank', { accountNumber });
      expect(res.status, String(accountNumber)).toBe(400);
    }
    expect((await raw()).bank).toBeUndefined();
  });
});

describe('the guarantors section', () => {
  it('saves both guarantors, normalises the phone number and encrypts the protected values', async () => {
    const res = await save('guarantors', GUARANTORS);
    expect(res.status).toBe(200);

    const { first, second } = res.body.data.application.guarantors;
    expect(first).toMatchObject({
      name: 'Ada Obi',
      phone: { provided: true, masked: '****4567' },
      address: { provided: true },
    });
    expect(second.address).toEqual({ provided: false });
    expect(second.phone.provided).toBe(true);

    const stored = await Application.collection.findOne({ vendorId: vendor._id });
    expect(stored.guarantors.first.phoneEnc.startsWith('f1:')).toBe(true);
    expect(JSON.stringify(stored)).not.toContain('99 Secret Road');
    expect(JSON.stringify(stored)).not.toContain('8031234567');
    expect(
      decryptField(stored.guarantors.first.phoneEnc, fieldContext('application', stored._id, 'guarantorFirstPhone'))
    ).toBe('+2348031234567');
  });

  it('refuses a bad phone number and unknown fields', async () => {
    const phone = await save('guarantors', { first: { phone: '12345' } });
    expect(phone.status).toBe(400);
    expect(phone.body.error.fields['first.phone']).toBeDefined();

    expect((await save('guarantors', { third: { name: 'x' } })).status).toBe(400);
    expect((await save('guarantors', { first: { name: 'x', role: 'admin' } })).status).toBe(400);
  });
});

describe('saving in general', () => {
  it('keeps every section when others are saved, and the last save of one section wins', async () => {
    await save('personal', PERSONAL);
    await save('business', { businessName: 'Vee Stores' });
    await save('bank', BANK);
    await save('bank', { accountName: 'Second Name' });

    const view = (await call(tokens, 'get', '/vendor/application')).body.data.application;
    expect(view.personal.idType).toBe('national_id');
    expect(view.business.businessName).toBe('Vee Stores');
    expect(view.bank.accountName).toBe('Second Name');
    expect(view.bank.bankName).toBeNull();
    expect(view.bank.accountNumber.masked).toBe('****6789');
  });

  it('allows saving only while draft or changes requested', async () => {
    for (const status of ['awaiting_assignment', 'assigned', 'report_received', 'approved']) {
      await Application.updateOne({ vendorId: vendor._id }, { $set: { status } });
      const res = await save('bank', { bankName: 'Changed' });
      expect(res.status, status).toBe(409);
      expect(res.body.error.code).toBe('NOT_EDITABLE');
    }
    expect((await raw()).bank).toBeUndefined();

    await Application.updateOne({ vendorId: vendor._id }, { $set: { status: 'changes_requested' } });
    expect((await save('bank', { bankName: 'Changed' })).status).toBe(200);
  });

  it('says so when there is no application to save into, and needs the security token', async () => {
    const lonely = await sessionFor(await makeUser('vendor'));
    const res = await call(lonely, 'post', '/vendor/application/bank', { bankName: 'x' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NO_APPLICATION');

    const noToken = await save('bank', { bankName: 'x' }, { csrf: null });
    expect(noToken.status).toBe(403);
    expect(noToken.body.error.code).toBe('CSRF_TOKEN_INVALID');
  });

  it('never sends a protected value back, and records nothing in the audit log for saves', async () => {
    const responses = [
      await save('personal', PERSONAL),
      await save('business', { businessName: 'Vee Stores' }),
      await save('bank', BANK),
      await save('guarantors', GUARANTORS),
      await call(tokens, 'get', '/vendor/application'),
    ];
    for (const res of responses) {
      expect(res.status).toBe(200);
      const text = JSON.stringify(res.body);
      for (const secret of ['0123456789', 'A01234567', '+2348031234567', '8031234567', '99 Secret Road']) {
        expect(text, secret).not.toContain(secret);
      }
      expect(text).not.toMatch(/Enc"/);
    }
    expect(await AuditLog.countDocuments()).toBe(1);
  });

  it('shows a value moved to another field as hidden, never as the other value', async () => {
    await save('personal', PERSONAL);
    await save('bank', BANK);
    const stored = await Application.collection.findOne({ vendorId: vendor._id });
    await Application.collection.updateOne(
      { _id: stored._id },
      { $set: { 'bank.accountNumberEnc': stored.personal.idNumberEnc } }
    );

    const view = (await call(tokens, 'get', '/vendor/application')).body.data.application;
    expect(view.bank.accountNumber).toEqual({ provided: true, masked: '****' });
    expect(view.personal.idNumber.masked).toBe('****4567');
  });
});