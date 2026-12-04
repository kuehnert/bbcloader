const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const validator = require('validator');
const db = require('../db/sqlite');

const TOKEN_LIFETIME = process.env.TOKEN_LIFETIME || '30d';

// Never send the password hash to the client
const toJSON = (row) => row && ({ _id: String(row.id), id: String(row.id), name: row.name, email: row.email });

const validate = ({ email, password }) => {
  if (email !== undefined && !validator.isEmail(email)) {
    throw new Error('E-Mail is invalid');
  }
  if (password !== undefined) {
    if (password.length < 12) throw new Error('Password must be at least 12 characters long');
    if (password.toLowerCase().includes('password')) throw new Error('Password too simple!');
  }
};

const User = {
  toJSON,

  findAll() {
    return db.prepare('SELECT * FROM users').all().map(toJSON);
  },

  findById(id) {
    return toJSON(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
  },

  create({ name, email, password }) {
    email = email.trim().toLowerCase();
    validate({ email, password });
    const hash = bcrypt.hashSync(password.trim(), 10);
    const info = db.prepare('INSERT INTO users (name, email, password) VALUES (?, ?, ?)').run(name.trim(), email, hash);
    return this.findById(info.lastInsertRowid);
  },

  update(id, { name, email, password }) {
    if (email !== undefined) email = email.trim().toLowerCase();
    validate({ email, password });
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!user) return null;
    db.prepare('UPDATE users SET name = ?, email = ?, password = ? WHERE id = ?').run(
      name !== undefined ? name.trim() : user.name,
      email !== undefined ? email : user.email,
      password !== undefined ? bcrypt.hashSync(password.trim(), 10) : user.password,
      id,
    );
    return this.findById(id);
  },

  findByCredentials(email, password) {
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim().toLowerCase());
    if (!user || !bcrypt.compareSync(String(password || ''), user.password)) {
      throw new Error('Unable to login');
    }
    return toJSON(user);
  },

  generateAuthToken(user) {
    const token = jwt.sign({ _id: user._id }, process.env.TOKEN_SECRET, { expiresIn: TOKEN_LIFETIME });
    db.prepare('INSERT INTO tokens (token, user_id) VALUES (?, ?)').run(token, user._id);
    return token;
  },

  findByToken(userId, token) {
    const row = db.prepare(
      'SELECT u.* FROM users u JOIN tokens t ON t.user_id = u.id WHERE u.id = ? AND t.token = ?',
    ).get(userId, token);
    return toJSON(row);
  },

  removeToken(token) {
    db.prepare('DELETE FROM tokens WHERE token = ?').run(token);
  },
};

// Make sure an admin account exists (credentials from the environment)
const ensureAdmin = () => {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (count > 0) return;

  const { ADMIN_NAME = 'admin', ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    console.error('No users in database and ADMIN_EMAIL / ADMIN_PASSWORD not set. Exiting.');
    process.exit(1);
  }

  try {
    User.create({ name: ADMIN_NAME, email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    console.log(`Admin user ${ADMIN_EMAIL} created.`);
  } catch (error) {
    console.error('Error creating admin user, exiting:', error.message);
    process.exit(1);
  }
};

ensureAdmin();

module.exports = User;
