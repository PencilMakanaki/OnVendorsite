import { Category } from '../catalog/category.model.js';
import { BLOCKED_CATEGORIES } from './product.constants.js';

async function categoryProblem(slug, session) {
  if (!slug) return 'Choose a category.';
  const category = await Category.findOne({ slug, active: true }).session(session);
  if (!category) return 'This category is no longer offered. Choose another one.';
  const parent = category.parentId
    ? await Category.findById(category.parentId).select('slug').session(session)
    : null;
  return BLOCKED_CATEGORIES.includes(slug) || BLOCKED_CATEGORIES.includes(parent?.slug)
    ? 'Products in this category cannot be published yet. You can keep it as a draft.'
    : '';
}

// Everything a product still needs before customers may see it, as { field: message }.
export async function publishProblems(product, variants, session = null) {
  const problems = {};
  if (!product.description) problems.description = 'Write a description.';
  const category = await categoryProblem(product.categorySlug, session);
  if (category) problems.categorySlug = category;
  if (!product.condition) problems.condition = 'Choose the condition.';
  if (product.photos.length === 0) problems.photoIds = 'Add at least one photo.';
  else if (!product.photosConfirmedAt) {
    problems.photosConfirmed = 'Confirm that the photos show the real item.';
  }
  const forSale = variants.filter((variant) => variant.active);
  if (forSale.length === 0) problems.variants = 'At least one combination must be for sale.';
  else if (forSale.some((variant) => variant.price === null)) {
    problems.variants =
      product.options.length === 0
        ? 'Enter a price.'
        : 'Enter a price for every combination that is for sale.';
  }
  return problems;
}
