import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { jpeg, phonePhoto, plain } from './media-test-helpers.js';
import { processImage } from './process-image.js';

const sizesOf = ({ files }) =>
  Object.fromEntries(Object.entries(files).map(([name, { width, height }]) => [name, `${width}x${height}`]));

describe('processImage', () => {
  it('makes three WebP copies from a JPEG, a PNG and a WebP', async () => {
    const picture = plain(3000, 1500);
    for (const format of ['jpeg', 'png', 'webp']) {
      const result = await processImage(await picture.clone().toFormat(format).toBuffer());
      expect(result).toMatchObject({ status: 'ok', format });
      expect(sizesOf(result)).toEqual({ small: '400x200', medium: '1000x500', large: '2000x1000' });
      for (const { data } of Object.values(result.files)) {
        expect((await sharp(data).metadata()).format).toBe('webp');
      }
    }
  });

  it('never enlarges a small picture, and keeps a see-through background', async () => {
    const logo = await sharp({ create: { width: 300, height: 300, channels: 4, background: '#0000' } }).png().toBuffer();
    const result = await processImage(logo);
    expect(sizesOf(result)).toEqual({ small: '300x300', medium: '300x300', large: '300x300' });
    expect((await sharp(result.files.large.data).metadata()).hasAlpha).toBe(true);
  });

  it('removes the place and the phone from a photo, and turns it the right way up', async () => {
    const photo = await phonePhoto();
    // The test photo really has them, so their absence below means something.
    const before = await sharp(photo).metadata();
    expect(before.exif.toString('latin1')).toContain('SecretPhone');
    expect(before.orientation).toBe(6);

    const result = await processImage(photo);
    expect(sizesOf(result).large).toBe('800x1200');
    for (const { data } of Object.values(result.files)) {
      const details = await sharp(data).metadata();
      expect(details.exif).toBeUndefined();
      expect(details.xmp).toBeUndefined();
      expect(data.toString('latin1')).not.toContain('SecretPhone');
    }
  });

  it('refuses what is not really one of the three kinds of picture', async () => {
    const good = await jpeg(1200, 800);
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500">${' '.repeat(500)}</svg>`);
    const bad = {
      empty: Buffer.alloc(0),
      text: Buffer.from('hello '.repeat(200)),
      svg,
      gif: await plain(300, 300).gif().toBuffer(),
      pdf: Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(2000, 1)]),
      'only the first bytes of a JPEG': Buffer.concat([good.subarray(0, 4), Buffer.alloc(2000, 1)]),
      'only the first bytes of a WebP': Buffer.concat([Buffer.from('RIFF0000WEBP'), Buffer.alloc(2000, 1)]),
      'cut short': good.subarray(0, Math.floor(good.length / 2)),
    };
    for (const [name, buffer] of Object.entries(bad)) {
      expect(await processImage(buffer), name).toEqual({ status: 'invalid' });
    }
    expect(await processImage(undefined)).toEqual({ status: 'invalid' });
  });

  it('refuses a picture with a side under 200 pixels, or more than 50 million pixels', async () => {
    expect(await processImage(await jpeg(600, 199))).toEqual({ status: 'too_small' });
    expect((await processImage(await jpeg(200, 200))).status).toBe('ok');
    // A small file that would fill the memory when opened.
    const bomb = await plain(10000, 5001).png().toBuffer();
    expect(bomb.length).toBeLessThan(1024 * 1024);
    expect(await processImage(bomb)).toEqual({ status: 'too_big' });
  });

  it('finishes every picture when many arrive at once, also after a bad one', async () => {
    const good = await jpeg();
    const results = await Promise.all([good, Buffer.from('RIFF0000WEBPbad'), good, good, good].map(processImage));
    expect(results.map((result) => result.status)).toEqual(['ok', 'invalid', 'ok', 'ok', 'ok']);
  });
});
