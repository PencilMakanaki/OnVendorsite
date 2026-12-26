import { VendorDocument } from './document.model.js';
import { fake } from './application-test-helpers.js';

// Reads a response as raw bytes, or as JSON when the server answered with JSON (an error).
export function binaryOrJson(res, callback) {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => {
    const buffer = Buffer.concat(chunks);
    if (String(res.headers['content-type'] ?? '').includes('application/json')) {
      try {
        return callback(null, JSON.parse(buffer.toString('utf8')));
      } catch (error) {
        return callback(error);
      }
    }
    return callback(null, buffer);
  });
}

// What application-fixtures.js uploads for each kind: the exact bytes, the type we expect back
// and the file extension.
export const EXPECTED = {
  passport_photo: { bytes: fake.jpeg(1), type: 'image/jpeg', extension: 'jpg' },
  cv: { bytes: fake.pdf(2), type: 'application/pdf', extension: 'pdf' },
  government_id: { bytes: fake.png(3), type: 'image/png', extension: 'png' },
  cac_certificate: { bytes: fake.pdf(4), type: 'application/pdf', extension: 'pdf' },
  business_photo: { bytes: fake.jpeg(5), type: 'image/jpeg', extension: 'jpg' },
};

export async function documentsByKind(applicationId) {
  const documents = await VendorDocument.find({ applicationId });
  return Object.fromEntries(documents.map((document) => [document.kind, document]));
}