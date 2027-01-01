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
