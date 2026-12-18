import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { seedDefaultCategories } from '../modules/catalog/category.seed.js';

let exitCode = 0;
try {
  await connectDatabase();
  const result = await seedDefaultCategories();
  console.log(`Categories added: ${result.inserted}. Already there: ${result.alreadyThere}.`);
} catch (error) {
  console.error('Command failed:', error.message);
  exitCode = 1;
} finally {
  await disconnectDatabase().catch(() => {});
}
process.exit(exitCode);