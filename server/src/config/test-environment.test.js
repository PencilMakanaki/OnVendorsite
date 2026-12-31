import { describe, it, expect } from 'vitest';
import { env } from './env.js';
import { PORTALS } from './portals.js';

describe('the test settings', () => {
  it('give every portal the default development origin, whatever .env holds', () => {
    for (const portal of PORTALS) {
      expect(env.portalOrigins[portal], portal).toEqual(['http://localhost:5173']);
    }
  });
});