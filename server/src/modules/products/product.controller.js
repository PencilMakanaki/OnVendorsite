import { env } from '../../config/env.js';
import { failure } from '../../utils/api-response.js';
import { validateBody } from '../../utils/validate.js';
import { getProduct, listProducts } from './product-list.service.js';
import {
  archiveProduct,
  createProduct,
  publishProduct,
  removeProduct,
  updateProduct,
} from './product.service.js';
import { listQuerySchema, newProductSchema, productSchema } from './product.validators.js';

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const REFUSALS = {
  not_active: [403, 'STORE_NOT_ACTIVE', 'Your store is not active.'],
  not_found: [404, 'PRODUCT_NOT_FOUND', 'We could not find that product.'],
  limit: [409, 'PRODUCT_LIMIT', `A store can have up to ${env.maxProductsPerStore} products.`],
  outdated: [
    409,
    'PRODUCT_CHANGED',
    'This product was changed somewhere else after you opened it. Open it again to see the latest details.',
  ],
  is_draft: [409, 'PRODUCT_IS_DRAFT', 'This product was never published. You can delete it instead.'],
  was_published: [
    409,
    'PRODUCT_WAS_PUBLISHED',
    'A product that was published cannot be deleted. You can archive it instead.',
  ],
  invalid: [400, 'VALIDATION_FAILED', 'Some fields need attention.'],
  incomplete: [422, 'PRODUCT_INCOMPLETE', 'The product is missing details that customers need.'],
};

function refuse(res, { status, fields }) {
  const [code, name, message] = REFUSALS[status];
  return res.status(code).json(failure(name, message, fields));
}

// The routes below run after requireOwnStore or requireActiveStore, which set req.store.
async function sendProduct(req, res, productId, status = 200) {
  const product = await getProduct({ storeId: req.store._id, productId });
  if (!product) return refuse(res, { status: 'not_found' });
  return res.status(status).json({
    success: true,
    data: { product, canEdit: req.store.status === 'active' },
  });
}

export async function list(req, res) {
  const query = validateBody(listQuerySchema, { ...req.query }, res);
  if (!query) return;
  const listing = await listProducts({ storeId: req.store._id, ...query });
  res.status(200).json({
    success: true,
    data: {
      ...listing,
      limit: env.maxProductsPerStore,
      canEdit: req.store.status === 'active',
    },
  });
}

export async function show(req, res) {
  if (!OBJECT_ID.test(req.params.productId)) return refuse(res, { status: 'not_found' });
  return sendProduct(req, res, req.params.productId);
}

export async function create(req, res) {
  const data = validateBody(newProductSchema, req.body, res);
  if (!data) return;
  const result = await createProduct({ vendor: req.auth.user, data, ip: req.ip });
  if (result.status !== 'ok') return refuse(res, result);
  return sendProduct(req, res, result.productId, 201);
}

export async function update(req, res) {
  const { productId } = req.params;
  if (!OBJECT_ID.test(productId)) return refuse(res, { status: 'not_found' });
  const data = validateBody(productSchema, req.body, res);
  if (!data) return;
  const result = await updateProduct({ vendor: req.auth.user, productId, data, ip: req.ip });
  if (result.status !== 'ok') return refuse(res, result);
  return sendProduct(req, res, productId);
}

const action = (change, answer) =>
  async function act(req, res) {
    const { productId } = req.params;
    const result = OBJECT_ID.test(productId)
      ? await change({ vendor: req.auth.user, productId, ip: req.ip })
      : { status: 'not_found' };
    if (result.status !== 'ok') return refuse(res, result);
    return answer(req, res, productId);
  };

export const publish = action(publishProduct, sendProduct);
export const archive = action(archiveProduct, sendProduct);
export const remove = action(removeProduct, (req, res) =>
  res.status(200).json({ success: true, data: {} })
);
