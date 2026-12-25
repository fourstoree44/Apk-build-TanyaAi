import { DatabaseSync } from 'node:sqlite';

export const DEFAULT_TITLE = 'Percakapan baru';

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS usage (
      user_id INTEGER NOT NULL,
      day TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, day)
    );
    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'umum',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_convo_user ON conversations(user_id, updated_at);
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_msg_convo ON messages(conversation_id, id);
  `);

  const q = {
    findUser: db.prepare('SELECT id, username, password_hash FROM users WHERE username = ?'),
    insertUser: db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?) RETURNING id'),
    bump: db.prepare(
      `INSERT INTO usage (user_id, day, count) VALUES (?, ?, 1)
       ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1 RETURNING count`
    ),
    refund: db.prepare('UPDATE usage SET count = MAX(count - 1, 0) WHERE user_id = ? AND day = ?'),
    usage: db.prepare('SELECT count FROM usage WHERE user_id = ? AND day = ?'),

    listConvos: db.prepare(
      `SELECT id, title, mode, updated_at FROM conversations
       WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT 200`
    ),
    countConvos: db.prepare('SELECT COUNT(*) AS n FROM conversations WHERE user_id = ?'),
    createConvo: db.prepare(
      'INSERT INTO conversations (user_id, title, mode) VALUES (?, ?, ?) RETURNING id, title, mode, updated_at'
    ),
    getConvo: db.prepare('SELECT id, title, mode, updated_at FROM conversations WHERE id = ? AND user_id = ?'),
    setTitle: db.prepare('UPDATE conversations SET title = ? WHERE id = ? AND user_id = ?'),
    setMode: db.prepare('UPDATE conversations SET mode = ? WHERE id = ? AND user_id = ?'),
    touch: db.prepare('UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?'),
    deleteConvo: db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?'),

    messages: db.prepare('SELECT id, role, content FROM messages WHERE conversation_id = ? ORDER BY id ASC'),
    lastMessages: db.prepare(
      `SELECT id, role, content FROM (
         SELECT id, role, content FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?
       ) ORDER BY id ASC`
    ),
    addMessage: db.prepare('INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?) RETURNING id'),
    deleteMessage: db.prepare('DELETE FROM messages WHERE id = ? AND conversation_id = ?'),
  };

  return {
    findUser: (name) => q.findUser.get(name),
    insertUser: (name, hash) => q.insertUser.get(name, hash).id,

    bumpUsage: (uid, day) => q.bump.get(uid, day).count,
    refundUsage: (uid, day) => void q.refund.run(uid, day),
    usageCount: (uid, day) => q.usage.get(uid, day)?.count ?? 0,

    listConvos: (uid) => q.listConvos.all(uid),
    countConvos: (uid) => q.countConvos.get(uid).n,
    createConvo: (uid, mode, title = DEFAULT_TITLE) => q.createConvo.get(uid, title, mode),
    getConvo: (id, uid) => q.getConvo.get(id, uid),
    setTitle: (id, uid, title) => void q.setTitle.run(title, id, uid),
    setMode: (id, uid, mode) => void q.setMode.run(mode, id, uid),
    touch: (id) => void q.touch.run(id),
    deleteConvo: (id, uid) => void q.deleteConvo.run(id, uid),

    messages: (cid) => q.messages.all(cid),
    lastMessages: (cid, n) => q.lastMessages.all(cid, n),
    addMessage: (cid, role, content) => q.addMessage.get(cid, role, content).id,
    deleteMessage: (id, cid) => void q.deleteMessage.run(id, cid),
  };
}
