const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const mongoose = require('mongoose');
const { EJSON } = require('bson');

if (fs.existsSync('.env')) {
  process.loadEnvFile('.env');
}

const archivePath = path.resolve(
  process.argv[2] || 'ilmara-database-backup-2026-12-03.zip',
);
const replaceExisting = process.argv.includes('--replace');
const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/ilmara';
let extractionDirectory;

function extractArchive() {
  if (!fs.existsSync(archivePath)) {
    throw new Error(`Seed archive does not exist: ${archivePath}`);
  }

  extractionDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'ilmara-seed-'));
  try {
    execFileSync('tar', ['-xf', archivePath, '-C', extractionDirectory], {
      stdio: 'inherit',
    });
  } catch (error) {
    throw new Error(
      `Could not extract ${archivePath}. Install a system tar utility or extract the ZIP manually. ${error.message}`,
    );
  }
  return extractionDirectory;
}

async function seedDatabase() {
  const inputDirectory = extractArchive();
  const manifestPath = path.join(inputDirectory, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  await mongoose.connect(mongoUri);
  const database = mongoose.connection.db;

  if (replaceExisting) {
    console.warn('Replacing documents in the collections listed by the seed archive.');
  } else {
    console.warn('Adding only missing documents. Existing documents are preserved.');
  }

  for (const collectionInfo of manifest.collections) {
    const filePath = path.join(inputDirectory, collectionInfo.filename);
    const documents = EJSON.parse(fs.readFileSync(filePath, 'utf8'));
    const collection = database.collection(collectionInfo.name);

    if (replaceExisting) {
      await collection.deleteMany({});
      if (documents.length) {
        await collection.insertMany(documents);
      }
      console.log(`${collectionInfo.name}: replaced with ${documents.length} documents`);
      continue;
    }

    let inserted = 0;
    for (const document of documents) {
      const result = await collection.updateOne(
        { _id: document._id },
        { $setOnInsert: document },
        { upsert: true },
      );
      inserted += result.upsertedCount;
    }
    console.log(
      `${collectionInfo.name}: ${inserted} inserted, ${documents.length - inserted} already present`,
    );
  }
}

seedDatabase()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
    if (extractionDirectory && fs.existsSync(extractionDirectory)) {
      fs.rmSync(extractionDirectory, { recursive: true, force: true });
    }
  });
