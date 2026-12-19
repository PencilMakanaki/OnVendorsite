import { Router } from 'express';
import { Category } from './category.model.js';

// Open to everyone, and cacheable for five minutes (decision 108).
export function createPublicRouter() {
  const router = Router();

  router.get('/categories', async (req, res) => {
    const categories = await Category.find({ active: true })
      .sort({ sortOrder: 1, name: 1 })
      .select('slug name -_id')
      .lean();

    res.set('Cache-Control', 'public, max-age=300');
    res.status(200).json({ success: true, data: { categories } });
  });

  return router;
}