import { call, fake, upload } from './application-test-helpers.js';

// The expiry is far in the future so these tests do not age out.
export const PERSONAL = {
  residentialAddress: { line1: '12 Home Street', city: 'Ikorodu', state: 'Lagos' },
  idType: 'national_id',
  idNumber: 'A01234567',
  idExpiry: '2099-12-31',
};

export const BUSINESS = {
  businessName: 'Vee Stores',
  cacNumber: 'RC 1234567',
  registrationType: 'limited_company',
  businessAddress: { line1: '5 Market Road', city: 'Ikeja', state: 'Lagos' },
  gps: { latitude: 6.6018, longitude: 3.3515 },
  categorySlug: 'electronics',
};

export const BANK = {
  bankName: 'First Example Bank',
  accountName: 'Vee Ndu Stores',
  accountNumber: '0123456789',
};

export const GUARANTORS = {
  first: { name: 'Ada Obi', phone: '08031234567', address: '99 Secret Road, Ikeja' },
  second: { name: 'Bola Ade', phone: '08099998888', address: '7 Other Street, Yaba' },
};

const DOCUMENTS = [
  ['passport_photo', () => fake.jpeg(1)],
  ['cv', () => fake.pdf(2)],
  ['government_id', () => fake.png(3)],
  ['cac_certificate', () => fake.pdf(4)],
  ['business_photo', () => fake.jpeg(5)],
];

// Fills in a whole application through the real routes. "skip" can name sections or kinds of
// document to leave out. The application must already exist.
export async function fillApplication(tokens, { skip = [] } = {}) {
  const sections = { personal: PERSONAL, business: BUSINESS, bank: BANK, guarantors: GUARANTORS };
  for (const [name, data] of Object.entries(sections)) {
    if (skip.includes(name)) continue;
    const res = await call(tokens, 'post', `/vendor/application/${name}`, data);
    if (res.status !== 200) throw new Error(`Could not save ${name}: ${JSON.stringify(res.body)}`);
  }
  for (const [kind, makeBytes] of DOCUMENTS) {
    if (skip.includes(kind)) continue;
    const res = await upload(tokens, kind, makeBytes());
    if (res.status !== 201) throw new Error(`Could not upload ${kind}: ${JSON.stringify(res.body)}`);
  }
}