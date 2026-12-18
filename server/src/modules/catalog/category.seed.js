import { Category } from './category.model.js';
import { DEFAULT_CATEGORIES } from './category.defaults.js';

// Safe to run any number of times: a category that already exists is left exactly as it is,
// so an admin's renames and deactivations are never undone. A missing one is added back.
export async function seedDefaultCategories() {
  const operations = DEFAULT_CATEGORIES.map((category, index) => ({
    updateOne: {
      filter: { slug: category.slug },
      update: {
        $setOnInsert: {
          name: category.name,
          parentId: null,
          active: true,
          sortOrder: (index + 1) * 10,
        },
      },
      upsert: true,
    },
  }));

  const result = await Category.bulkWrite(operations);
  return {
    inserted: result.upsertedCount,
    alreadyThere: DEFAULT_CATEGORIES.length - result.upsertedCount,
  };
}