import { DAYS } from './branch.constants.js';

const toDay = ({ kind, open, close }) => (kind === 'hours' ? { kind, open, close } : { kind });

// The details a vendor types in, in the shape the form sends them.
export function branchDetails(branch) {
  const [longitude, latitude] = branch.location.coordinates;
  return {
    name: branch.name,
    address: {
      line1: branch.address.line1,
      city: branch.address.city,
      state: branch.address.state,
    },
    location: { latitude, longitude },
    phone: branch.phone,
    email: branch.email ?? '',
    hours: Object.fromEntries(DAYS.map((name) => [name, toDay(branch.hours[name])])),
  };
}

export function toVendorBranch(branch) {
  return {
    id: String(branch._id),
    ...branchDetails(branch),
    status: branch.status,
    main: branch.main,
    checkStatus: branch.checkStatus,
  };
}
