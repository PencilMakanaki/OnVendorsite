import sharp from 'sharp';
import { detectFileFormat } from '../vendors/file-type.js';
import { IMAGE_SIZES, MAX_PIXELS, MIN_SIDE } from './media.constants.js';

const isWebp = (buffer) =>
  buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP';

// Only these three ever reach the image library, which can open far more kinds of file.
function pictureFormat(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  if (isWebp(buffer)) return 'webp';
  const format = detectFileFormat(buffer);
  return format === 'pdf' ? null : format;
}

// Opening a big picture takes a lot of memory, so only two are worked on at a time and the
// rest wait their turn.
const AT_ONCE = 2;
let working = 0;
const waiting = [];

async function inTurn(work) {
  if (working >= AT_ONCE) await new Promise((resolve) => waiting.push(resolve));
  else working += 1;
  try {
    return await work();
  } finally {
    // The place is handed straight to the next one, or given up.
    const next = waiting.shift();
    if (next) next();
    else working -= 1;
  }
}

// Opens the picture for real, turns it the right way up and makes the copies. Nothing hidden
// in the original is carried over, such as the place where a phone took it (decision 157).
// Returns { status: 'ok', format, files: { small: { data, width, height }, ... } } or
// { status: 'invalid' | 'too_big' | 'too_small' }.
export async function processImage(buffer) {
  const format = pictureFormat(buffer);
  if (!format) return { status: 'invalid' };

  return inTurn(async () => {
    const options = { limitInputPixels: MAX_PIXELS, failOn: 'error' };
    try {
      const { width, height } = await sharp(buffer, { ...options, limitInputPixels: false }).metadata();
      if (width * height > MAX_PIXELS) return { status: 'too_big' };
      if (Math.min(width, height) < MIN_SIDE) return { status: 'too_small' };

      const files = {};
      for (const [name, side] of Object.entries(IMAGE_SIZES)) {
        const { data, info } = await sharp(buffer, options)
          .autoOrient()
          .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer({ resolveWithObject: true });
        files[name] = { data, width: info.width, height: info.height };
      }
      return { status: 'ok', format, files };
    } catch {
      // Damaged, cut short, or only dressed up as a picture.
      return { status: 'invalid' };
    }
  });
}
