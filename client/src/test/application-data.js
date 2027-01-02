// An application as the API sends it (toApplicantView on the server).
export function applicationData(overrides = {}) {
  const guarantor = { name: null, phone: { provided: false }, address: { provided: false } };
  return {
    status: 'draft',
    canEdit: true,
    decision: null,
    personal: {
      residentialAddress: null,
      idType: null,
      idNumber: { provided: false },
      idExpiry: null,
    },
    business: {
      businessName: null,
      cacNumber: null,
      registrationType: null,
      businessAddress: null,
      gps: null,
      categorySlug: null,
      categoryName: null,
      tin: null,
    },
    bank: { bankName: null, accountName: null, accountNumber: { provided: false } },
    guarantors: { first: guarantor, second: guarantor },
    ...overrides,
  };
}

export const savedPersonal = {
  residentialAddress: { line1: '1 Test Street', city: 'Ikeja', state: 'Lagos' },
  idType: 'drivers_licence',
  idNumber: { provided: true, masked: '****4567' },
  idExpiry: '2030-12-31',
};

export const savedBank = {
  bankName: 'Test Bank',
  accountName: 'Ada Obi',
  accountNumber: { provided: true, masked: '****6789' },
};

export const savedBusiness = {
  businessName: 'Test Shop',
  cacNumber: 'RC 12345',
  registrationType: 'limited_company',
  businessAddress: { line1: '2 Test Road', city: 'Ibadan', state: 'Oyo' },
  gps: { latitude: 7.3775, longitude: 3.947 },
  categorySlug: 'fashion',
  categoryName: 'Fashion',
  tin: '12345-0001',
};

export const savedGuarantors = {
  first: {
    name: 'Bola Test',
    phone: { provided: true, masked: '****4567' },
    address: { provided: true },
  },
  second: { name: null, phone: { provided: false }, address: { provided: false } },
};

const ALL = ['jpeg', 'png', 'pdf'];
const REQUIREMENTS = [
  { kind: 'passport_photo', label: 'Passport photograph', formats: ['jpeg', 'png'], max: 1 },
  { kind: 'cv', label: 'CV', formats: ['pdf'], max: 1 },
  { kind: 'government_id', label: 'Government ID', formats: ALL, max: 2 },
  { kind: 'cac_certificate', label: 'CAC certificate', formats: ALL, max: 1 },
  { kind: 'business_photo', label: 'Business photograph', formats: ['jpeg', 'png'], max: 5 },
];

export const storedFile = (id, kind, overrides = {}) => ({
  id,
  kind,
  format: 'pdf',
  size: 2202010,
  uploadedAt: '2027-01-01T12:00:00.000Z',
  ...overrides,
});

// What GET /vendor/application/documents answers (buildListing on the server).
export const documentListing = (documents = []) => ({
  documents,
  requirements: REQUIREMENTS.map((rule) => ({
    ...rule,
    required: 1,
    uploaded: documents.filter((document) => document.kind === rule.kind).length,
  })),
});

// A store as the API sends it (toVendorStore on the server).
export const storeData = (overrides = {}) => ({
  id: 's1',
  name: 'Test Shop',
  slug: 'test-shop',
  categorySlug: 'fashion',
  categoryName: 'Fashion',
  shortDescription: '',
  about: '',
  logo: null,
  banner: null,
  status: 'active',
  createdAt: '2027-01-01T12:00:00.000Z',
  ...overrides,
});

const weekday = { kind: 'hours', open: '09:00', close: '18:00' };

// A branch as the API sends it (toVendorBranch on the server).
export const branchData = (overrides = {}) => ({
  id: 'b1',
  name: 'Ikeja shop',
  address: { line1: '1 Test Street', city: 'Ikeja', state: 'Lagos' },
  location: { latitude: 6.6018, longitude: 3.3515 },
  phone: '+2348031234567',
  email: '',
  hours: {
    monday: weekday,
    tuesday: weekday,
    wednesday: weekday,
    thursday: weekday,
    friday: { kind: 'hours', open: '18:00', close: '02:00' },
    saturday: { kind: 'all_day' },
    sunday: { kind: 'closed' },
  },
  status: 'open',
  main: false,
  checkStatus: 'not_checked',
  ...overrides,
});

// What GET /vendor/store/branches answers.
export const branchListing = (branches = [], overrides = {}) => ({
  branches,
  limit: 20,
  canEdit: true,
  ...overrides,
});

// A picture as the API sends it (toVendorMedia on the server).
export const pictureData = (id, overrides = {}) => ({
  id,
  description: 'Red shoe',
  width: 800,
  height: 1200,
  bytes: 123000,
  urls: Object.fromEntries(
    ['small', 'medium', 'large'].map((size) => [size, `/api/v1/public/images/${id}/${size}`])
  ),
  source: 'upload',
  uploadedAt: '2027-01-01T12:00:00.000Z',
  usedAs: [],
  ...overrides,
});

// What GET /vendor/store/media answers.
export const mediaListing = (media = [], overrides = {}) => ({
  media,
  limit: 200,
  canEdit: true,
  ...overrides,
});

// A product as the API sends it (toVendorProduct on the server): complete, but still a draft.
export const productData = (overrides = {}) => ({
  id: 'd1',
  version: 1,
  status: 'draft',
  slug: null,
  canDelete: true,
  name: 'Red running shoe',
  description: 'Light shoes.',
  categorySlug: 'fashion',
  condition: 'new',
  brand: '',
  photos: [pictureData('p1')],
  photosConfirmedAt: '2027-01-01T12:00:00.000Z',
  options: [],
  variants: [{ id: 'v1', choices: [], price: 1500000, sku: '', active: true }],
  problems: {},
  updatedAt: '2027-01-01T12:00:00.000Z',
  ...overrides,
});

// One line of GET /vendor/store/products (toProductSummary on the server).
export const productLine = (overrides = {}) => ({
  id: 'd1',
  name: 'Red running shoe',
  status: 'draft',
  photo: pictureData('p1'),
  priceFrom: 1500000,
  priceTo: 1500000,
  combinations: 1,
  updatedAt: '2027-01-01T12:00:00.000Z',
  ...overrides,
});

// What GET /vendor/store/products answers.
export const productListing = (products = [], overrides = {}) => ({
  products,
  counts: {
    draft: products.filter(({ status }) => status === 'draft').length,
    published: products.filter(({ status }) => status === 'published').length,
    archived: products.filter(({ status }) => status === 'archived').length,
  },
  page: 1,
  pageSize: 20,
  total: products.length,
  limit: 500,
  canEdit: true,
  ...overrides,
});
