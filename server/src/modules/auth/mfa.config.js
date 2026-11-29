export const MFA_ISSUER = 'OnVendorsite';

// A code is accepted if it was valid up to this many seconds ago or ahead (decision 48).
export const TOTP_TOLERANCE_SECONDS = 30;

export const RECOVERY_CODE_COUNT = 10;
export const RECOVERY_CODE_GROUPS = 4;
export const RECOVERY_CODE_GROUP_LENGTH = 4;

// No i, l or o, and no 0 or 1, so codes are hard to misread.
export const RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';