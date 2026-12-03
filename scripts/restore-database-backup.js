const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const { EJSON } = require('bson');

if (fs.existsSync('.env')) {
  process.loadEnvFile('.env');
}

const inputDirectory = path.resolve(process.argv[2] || 'database-backup');
const replaceExisting = process.argv.includes('--replace');
const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/ilmara';

async function restoreDatabase() {
  if (!fs.existsSync(inputDirectory)) {
    throw new Error(`Backup directory does not exist: ${inputDirectory}`);
  }

  const manifestPath = path.join(inputDirectory, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error('manifest.json was not found in the backup directory.');
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  await mongoose.connect(mongoUri);
  const database = mongoose.connection.db;

  if (replaceExisting) {
    console.warn('Replacing existing documents in the selected collections.');
  } else {
    console.warn('Appending documents. Use --replace to clear existing collections first.');
  }

  for (const collectionInfo of manifest.collections) {
    const filePath = path.join(inputDirectory, collectionInfo.filename);
    const documents = EJSON.parse(fs.readFileSync(filePath, 'utf8'));
    const collection = database.collection(collectionInfo.name);

    if (replaceExisting) {
      await collection.deleteMany({});
    }
    if (documents.length) {
      await collection.insertMany(documents);
    }
    console.log(`${collectionInfo.name}: restored ${documents.length} documents`);
  }
}

restoreDatabase()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
