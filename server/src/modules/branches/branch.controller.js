import { env } from '../../config/env.js';
import { failure } from '../../utils/api-response.js';
import { validateBody } from '../../utils/validate.js';
import { findStoreForVendor } from '../stores/store.service.js';
import { toVendorBranch } from './branch.presenter.js';
import {
  addBranch,
  closeBranch,
  listBranches,
  makeMainBranch,
  reopenBranch,
  updateBranch,
} from './branch.service.js';
import { branchSchema, noDetailsSchema } from './branch.validators.js';

const OBJECT_ID = /^[0-9a-f]{24}$/i;

const REFUSALS = {
  // The store stopped being active after the first check.
  not_active: [403, 'STORE_NOT_ACTIVE', 'Your store is not active.'],
  not_found: [404, 'BRANCH_NOT_FOUND', 'We could not find that branch.'],
  limit: [409, 'BRANCH_LIMIT', `A store can have up to ${env.maxBranchesPerStore} branches.`],
  is_main: [
    409,
    'MAIN_BRANCH',
    'This is your main branch. Make another open branch the main one before you close it.',
  ],
  closed: [409, 'BRANCH_CLOSED', 'This branch is closed. Reopen it before you make it the main one.'],
};

function send(res, result, okStatus = 200) {
  if (result.status === 'ok') {
    return res
      .status(okStatus)
      .json({ success: true, data: { branch: toVendorBranch(result.branch) } });
  }
  if (result.status === 'name_taken') {
    const message = 'You already have a branch with this name.';
    return res.status(409).json(failure('BRANCH_NAME_TAKEN', message, { name: message }));
  }
  const [status, code, message] = REFUSALS[result.status];
  return res.status(status).json(failure(code, message));
}

// A suspended vendor can still see the branches, but "canEdit" is false.
export async function list(req, res) {
  const store = await findStoreForVendor(req.auth.user._id);
  if (!store) {
    return res
      .status(403)
      .json(failure('NO_STORE', 'You can do this after your vendor application is approved.'));
  }
  const branches = await listBranches(store._id);
  res.status(200).json({
    success: true,
    data: {
      branches: branches.map(toVendorBranch),
      limit: env.maxBranchesPerStore,
      canEdit: store.status === 'active',
    },
  });
}

// The handlers below run after requireActiveStore.
export async function add(req, res) {
  const data = validateBody(branchSchema, req.body, res);
  if (!data) return;
  send(res, await addBranch({ vendor: req.auth.user, data, ip: req.ip }), 201);
}

function branchHandler(schema, change) {
  return async function handle(req, res) {
    const { branchId } = req.params;
    if (!OBJECT_ID.test(branchId)) return send(res, { status: 'not_found' });
    const data = validateBody(schema, req.body ?? {}, res);
    if (!data) return undefined;
    return send(res, await change({ vendor: req.auth.user, branchId, data, ip: req.ip }));
  };
}

export const update = branchHandler(branchSchema, updateBranch);
export const close = branchHandler(noDetailsSchema, closeBranch);
export const reopen = branchHandler(noDetailsSchema, reopenBranch);
export const makeMain = branchHandler(noDetailsSchema, makeMainBranch);
