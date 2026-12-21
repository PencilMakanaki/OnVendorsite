import { describe, it, expect } from 'vitest';
import { detectFileFormat, hashContent } from './file-type.js';

const fill = (length) => Buffer.alloc(length, 1);
const jpeg = (marker = 0xe0) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, marker]), fill(100)]);
const png = () =>
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]),
    Buffer.from('IHDR'),
    fill(100),
  ]);
const pdf = () => Buffer.from(`%PDF-1.7\n${'x'.repeat(100)}`);

describe('detectFileFormat', () => {
  it('recognises a JPEG, a PNG and a PDF from their first bytes', () => {
    expect(detectFileFormat(jpeg())).toBe('jpeg');
    expect(detectFileFormat(jpeg(0xdb))).toBe('jpeg');
    expect(detectFileFormat(png())).toBe('png');
    expect(detectFileFormat(pdf())).toBe('pdf');
  });

  it('refuses a file shorter than 64 bytes, even with the right start', () => {
    expect(detectFileFormat(jpeg().subarray(0, 63))).toBeNull();
    expect(detectFileFormat(Buffer.from('%PDF-1.7'))).toBeNull();
    expect(detectFileFormat(jpeg().subarray(0, 64))).toBe('jpeg');
  });

  it('refuses other kinds of file, whatever they are called', () => {
    const others = [
      Buffer.from(`<html><body>${'x'.repeat(100)}</body></html>`),
      Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">${'x'.repeat(100)}</svg>`),
      Buffer.concat([Buffer.from('GIF89a'), fill(100)]),
      Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), fill(100)]),
      Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), fill(100)]),
      Buffer.concat([Buffer.from('MZ'), fill(100)]),
      Buffer.alloc(200),
      Buffer.from('x'.repeat(200)),
    ];
    for (const buffer of others) expect(detectFileFormat(buffer)).toBeNull();
  });

  it('wants the identifying bytes at the very start', () => {
    expect(detectFileFormat(Buffer.concat([Buffer.from('\n'), pdf()]))).toBeNull();
    expect(detectFileFormat(Buffer.concat([Buffer.from(' '), pdf()]))).toBeNull();
    expect(detectFileFormat(Buffer.concat([Buffer.from([0]), jpeg()]))).toBeNull();
    expect(detectFileFormat(Buffer.concat([Buffer.from('MZ'), pdf()]))).toBeNull();
  });

  it('refuses a PNG without its header chunk and a JPEG with an impossible marker', () => {
    const noHeader = png();
    noHeader.write('XXXX', 12, 'latin1');
    expect(detectFileFormat(noHeader)).toBeNull();
    expect(detectFileFormat(jpeg(0xff))).toBeNull();
    expect(detectFileFormat(jpeg(0x00))).toBeNull();
  });

  it('refuses anything that is not a buffer', () => {
    for (const value of ['text', null, undefined, 42, {}, new Uint8Array(200)]) {
      expect(detectFileFormat(value)).toBeNull();
    }
  });
});

describe('hashContent', () => {
  it('is a stable keyed hash that differs for different contents and hides them', () => {
    const first = hashContent(Buffer.from('one file'));
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(hashContent(Buffer.from('one file'))).toBe(first);
    expect(hashContent(Buffer.from('another file'))).not.toBe(first);
    expect(first).not.toContain('one file');
  });
});