// The longest side of each copy, in pixels. A smaller picture is never enlarged.
export const IMAGE_SIZES = Object.freeze({ small: 400, medium: 1000, large: 2000 });
export const SIZE_NAMES = Object.freeze(Object.keys(IMAGE_SIZES));

export const IMAGE_FORMATS = Object.freeze(['jpeg', 'png', 'webp']);
// Enough for a 48-megapixel phone. More could use up the server's memory.
export const MAX_PIXELS = 50_000_000;
export const MIN_SIDE = 200;

export const MAX_DESCRIPTION_LENGTH = 250;

// Stock photo providers join this list in 7.7.
export const MEDIA_SOURCES = Object.freeze(['upload']);
