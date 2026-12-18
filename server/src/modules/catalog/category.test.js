import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { Category } from './category.model.js';
import { DEFAULT_CATEGORIES } from './category.defaults.js';
import { seedDefaultCategories } from './category.seed.js';

beforeAll(async () => {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await Category.syncIndexes();
});

beforeEach(async () => {
  await Category.deleteMany({});
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
});

describe('the default categories', () => {
  it('are the fourteen from the blueprint, with valid and different slugs and names', () => {
    expect(DEFAULT_CATEGORIES).toHaveLength(14);
    const slugs = DEFAULT_CATEGORIES.map((category) => category.slug);
    expect(new Set(slugs).size).toBe(14);
    expect(new Set(DEFAULT_CATEGORIES.map((category) => category.name)).size).toBe(14);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(slugs[0]).toBe('food-and-groceries');
  });

  it('are all added in order, active and without a parent', async () => {
    const result = await seedDefaultCategories();
    expect(result).toEqual({ inserted: 14, alreadyThere: 0 });

    const found = await Category.find().sort({ sortOrder: 1 });
    expect(found.map((category) => category.slug)).toEqual(DEFAULT_CATEGORIES.map((category) => category.slug));
    for (const category of found) {
      expect(category.active).toBe(true);
      expect(category.parentId).toBeNull();
    }
    expect(found[0].sortOrder).toBe(10);
    expect(found[13].sortOrder).toBe(140);
  });

  it('add nothing on a second run', async () => {
    await seedDefaultCategories();
    const second = await seedDefaultCategories();
    expect(second).toEqual({ inserted: 0, alreadyThere: 14 });
    expect(await Category.countDocuments()).toBe(14);
  });

  it('leave an admin\'s edits alone', async () => {
    await seedDefaultCategories();
    await Category.updateOne({ slug: 'electronics' }, { $set: { name: 'Electronics and gadgets', active: false, sortOrder: 999 } });

    await seedDefaultCategories();
    const edited = await Category.findOne({ slug: 'electronics' });
    expect(edited.name).toBe('Electronics and gadgets');
    expect(edited.active).toBe(false);
    expect(edited.sortOrder).toBe(999);
    expect(await Category.countDocuments()).toBe(14);
  });

  it('add back one that was deleted, and nothing else', async () => {
    await seedDefaultCategories();
    await Category.deleteOne({ slug: 'furniture' });

    const result = await seedDefaultCategories();
    expect(result).toEqual({ inserted: 1, alreadyThere: 13 });
    expect(await Category.findOne({ slug: 'furniture' })).not.toBeNull();
  });
});

describe('the category model', () => {
  it('refuses bad slugs and bad names', async () => {
    const bad = [
      { slug: 'Has Capitals', name: 'x' },
      { slug: 'with space', name: 'x' },
      { slug: '-leading', name: 'x' },
      { slug: 'trailing-', name: 'x' },
      { slug: 'double--hyphen', name: 'x' },
      { slug: '', name: 'x' },
      { slug: 'fine', name: '' },
      { slug: 'fine', name: 'y'.repeat(101) },
      { name: 'no slug' },
    ];
    for (const data of bad) await expect(new Category(data).validate()).rejects.toThrow();
    await expect(new Category({ slug: 'ok-slug', name: 'Fine' }).validate()).resolves.toBeUndefined();
  });

  it('allows one name under different parents but not twice under the same one', async () => {
    const parent = await Category.create({ slug: 'fashion', name: 'Fashion' });
    await Category.create({ slug: 'fashion-shoes', name: 'Shoes', parentId: parent._id });
    await Category.create({ slug: 'sports-shoes', name: 'Shoes' });

    await expect(
      Category.create({ slug: 'fashion-shoes-two', name: 'Shoes', parentId: parent._id })
    ).rejects.toMatchObject({ code: 11000 });
    await expect(Category.create({ slug: 'fashion', name: 'Another' })).rejects.toMatchObject({ code: 11000 });
  });
});