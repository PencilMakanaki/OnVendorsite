import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { Application } from './application.model.js';
import { APPLICATION_STATUSES, isLiveStatus } from './application.constants.js';
import { SENSITIVE_SELECT } from './application.presenter.js';

const newId = () => new mongoose.Types.ObjectId();

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await Application.syncIndexes();
});

beforeEach(async () => {
  await Application.deleteMany({});
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

describe('the application model', () => {
  it('treats every status except rejected and withdrawn as live', async () => {
    for (const status of APPLICATION_STATUSES) {
      const application = new Application({ vendorId: newId(), status });
      await application.validate();
      expect(application.live, status).toBe(isLiveStatus(status));
    }
    expect(isLiveStatus('rejected')).toBe(false);
    expect(isLiveStatus('withdrawn')).toBe(false);
    expect(isLiveStatus('approved')).toBe(true);
    expect(isLiveStatus('changes_requested')).toBe(true);
  });

  it('refuses an unknown status, an unknown list value and a missing vendor', async () => {
    await expect(new Application({ vendorId: newId(), status: 'weird' }).validate()).rejects.toThrow();
    await expect(
      new Application({ vendorId: newId(), personal: { idType: 'passport' } }).validate()
    ).rejects.toThrow();
    await expect(
      new Application({ vendorId: newId(), business: { registrationType: 'club' } }).validate()
    ).rejects.toThrow();
    await expect(new Application({ status: 'draft' }).validate()).rejects.toThrow();
  });

  it('allows one live application per vendor, until it is rejected', async () => {
    const vendorId = newId();
    const first = await Application.create({ vendorId });
    await expect(Application.create({ vendorId })).rejects.toMatchObject({ code: 11000 });

    await Application.create({ vendorId: newId() });

    first.status = 'rejected';
    await first.save();
    expect(first.live).toBe(false);
    await expect(Application.create({ vendorId })).resolves.toBeDefined();
  });

  it('hides every encrypted value unless it is asked for', async () => {
    const created = await Application.create({
      vendorId: newId(),
      personal: { idNumberEnc: 'f1:a:b:c' },
      bank: { accountNumberEnc: 'f1:d:e:f' },
      guarantors: {
        first: { name: 'Ada', phoneEnc: 'f1:g:h:i', addressEnc: 'f1:j:k:l' },
        second: { name: 'Bola', phoneEnc: 'f1:m:n:o', addressEnc: 'f1:p:q:r' },
      },
    });

    const hidden = await Application.findById(created._id);
    expect(hidden.personal.idNumberEnc).toBeUndefined();
    expect(hidden.bank.accountNumberEnc).toBeUndefined();
    expect(hidden.guarantors.first.phoneEnc).toBeUndefined();
    expect(hidden.guarantors.second.addressEnc).toBeUndefined();
    expect(hidden.guarantors.first.name).toBe('Ada');

    const shown = await Application.findById(created._id).select(SENSITIVE_SELECT);
    expect(shown.personal.idNumberEnc).toBe('f1:a:b:c');
    expect(shown.bank.accountNumberEnc).toBe('f1:d:e:f');
    expect(shown.guarantors.first.phoneEnc).toBe('f1:g:h:i');
    expect(shown.guarantors.second.addressEnc).toBe('f1:p:q:r');
  });

  it('keeps the plain details as they were given, with times of creation and change', async () => {
    const created = await Application.create({
      vendorId: newId(),
      business: {
        businessName: '  Vee Stores ',
        gps: { latitude: 6.6, longitude: 3.5 },
        categorySlug: 'electronics',
      },
    });
    const found = await Application.findById(created._id);
    expect(found.business.businessName).toBe('Vee Stores');
    expect(found.business.gps.latitude).toBe(6.6);
    expect(found.status).toBe('draft');
    expect(found.live).toBe(true);
    expect(found.createdAt).toBeInstanceOf(Date);
    expect(found.updatedAt).toBeInstanceOf(Date);
  });
});