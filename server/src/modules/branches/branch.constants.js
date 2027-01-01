export const BRANCH_STATUSES = Object.freeze(['open', 'closed']);

// Nobody checks a branch yet. A "checked" value comes with the screens for staff and agents
// (decision 156).
export const CHECK_STATUSES = Object.freeze(['not_checked']);

export const DAYS = Object.freeze([
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
]);
export const DAY_KINDS = Object.freeze(['closed', 'all_day', 'hours']);

// Nigerian time, in half-hour steps.
export const TIME_PATTERN = /^([01]\d|2[0-3]):(00|30)$/;

// Generous edges around Nigeria. Enough to catch swapped or mistyped numbers, nothing more.
export const NIGERIA_AREA = Object.freeze({
  latitude: Object.freeze({ min: 4, max: 14 }),
  longitude: Object.freeze({ min: 2.5, max: 15 }),
});

// The client has its own copy of this list, and both must change together.
export const NIGERIAN_STATES = Object.freeze([
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno',
  'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'Federal Capital Territory',
  'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos',
  'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto', 'Taraba',
  'Yobe', 'Zamfara',
]);
