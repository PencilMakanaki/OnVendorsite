import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../../app.js';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { getEmailProvider } from '../../providers/email/index.js';
import { REGISTRATION_NOTICE_SUBJECT } from '../notifications/notifications.service.js';
import { User } from '../users/user.model.js';
import { VerificationCode } from './verification-code.model.js';
import { sendEmailVerificationCode } from './verification.service.js';

const app = createApp();
const PASSWORD = 'a-long-test-password';
const ADA = 'ada@example.com';

function registerBody(overrides = {}) {
  return {
    firstName: 'Ada',
    lastName: 'Obi',
    email: ADA,
    phone: '08031234567',
    password: PASSWORD,
    passwordConfirmation: PASSWORD,
    acceptTerms: true,
    acceptPrivacy: true,
    ...overrides,
  };
}

const register = (overrides) =>
  request(app).post('/api/v1/auth/register').send(registerBody(overrides));
const verify = (payload) => request(app).post('/api/v1/auth/verify-email').send(payload);
const resend = (address) =>
  request(app).post('/api/v1/auth/resend-verification').send({ email: address });

const sentTo = (address) => getEmailProvider().sent.filter((m) => m.to === address);

function lastCodeSentTo(address) {
  const last = sentTo(address).at(-1);
  return last ? /\b(\d{6})\b/.exec(last.text)?.[1] : undefined;
}

const wrongCodeFor = (code) => (code === '000000' ? '111111' : '000000');

// Makes existing codes look older, so the 60-second cooldown has passed.
async function backdateCodes(seconds) {
  await VerificationCode.collection.updateMany(
    {},
    { $set: { createdAt: new Date(Date.now() - seconds * 1000) } }
  );
}

describe('email verification', () => {
  beforeAll(async () => {
    await connectDatabase();
    await mongoose.connection.dropDatabase();
    await User.syncIndexes();
    await VerificationCode.syncIndexes();
  });

  beforeEach(async () => {
    await User.deleteMany({});
    await VerificationCode.deleteMany({});
    getEmailProvider().clear();
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it('registration sends one email with a 6-digit code and stores only a keyed hash', async () => {
    await register();
    expect(sentTo(ADA)).toHaveLength(1);

    const code = lastCodeSentTo(ADA);
    expect(code).toMatch(/^\d{6}$/);

    const stored = await VerificationCode.findOne();
    expect(stored.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.codeHash).not.toContain(code);
    expect(stored.attempts).toBe(0);
  });

  it('activates the account with the right code, and the code cannot be reused', async () => {
    await register();
    const code = lastCodeSentTo(ADA);

    const res = await verify({ email: ADA, code });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const user = await User.findOne({ email: ADA });
    expect(user.status).toBe('active');
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);

    const stored = await VerificationCode.findOne();
    expect(stored.usedAt).toBeInstanceOf(Date);

    const again = await verify({ email: ADA, code });
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('INVALID_OR_EXPIRED_CODE');
  });

  it('rejects a wrong code, counts the attempt and leaves the account pending', async () => {
    await register();
    const code = lastCodeSentTo(ADA);

    const res = await verify({ email: ADA, code: wrongCodeFor(code) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_OR_EXPIRED_CODE');

    expect((await VerificationCode.findOne()).attempts).toBe(1);
    expect((await User.findOne({ email: ADA })).status).toBe('pending_verification');
  });

  it('rejects an expired code', async () => {
    await register();
    const code = lastCodeSentTo(ADA);
    await VerificationCode.updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    const res = await verify({ email: ADA, code });
    expect(res.status).toBe(400);
    expect((await User.findOne({ email: ADA })).status).toBe('pending_verification');
  });

  it('locks the code after 5 wrong attempts, even for the right code', async () => {
    await register();
    const code = lastCodeSentTo(ADA);

    for (let i = 0; i < 5; i += 1) {
      const res = await verify({ email: ADA, code: wrongCodeFor(code) });
      expect(res.status).toBe(400);
    }

    const right = await verify({ email: ADA, code });
    expect(right.status).toBe(400);
    expect((await User.findOne({ email: ADA })).status).toBe('pending_verification');
  });

  it('cannot be beaten by many guesses at the same moment', async () => {
    await register();
    const code = lastCodeSentTo(ADA);
    const wrong = wrongCodeFor(code);

    await Promise.all(
      Array.from({ length: 10 }, () => verify({ email: ADA, code: wrong }))
    );

    expect((await VerificationCode.findOne()).attempts).toBe(5);
    const right = await verify({ email: ADA, code });
    expect(right.status).toBe(400);
  });

  it('respects the resend cooldown, and a new code replaces the old one', async () => {
    await register();
    const first = lastCodeSentTo(ADA);

    const tooSoon = await resend(ADA);
    expect(tooSoon.status).toBe(202);
    expect(sentTo(ADA)).toHaveLength(1);

    await backdateCodes(120);
    const later = await resend(ADA);
    expect(later.status).toBe(202);
    expect(sentTo(ADA)).toHaveLength(2);

    const second = lastCodeSentTo(ADA);
    if (first !== second) {
      const oldCode = await verify({ email: ADA, code: first });
      expect(oldCode.status).toBe(400);
    }

    const newCode = await verify({ email: ADA, code: second });
    expect(newCode.status).toBe(200);
  });

  it('allows at most 5 codes per hour', async () => {
    await register();
    for (let i = 0; i < 4; i += 1) {
      await backdateCodes(120);
      await resend(ADA);
    }
    expect(sentTo(ADA)).toHaveLength(5);

    await backdateCodes(120);
    const res = await resend(ADA);
    expect(res.status).toBe(202);
    expect(sentTo(ADA)).toHaveLength(5);
  });

  it('gives identical responses for known and unknown emails', async () => {
    await register();
    const code = lastCodeSentTo(ADA);
    const stranger = 'nobody@example.com';

    const knownVerify = await verify({ email: ADA, code: wrongCodeFor(code) });
    const unknownVerify = await verify({ email: stranger, code: '123456' });
    expect(unknownVerify.status).toBe(knownVerify.status);
    expect(unknownVerify.body).toEqual(knownVerify.body);

    await backdateCodes(120);
    const knownResend = await resend(ADA);
    const unknownResend = await resend(stranger);
    expect(unknownResend.status).toBe(knownResend.status);
    expect(unknownResend.body).toEqual(knownResend.body);
    expect(sentTo(stranger)).toHaveLength(0);
  });

  it('warns the real owner of a duplicate email, at most once an hour, with no code', async () => {
    await register();
    expect(sentTo(ADA)).toHaveLength(1);

    const duplicate = await register({ phone: '08099999999' });
    expect(duplicate.status).toBe(202);
    expect(sentTo(ADA)).toHaveLength(2);
    expect(sentTo(ADA)[1].subject).toBe(REGISTRATION_NOTICE_SUBJECT);
    expect(sentTo(ADA)[1].text).not.toMatch(/\b\d{6}\b/);

    await register({ phone: '08088888888' });
    expect(sentTo(ADA)).toHaveLength(2);
    expect(await User.countDocuments()).toBe(1);
  });

  it('sends nothing to anyone when only the phone number is a duplicate', async () => {
    await register();
    getEmailProvider().clear();

    const res = await register({ email: 'other@example.com' });
    expect(res.status).toBe(202);
    expect(getEmailProvider().sent).toHaveLength(0);
    expect(await User.countDocuments()).toBe(1);
  });

  it('does not activate a suspended account', async () => {
    await register();
    const code = lastCodeSentTo(ADA);
    await User.updateOne({ email: ADA }, { $set: { status: 'suspended' } });

    const res = await verify({ email: ADA, code });
    expect(res.status).toBe(400);

    const user = await User.findOne({ email: ADA });
    expect(user.status).toBe('suspended');
    expect(user.emailVerifiedAt).toBeUndefined();
  });

  it('never activates a non-customer account, even with a valid code', async () => {
    const vendor = await User.create({
      email: 'vendor@example.com',
      firstName: 'Vee',
      lastName: 'Ndu',
      passwordHash: 'not-a-real-hash',
      role: 'vendor',
      status: 'pending_verification',
    });
    await sendEmailVerificationCode(vendor);
    const code = lastCodeSentTo('vendor@example.com');
    expect(code).toMatch(/^\d{6}$/);

    const res = await verify({ email: 'vendor@example.com', code });
    expect(res.status).toBe(400);
    expect((await User.findOne({ email: 'vendor@example.com' })).status).toBe(
      'pending_verification'
    );
  });

  it('does not accept one customer’s code for another customer', async () => {
    await register();
    await register({ email: 'bola@example.com', phone: '08077777777', firstName: 'Bola' });

    const adaCode = lastCodeSentTo(ADA);
    const bolaCode = lastCodeSentTo('bola@example.com');

    if (adaCode !== bolaCode) {
      const res = await verify({ email: 'bola@example.com', code: adaCode });
      expect(res.status).toBe(400);
    }
    expect((await User.findOne({ email: 'bola@example.com' })).status).toBe(
      'pending_verification'
    );
  });

  it('rejects badly shaped verification requests', async () => {
    const bad = [
      {},
      { email: ADA, code: '12345' },
      { email: ADA, code: 'abcdef' },
      { email: ADA, code: { $ne: null } },
      { email: { $gt: '' }, code: '123456' },
      { email: ADA, code: '123456', extra: true },
    ];
    for (const payload of bad) {
      const res = await verify(payload);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('rejects badly shaped resend requests', async () => {
    const bad = [{}, { email: 123 }, { email: 'not-an-email' }, { email: ADA, extra: true }];
    for (const payload of bad) {
      const res = await request(app).post('/api/v1/auth/resend-verification').send(payload);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
  });
});