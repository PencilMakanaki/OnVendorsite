import { hashPassword, verifyPassword } from '../src/modules/auth/password.service.js';

const password = 'a-long-test-password';

for (let run = 1; run <= 5; run += 1) {
  const hashStart = performance.now();
  const stored = await hashPassword(password);
  const hashMs = Math.round(performance.now() - hashStart);

  const verifyStart = performance.now();
  await verifyPassword(password, stored);
  const verifyMs = Math.round(performance.now() - verifyStart);

  console.log(`Run ${run}: hash ${hashMs} ms, verify ${verifyMs} ms`);
}