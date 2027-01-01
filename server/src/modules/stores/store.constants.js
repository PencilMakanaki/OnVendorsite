// A suspended store keeps its owner's login, but none of the store features work (decision 154).
export const STORE_STATUSES = Object.freeze(['active', 'suspended']);

// Which part of a tall picture the banner keeps.
export const BANNER_POSITIONS = Object.freeze(['top', 'middle', 'bottom']);

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_SLUG_LENGTH = 80;

// The client has its own copy of these two numbers, and both must change together.
export const MAX_SHORT_DESCRIPTION_LENGTH = 160;
export const MAX_ABOUT_LENGTH = 1500;
