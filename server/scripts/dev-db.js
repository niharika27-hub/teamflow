// Convenience for machines without MongoDB or Docker: starts a local mongod on 127.0.0.1:27017
// with data persisted in server/.dev-db. Development only (needs the mongodb-memory-server dev dependency).
import { MongoMemoryServer } from 'mongodb-memory-server';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const dbPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.dev-db');
fs.mkdirSync(dbPath, { recursive: true });

const mongod = await MongoMemoryServer.create({ instance: { port: 27017, dbPath, storageEngine: 'wiredTiger' } });
console.log(`MongoDB dev server running: ${mongod.getUri()}teamflow`);
console.log('Press Ctrl+C to stop.');

const stop = async () => { await mongod.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
