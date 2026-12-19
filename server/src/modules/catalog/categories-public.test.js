import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../../app.js';
import { connectDatabase, disconnectDatabase } from '../../config/database.js';
import { Category } from './category.model.js';
import { seedDefaultCategories } from './category.seed.js';

const app = createApp();
const get = () => request(app).get('/api/v1/public/categories');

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

describe('GET /api/v1/public/categories', () => {
  it('lists the active categories in order, to anyone, with only a slug and a name', async () => {
    await seedDefaultCategories();
    const res = await get();

    expect(res.status).toBe(200);
    const { categories } = res.body.data;
    expect(categories).toHaveLength(14);
    expect(categories[0]).toEqual({ slug: 'food-and-groceries', name: 'Food and groceries' });
    for (const category of categories) expect(Object.keys(category).sort()).toEqual(['name', 'slug']);
  });

  it('leaves out inactive categories and follows the sort order', async () => {
    await seedDefaultCategories();
    await Category.updateOne({ slug: 'furniture' }, { $set: { active: false } });
    await Category.updateOne({ slug: 'electronics' }, { $set: { sortOrder: 5 } });

    const slugs = (await get()).body.data.categories.map((category) => category.slug);
    expect(slugs).toHaveLength(13);
    expect(slugs).not.toContain('furniture');
    expect(slugs[0]).toBe('electronics');
  });

  it('may be kept by browsers and caches for five minutes', async () => {
    await seedDefaultCategories();
    const res = await get();
    expect(res.headers['cache-control']).toBe('public, max-age=300');
  });

  it('returns an empty list when there are none', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body.data.categories).toEqual([]);
  });
});