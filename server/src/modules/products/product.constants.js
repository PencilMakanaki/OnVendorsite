// A product that was ever published is archived and never deleted (decision 158).
export const PRODUCT_STATUSES = Object.freeze(['draft', 'published', 'archived']);
export const CONDITIONS = Object.freeze(['new', 'used', 'refurbished']);

export const MAX_NAME_LENGTH = 150;
export const MAX_DESCRIPTION_LENGTH = 5000;
export const MAX_BRAND_LENGTH = 80;
export const MAX_PHOTOS = 8;

export const MAX_OPTIONS = 3;
export const MAX_OPTION_NAME_LENGTH = 40;
export const MAX_CHOICES = 20;
export const MAX_CHOICE_LENGTH = 50;
export const MAX_COMBINATIONS = 100;
export const MAX_SKU_LENGTH = 40;

// In kobo: from 1 naira to 1 billion naira.
export const MIN_PRICE = 100;
export const MAX_PRICE = 100_000_000_000;

// "Where legally permitted": we have no rules for these yet, so they stay drafts until the
// owner has proper advice (decision 158). Their subcategories are blocked with them.
export const BLOCKED_CATEGORIES = Object.freeze(['health-and-wellness']);

export const PAGE_SIZE = 20;
