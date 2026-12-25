const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

function buildRecord(entry, defaultRecipientId, defaultRecipientName) {
  return {
    id: crypto.randomUUID(),
    recipientId: entry.recipientId || defaultRecipientId,
    recipientName: entry.recipientName || defaultRecipientName,
    sender: entry.sender,
    email: entry.email || null,
    phone: entry.phone || null,
    message: entry.message,
    box: entry.box,
    boxSummary: entry.boxSummary,
    createdAt: new Date().toISOString(),
    deletedAt: null
  };
}

class JsonFileStorage {
  constructor(filePath, recipientId = 'vansh-suryan', recipientName = 'Vansh Suryan') {
    this.filePath = filePath;
    this.backupFilePath = path.join(path.dirname(filePath), 'messages.backup.json');
    this.walFilePath = path.join(path.dirname(filePath), 'messages.wal.ndjson');
    this.recipientId = recipientId;
    this.recipientName = recipientName;
    this.writeQueue = Promise.resolve();
    this.mode = 'json-file';
  }

  async init() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    let primaryExists = true;
    try {
      await fs.access(this.filePath);
    } catch {
      primaryExists = false;
    }

    if (!primaryExists) {
      const recovered = await this._recoverFromBackupOrWal();
      await this._writeAllAtomic(recovered);
      return;
    }

    // Verify existing file parses cleanly; if corrupted, attempt automatic recovery before refusing
    try {
      const current = await this._readAllStrict();
      if (current.length === 0) {
        const walRecords = await this._readWalRecords();
        if (walRecords.length > 0) {
          await this._writeAllAtomic(walRecords);
        }
      }
    } catch (err) {
      const recovered = await this._recoverFromBackupOrWal();
      if (recovered.length > 0) {
        await this._writeAllAtomic(recovered);
      } else {
        throw err;
      }
    }
  }

  async _readWalRecords() {
    try {
      const raw = await fs.readFile(this.walFilePath, 'utf8');
      const map = new Map();
      for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const event = JSON.parse(trimmed);
          if (event && event.op === 'add' && event.record?.id) {
            map.set(event.record.id, event.record);
          } else if (event && event.op === 'delete' && event.id && map.has(event.id)) {
            map.set(event.id, { ...map.get(event.id), deletedAt: event.deletedAt });
          } else if (event && event.op === 'restore' && event.id && map.has(event.id)) {
            map.set(event.id, { ...map.get(event.id), deletedAt: null });
          }
        } catch {
          // Skip partial line at end of WAL
        }
      }
      return Array.from(map.values());
    } catch {
      return [];
    }
  }

  async _recoverFromBackupOrWal() {
    try {
      const rawBackup = await fs.readFile(this.backupFilePath, 'utf8');
      const parsed = JSON.parse(rawBackup);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {}
    return this._readWalRecords();
  }

  async _readAllStrict() {
    let raw;
    try {
      raw = await fs.readFile(this.filePath, 'utf8');
    } catch (err) {
      if (err && err.code === 'ENOENT') return [];
      throw new Error(`Storage read failed: ${err.message}`);
    }

    if (!raw.trim()) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error('Storage file is corrupted (expected JSON array).');
    }
    return parsed;
  }

  async _writeAllAtomic(records) {
    // Preserve previous valid snapshot as backup before writing new state
    try {
      const existing = await fs.readFile(this.filePath, 'utf8');
      if (existing.trim()) {
        await fs.writeFile(this.backupFilePath, existing, 'utf8');
      }
    } catch {}

    const payload = JSON.stringify(records, null, 2) + '\n';
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, payload, 'utf8');
    try {
      await fs.rename(tmpPath, this.filePath);
    } catch {
      // Fallback for Windows file-lock contention during rename
      await fs.writeFile(this.filePath, payload, 'utf8');
      await fs.unlink(tmpPath).catch(() => {});
    }
  }

  async _appendWal(event) {
    await fs.appendFile(this.walFilePath, JSON.stringify(event) + '\n', 'utf8');
  }

  _belongsToRecipient(record) {
    return !record.recipientId || record.recipientId === this.recipientId;
  }

  async listAll() {
    const records = await this._readAllStrict();
    return records
      .filter((r) => this._belongsToRecipient(r) && !r.deletedAt)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  async listDeleted() {
    const records = await this._readAllStrict();
    return records
      .filter((r) => this._belongsToRecipient(r) && Boolean(r.deletedAt))
      .sort((a, b) => new Date(b.deletedAt) - new Date(a.deletedAt));
  }

  async addGift(entry) {
    const record = buildRecord(entry, this.recipientId, this.recipientName);

    const run = this.writeQueue.then(async () => {
      const records = await this._readAllStrict();
      records.push(record);
      await this._writeAllAtomic(records);
      await this._appendWal({ op: 'add', record });
      return record;
    });

    this.writeQueue = run.catch(() => {});
    return run;
  }

  async deleteGift(id) {
    const run = this.writeQueue.then(async () => {
      const records = await this._readAllStrict();
      let found = false;
      const deletedAt = new Date().toISOString();
      const next = records.map((item) => {
        if (item.id === id && this._belongsToRecipient(item) && !item.deletedAt) {
          found = true;
          return { ...item, deletedAt };
        }
        return item;
      });
      if (!found) return false;
      await this._writeAllAtomic(next);
      await this._appendWal({ op: 'delete', id, deletedAt });
      return true;
    });

    this.writeQueue = run.catch(() => {});
    return run;
  }

  async restoreGift(id) {
    const run = this.writeQueue.then(async () => {
      const records = await this._readAllStrict();
      let restoredRecord = null;
      const next = records.map((item) => {
        if (item.id === id && this._belongsToRecipient(item) && item.deletedAt) {
          restoredRecord = { ...item, deletedAt: null };
          return restoredRecord;
        }
        return item;
      });
      if (!restoredRecord) return null;
      await this._writeAllAtomic(next);
      await this._appendWal({ op: 'restore', id });
      return restoredRecord;
    });

    this.writeQueue = run.catch(() => {});
    return run;
  }

  async close() {}
}

class MongoStorage {
  constructor(uri, dbName, recipientId = 'vansh-suryan', recipientName = 'Vansh Suryan') {
    this.uri = uri;
    this.dbName = dbName;
    this.recipientId = recipientId;
    this.recipientName = recipientName;
    this.client = null;
    this.collection = null;
    this.mode = 'mongodb';
  }

  async init() {
    const { MongoClient } = require('mongodb');
    this.client = new MongoClient(this.uri, {
      serverSelectionTimeoutMS: 8000
    });
    await this.client.connect();
    const db = this.client.db(this.dbName);
    this.collection = db.collection('gifts');
    await this.collection.createIndex({ recipientId: 1, deletedAt: 1, createdAt: -1 });
    await this.collection.createIndex({ id: 1 }, { unique: true });
  }

  _recipientFilter() {
    return {
      $or: [{ recipientId: this.recipientId }, { recipientId: { $exists: false } }]
    };
  }

  async listAll() {
    return this.collection
      .find(
        {
          $and: [
            this._recipientFilter(),
            { $or: [{ deletedAt: null }, { deletedAt: { $exists: false } }] }
          ]
        },
        { projection: { _id: 0 } }
      )
      .sort({ createdAt: -1 })
      .toArray();
  }

  async listDeleted() {
    return this.collection
      .find(
        {
          $and: [this._recipientFilter(), { deletedAt: { $type: 'string' } }]
        },
        { projection: { _id: 0 } }
      )
      .sort({ deletedAt: -1 })
      .toArray();
  }

  async addGift(entry) {
    const record = buildRecord(entry, this.recipientId, this.recipientName);
    await this.collection.insertOne({ ...record });
    return record;
  }

  async deleteGift(id) {
    const deletedAt = new Date().toISOString();
    const result = await this.collection.updateOne(
      {
        id,
        $and: [
          this._recipientFilter(),
          { $or: [{ deletedAt: null }, { deletedAt: { $exists: false } }] }
        ]
      },
      { $set: { deletedAt } }
    );
    return result.matchedCount > 0;
  }

  async restoreGift(id) {
    const result = await this.collection.findOneAndUpdate(
      {
        id,
        $and: [this._recipientFilter(), { deletedAt: { $type: 'string' } }]
      },
      { $set: { deletedAt: null } },
      { returnDocument: 'after', projection: { _id: 0 } }
    );
    return result || null;
  }

  async close() {
    if (this.client) {
      await this.client.close();
    }
  }
}

async function createStorage(config) {
  if (config.mongodbUri) {
    const mongo = new MongoStorage(
      config.mongodbUri,
      config.mongodbDbName,
      config.recipientId,
      config.recipientName
    );
    await mongo.init();
    return mongo;
  }
  const json = new JsonFileStorage(config.dataFilePath, config.recipientId, config.recipientName);
  await json.init();
  return json;
}

module.exports = {
  JsonFileStorage,
  MongoStorage,
  createStorage
};
