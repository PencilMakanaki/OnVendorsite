// The only user fields that are ever sent to a browser.
export function toPublicUser(user) {
  return {
    id: String(user._id),
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    permissions: [...user.permissions],
  };
}