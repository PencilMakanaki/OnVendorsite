// Pretend files with the right first bytes, big enough to pass the smallest size.
const START = {
  jpeg: [0xff, 0xd8, 0xff, 0xe0],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  pdf: [...'%PDF-1.7'].map((letter) => letter.charCodeAt(0)),
  heic: [0, 0, 0, 24, ...[...'ftypheic'].map((letter) => letter.charCodeAt(0))],
  webp: [...'RIFF0000WEBP'].map((letter) => letter.charCodeAt(0)),
  text: [...'just some words'].map((letter) => letter.charCodeAt(0)),
};

export function testFile(format, { size = 2000, name = `test.${format}` } = {}) {
  const bytes = new Uint8Array(size);
  bytes.set(START[format].slice(0, size));
  return new File([bytes], name);
}
