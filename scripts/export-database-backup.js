const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const { EJSON } = require('bson');

if (fs.existsSync('.env')) {
  process.loadEnvFile('.env');
}

const outputDirectory = path.resolve(process.argv[2] || 'database-backup');
const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/ilmara';

async function exportDatabase() {
  await mongoose.connect(mongoUri);
  const database = mongoose.connection.db;
  const collections = await database.listCollections({}, { nameOnly: true }).toArray();

  fs.mkdirSync(outputDirectory, { recursive: true });
  const manifest = {
    database: database.databaseName,
    source: mongoUri.replace(/:\/\/([^@/]+)@/, '://[credentials-redacted]@'),
    exportedAt: new Date().toISOString(),
    collections: [],
  };

  for (const { name } of collections) {
    const documents = await database.collection(name).find({}).toArray();
    const filename = `${name}.json`;
    fs.writeFileSync(
      path.join(outputDirectory, filename),
      EJSON.stringify(documents, null, 2),
      'utf8',
    );
    manifest.collections.push({ name, filename, documents: documents.length });
  }

  fs.writeFileSync(
    path.join(outputDirectory, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8',
  );
  console.log(`Exported ${manifest.collections.length} collections to ${outputDirectory}`);
  console.table(manifest.collections);
}

exportDatabase()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
