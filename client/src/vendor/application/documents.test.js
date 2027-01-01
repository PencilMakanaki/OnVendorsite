import { describe, it, expect } from 'vitest';
import { documentListing, storedFile } from '../../test/application-data.js';
import { testFile } from '../../test/files.js';
import { MAX_FILE_BYTES, acceptFor, fileProblem, formatNames, formatSize, requiredProgress } from './documents.js';

const rules = Object.fromEntries(documentListing().requirements.map((rule) => [rule.kind, rule]));

describe('the document rules', () => {
  it.each([
    ['passport_photo', ['jpeg', 'png'], ['pdf', 'text']],
    ['cv', ['pdf'], ['jpeg', 'png', 'text']],
    ['government_id', ['jpeg', 'png', 'pdf'], ['text']],
    ['cac_certificate', ['jpeg', 'png', 'pdf'], ['text']],
    ['business_photo', ['jpeg', 'png'], ['pdf', 'text']],
  ])('accept and refuse the right files for %s', async (kind, good, bad) => {
    for (const format of good) expect(await fileProblem(testFile(format), rules[kind]), format).toBe('');
    for (const format of bad) {
      expect(await fileProblem(testFile(format), rules[kind]), format).toMatch(/must be a/);
    }
  });

  it('look at the contents, not at the name', async () => {
    expect(await fileProblem(testFile('text', { name: 'cv.pdf' }), rules.cv)).toBe('CV must be a PDF file');
    expect(await fileProblem(testFile('pdf', { name: 'cv.docx' }), rules.cv)).toBe('');
  });

  it('explain a HEIC photo, a large file, a tiny file and a missing one', async () => {
    expect(await fileProblem(testFile('heic'), rules.business_photo)).toMatch(/HEIC photo.*screenshot/);
    expect(await fileProblem(testFile('pdf', { size: MAX_FILE_BYTES }), rules.cv)).toBe('');
    expect(await fileProblem(testFile('pdf', { size: MAX_FILE_BYTES + 1 }), rules.cv)).toMatch(/at most 8.0 MB/);
    expect(await fileProblem(testFile('pdf', { size: 63 }), rules.cv)).toMatch(/must be a PDF/);
    expect(await fileProblem(null, rules.cv)).toBe('Choose a file first');
  });

  it('describe formats, sizes and progress', () => {
    expect(formatNames(rules.government_id)).toBe('JPEG, PNG or PDF');
    expect(acceptFor(rules.passport_photo)).toBe('image/jpeg,image/png');
    expect(formatSize(2202010)).toBe('2.1 MB');
    expect(formatSize(64)).toBe('1 KB');
    const files = [storedFile('1', 'government_id'), storedFile('2', 'government_id'), storedFile('3', 'cv')];
    expect(requiredProgress(documentListing(files))).toBe('2 of 5 required documents uploaded');
  });
});
