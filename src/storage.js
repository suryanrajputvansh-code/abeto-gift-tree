const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

class JsonFileStorage {
  constructor(filePath) {
    this.filePath = filePath;
    this.writeQueue = Promise.resolve();
    this.mode = 'json-file';
  }

  async init() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      await fs.access(this.filePath);
    } catch {
      await fs.writeFile(this.filePath, '[]\n', 'utf8');
    }
  }

  async _readAll() {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async _writeAll(records) {
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(records, null, 2) + '\n', 'utf8');
    await fs.rename(tmpPath, this.filePath);
  }

  async listAll() {
    const records = await this._readAll();
    return [...records].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  async addGift(entry) {
    const record = {
      id: crypto.randomUUID(),
      sender: entry.sender,
      message: entry.message,
      box: entry.box,
      boxSummary: entry.boxSummary,
      createdAt: new Date().toISOString()
    };

    const run = this.writeQueue.then(async () => {
      const records = await this._readAll();
      records.push(record);
      await this._writeAll(records);
      return record;
    });

    this.writeQueue = run.catch(() => {});
    return run;
  }

  async deleteGift(id) {
    const run = this.writeQueue.then(async () => {
      const records = await this._readAll();
      const next = records.filter((item) => item.id !== id);
      if (next.length === records.length) return false;
      await this._writeAll(next);
      return true;
    });

    this.writeQueue = run.catch(() => {});
    return run;
  }

  async close() {}
}

class MongoStorage {
  constructor(uri, dbName) {
    this.uri = uri;
    this.dbName = dbName;
    this.client = null;
    this.collection = null;
    this.mode = 'mongodb';
  }

  async init() {
    const { MongoClient } = require('mongodb');
    this.client = new MongoClient(this.uri);
    await this.client.connect();
    const db = this.client.db(this.dbName);
    this.collection = db.collection('gifts');
    await this.collection.createIndex({ createdAt: -1 });
  }

  async listAll() {
    const docs = await this.collection
      .find({}, { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .toArray();
    return docs;
  }

  async addGift(entry) {
    const record = {
      id: crypto.randomUUID(),
      sender: entry.sender,
      message: entry.message,
      box: entry.box,
      boxSummary: entry.boxSummary,
      createdAt: new Date().toISOString()
    };
    await this.collection.insertOne({ ...record });
    return record;
  }

  async deleteGift(id) {
    const result = await this.collection.deleteOne({ id });
    return result.deletedCount > 0;
  }

  async close() {
    if (this.client) {
      await this.client.close();
    }
  }
}

async function createStorage(config) {
  if (config.mongodbUri) {
    const mongo = new MongoStorage(config.mongodbUri, config.mongodbDbName);
    await mongo.init();
    return mongo;
  }
  const json = new JsonFileStorage(config.dataFilePath);
  await json.init();
  return json;
}

module.exports = {
  JsonFileStorage,
  MongoStorage,
  createStorage
};
