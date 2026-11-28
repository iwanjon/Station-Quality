import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import pool from '../config/database.js';
import { JWT_SECRET, SESSION_HOURS } from '../config/env.js';
import { isValidEmail, isValidPassword } from '../utils/validators.js';
import { sendFailure } from '../utils/response.js';

const SALT_ROUNDS = 10;
const DEFAULT_ROLE_ID = 2; // "staff" in the seed data

// SECURITY: `secure` is off, so the cookie also travels over plain HTTP (finding S7).
const COOKIE_OPTIONS = { httpOnly: true, sameSite: 'lax', secure: false };

const hashPassword = (password) => bcrypt.hash(password, SALT_ROUNDS);

const serverError = (res, label, error) => {
  console.error(`${label}:`, error);
  return sendFailure(res, 500, 'Internal server error');
};

/** Returns why the e-mail or password is unacceptable, or null. */
const credentialProblem = ({ email, password }) => {
  if (!isValidEmail(email)) return 'invalid email format';
  if (!isValidPassword(password)) return 'password minimum 4 chars';
  return null;
};

export const register = async (req, res) => {
  try {
    const { username, email, password } = req.body;
    if (!username || !email || !password) return sendFailure(res, 400, 'All fields are required');

    const problem = credentialProblem({ email, password });
    if (problem) return sendFailure(res, 400, problem);

    const [existing] = await pool.query('SELECT * FROM users WHERE email = ? OR username = ?', [email, username]);
    if (existing.length > 0) return sendFailure(res, 409, 'Email or Username already in use');

    const [result] = await pool.query(
      'INSERT INTO users (username, email, password_hash, role_id) VALUES (?, ?, ?, ?)',
      [username, email, await hashPassword(password), DEFAULT_ROLE_ID]
    );

    res.status(201).json({ success: true, message: 'User registered successfully', data: { userId: result.insertId } });
  } catch (error) {
    serverError(res, 'Registration Error', error);
  }
};

/** Returns the first validation problem of a bulk registration payload, or null. */
const bulkProblem = (users) => {
  for (const [index, user] of users.entries()) {
    const { username, email, password, upt_id } = user;
    const row = `Row ${index + 1}`;
    if (!username || !email || !password || !upt_id) {
      return `${row}: All fields (username, email, password, upt_id) are required`;
    }
    const problem = credentialProblem(user);
    if (problem) return `${row}: ${problem}`;
  }

  const isUnique = (key) => new Set(users.map((user) => user[key])).size === users.length;
  if (!isUnique('email') || !isUnique('username')) {
    return 'Duplicate email or username found within the provided data list';
  }
  return null;
};

export const registerBulk = async (req, res) => {
  try {
    const users = req.body;
    if (!Array.isArray(users) || users.length === 0) {
      return sendFailure(res, 400, 'Input must be a non-empty array of user objects');
    }

    const problem = bulkProblem(users);
    if (problem) return sendFailure(res, 400, problem);

    const [conflicts] = await pool.query(
      'SELECT email, username FROM users WHERE email IN (?) OR username IN (?)',
      [users.map((user) => user.email), users.map((user) => user.username)]
    );
    if (conflicts.length > 0) {
      return sendFailure(res, 409, 'One or more emails or usernames are already in use in the database', { conflicts });
    }

    const rows = await Promise.all(users.map(async (user) => [
      user.username, user.email, await hashPassword(user.password), DEFAULT_ROLE_ID, user.upt_id,
    ]));
    const [result] = await pool.query(
      'INSERT INTO users (username, email, password_hash, role_id, upt_id) VALUES ?',
      [rows]
    );

    res.status(201).json({ success: true, message: `${result.affectedRows} users registered successfully` });
  } catch (error) {
    serverError(res, 'Bulk Registration Error', error);
  }
};

/** `identifier` may be the e-mail or the username. The token is only ever sent as a cookie. */
export const login = async (req, res) => {
  try {
    const { identifier, password } = req.body;
    // Strings only: an object here would be expanded into SQL.
    if (!identifier || !password || typeof identifier !== 'string' || typeof password !== 'string') {
      return sendFailure(res, 400, 'username/email and password are required');
    }

    const [users] = await pool.query(
      'SELECT * FROM users WHERE (email = ? OR username = ?) AND is_active = 1',
      [identifier, identifier]
    );
    const user = users[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return sendFailure(res, 401, 'Invalid credentials');
    }

    const token = jwt.sign({ userId: user.user_id, roleId: user.role_id }, JWT_SECRET, {
      expiresIn: `${SESSION_HOURS}h`,
    });
    res.cookie('token', token, { ...COOKIE_OPTIONS, maxAge: SESSION_HOURS * 60 * 60 * 1000 });
    res.json({
      success: true,
      message: 'Login successful',
      user: { id: user.user_id, username: user.username, email: user.email, role_id: user.role_id },
    });
  } catch (error) {
    serverError(res, 'Login Error', error);
  }
};

export const logout = (req, res) => {
  res.clearCookie('token', COOKIE_OPTIONS);
  res.status(200).json({ success: true, message: 'Logout successful' });
};
