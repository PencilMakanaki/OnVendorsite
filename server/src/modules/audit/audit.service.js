import { createHmac } from 'node:crypto';
import { env } from '../../config/env.js';
import { AuditLog } from './audit.model.js';
import { AUDIT_ACTIONS, AUDIT_TARGET_TYPES } from './audit.constants.js';

const MAX_KEYS = 10;
const MAX_STRING = 200;
const KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;
// A name that looks like it could hold a secret or personal number is refused outright.
const FORBIDDEN_KEY = /(password|secret|token|bank|account|number|otp|recovery|hash|key)/i;

function hashIp(ip) {
  return createHmac('sha256', env.codeHmacSecret).update(`audit-ip:${ip}`).digest('hex');
}

function cleanDetails(details) {
  if (details === undefined || details === null) return {};
  if (typeof details !== 'object' || Array.isArray(details)) {
    throw new Error('Audit details must be a plain object.');
  }

  const entries = Object.entries(details);
  if (entries.length > MAX_KEYS) throw new Error('Audit details have too many entries.');

  const clean = {};
  for (const [name, value] of entries) {
    if (!KEY_PATTERN.test(name) || FORBIDDEN_KEY.test(name)) {
      throw new Error(`Audit detail "${name}" is not allowed.`);
    }
    if (typeof value === 'string') {
      if (value.length > MAX_STRING) throw new Error(`Audit detail "${name}" is too long.`);
    } else if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new Error(`Audit detail "${name}" is not a usable number.`);
    } else if (typeof value !== 'boolean') {
      throw new Error(`Audit detail "${name}" must be text, a number or true or false.`);
    }
    clean[name] = value;
  }
  return clean;
}

// "actor" is the user doing the thing, or null when the system does it. If this throws, the
// caller must not carry on with the sensitive action (decision 96). Pass "session" to write
// the record inside a database transaction, so a failed record undoes the action (decision 107).
export async function recordAudit({ actor = null, action, targetType, targetId, details, ip, session }) {
  if (!AUDIT_ACTIONS.includes(action)) throw new Error(`Unknown audit action "${action}".`);
  if (!AUDIT_TARGET_TYPES.includes(targetType)) {
    throw new Error(`Unknown audit target type "${targetType}".`);
  }
  if (targetId === undefined || targetId === null || String(targetId) === '') {
    throw new Error('An audit record needs a target id.');
  }

  const [record] = await AuditLog.create(
    [
      {
        action,
        actorId: actor?._id,
        actorRole: actor?.role,
        targetType,
        targetId: String(targetId),
        details: cleanDetails(details),
        ipHash: ip ? hashIp(ip) : undefined,
      },
    ],
    session ? { session } : undefined
  );
  return record;
}