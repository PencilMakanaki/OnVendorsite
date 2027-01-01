import { branchBody, branchPath, hasBranchNamed, loadBranches } from './branch-form.js';

const LOST = ['NETWORK', 'TIMEOUT'];

// Saves a new or a changed branch. Saving a change twice does no harm. Adding twice would be
// refused because of the name, so after a lost connection the real list is read first.
// Returns { done: true } or { error }.
export async function saveBranch(api, { branch, branches, values }) {
  const address = branch ? `/vendor${branchPath(branch.id)}` : '/vendor/store/branches';
  const result = await api.post(address, branchBody(values));
  if (result.ok) return { done: true };
  const mayBeAdded =
    !branch && LOST.includes(result.error?.code) && !hasBranchNamed(branches, values.name);
  if (!mayBeAdded) return { error: result.error };

  const current = await loadBranches(api);
  if (!current.ok) {
    return {
      error: {
        code: 'UNSURE',
        message:
          'The connection was lost, so we do not know if the branch was added. ' +
          'Look at your list of branches before you try again.',
      },
    };
  }
  if (hasBranchNamed(current.data.branches, values.name)) return { done: true };
  return {
    error: {
      code: 'LOST',
      message: 'The connection was lost and the branch was not added. Please try again.',
    },
  };
}
