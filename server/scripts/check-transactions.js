import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';

const Check = mongoose.model(
  'TransactionCheck',
  new mongoose.Schema({ label: String })
);

async function run() {
  await connectDatabase();
  await Check.createCollection();
  await Check.deleteMany({});

  // Test 1: a transaction that completes should keep its data.
  const session1 = await mongoose.startSession();
  try {
    await session1.withTransaction(async () => {
      await Check.create([{ label: 'committed' }], { session: session1 });
    });
  } finally {
    await session1.endSession();
  }

  // Test 2: a transaction that fails should leave no data behind.
  const session2 = await mongoose.startSession();
  try {
    await session2.withTransaction(async () => {
      await Check.create([{ label: 'should-roll-back' }], { session: session2 });
      throw new Error('Deliberate failure to test rollback');
    });
  } catch (error) {
    console.log('Expected error:', error.message);
  } finally {
    await session2.endSession();
  }

  const labels = (await Check.find().lean()).map((doc) => doc.label);
  console.log('Documents found:', labels);

  const passed = labels.length === 1 && labels[0] === 'committed';
  console.log(passed ? 'PASS' : 'FAIL');

  await Check.collection.drop();
  await disconnectDatabase();
  process.exit(passed ? 0 : 1);
}

run().catch((error) => {
  console.error('Test crashed:', error);
  process.exit(1);
});