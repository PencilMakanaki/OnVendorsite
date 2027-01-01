import { MAX_SLUG_LENGTH } from './store.constants.js';

const FALLBACK = 'store';
const ROOM_FOR_NUMBER = 10;

// Hausa letters that do not separate into a plain letter and a mark.
const PLAIN_LETTERS = { ɓ: 'b', ɗ: 'd', ƙ: 'k', ƴ: 'y' };

// "Vee & Sons' Stores" becomes "vee-and-sons-stores". Marks are dropped, so "Ọlá" becomes "ola".
// A name with no usable letters becomes "store".
export function slugFromName(name) {
  const slug = String(name ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[ɓɗƙƴ]/g, (letter) => PLAIN_LETTERS[letter])
    .replace(/['’‘ʼ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_SLUG_LENGTH - ROOM_FOR_NUMBER)
    .replace(/^-+|-+$/g, '');
  return slug || FALLBACK;
}

// The name itself if it is free, otherwise the first free number from 2.
export function firstFreeSlug(base, taken) {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  let number = 2;
  while (used.has(`${base}-${number}`)) number += 1;
  return `${base}-${number}`;
}
