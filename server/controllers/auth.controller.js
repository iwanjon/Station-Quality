import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { Op } from 'sequelize';
import { User } from '../models/index.js';
import { JWT_SECRET, SESSION_HOURS } from '../config/env.js';
import { DEFAULT_ROLE_ID } from '../config/roles.js';
import { createSession, endSession } from '../services/session.service.js';
import { isScalar, isValidEmail, isValidPassword } from '../utils/validators.js';
import { sendFailure } from '../utils/response.js';

const SALT_ROUNDS = 10;

// SECURITY: `secure` is off, so the cookie also travels over plain HTTP (finding S7).
const COOKIE_OPTIONS = { httpOnly: true, sameSite: 'lax', secure: false };

const hashPassword = (password) => bcrypt.hash(password, SALT_ROUNDS);

const serverError = (res, label, error) => {
  console.error(`${label}:`, error);
  return sendFailure(res, 500, 'Internal server error');
};

/** Returns why the e-mail or password is unacceptable, or null. */
const credentialProblem = ({ username, email, password }) => {
  if (!isScalar(username) || !isScalar(email)) return 'username and email must be text';
  if (!isValidEmail(email)) return 'invalid email format';
  if (!isValidPassword(password)) return 'password minimum 4 chars';
  return null;
};

export const register = async (req, res) => {
  try {
    const { username, email, password } = req.body;
    if (!username || !email || !password) return sendFailure(res, 400, 'All fields are required');

    const problem = credentialProblem({ username, email, password });
    if (problem) return sendFailure(res, 400, problem);

    const existing = await User.findOne({
      attributes: ['user_id'],
      where: { [Op.or]: [{ email }, { username }] },
      raw: true,
    });
    if (existing) return sendFailure(res, 409, 'Email or Username already in use');

    const user = await User.create({
      username,
      email,
      password_hash: await hashPassword(password),
      role_id: DEFAULT_ROLE_ID,
    });

    res.status(201).json({ success: true, message: 'User registered successfully', data: { userId: user.user_id } });
  } catch (error) {
    serverError(res, 'Registration Error', error);
  }
};

/** Returns the first validation problem of a bulk registration payload, or null. */
const bulkProblem = (users) => {
  for (const [index, user] of users.entries()) {
    const { username, email, password, upt_id } = user ?? {};
    const row = `Row ${index + 1}`;
    if (!username || !email || !password || !upt_id || !isScalar(upt_id)) {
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

    const conflicts = await User.findAll({
      attributes: ['email', 'username'],
      where: {
        [Op.or]: [
          { email: users.map((user) => user.email) },
          { username: users.map((user) => user.username) },
        ],
      },
      raw: true,
    });
    if (conflicts.length > 0) {
      return sendFailure(res, 409, 'One or more emails or usernames are already in use in the database', { conflicts });
    }

    const rows = await Promise.all(users.map(async (user) => ({
      username: user.username,
      email: user.email,
      password_hash: await hashPassword(user.password),
      role_id: DEFAULT_ROLE_ID,
      upt_id: user.upt_id,
    })));
    const created = await User.bulkCreate(rows); // a single INSERT

    res.status(201).json({ success: true, message: `${created.length} users registered successfully` });
  } catch (error) {
    serverError(res, 'Bulk Registration Error', error);
  }
};

/** `identifier` may be the e-mail or the username. The token is only ever sent as a cookie. */
export const login = async (req, res) => {
  try {
    const { identifier, password } = req.body;
    // Strings only: arrays or objects would change the meaning of the condition.
    if (!identifier || !password || typeof identifier !== 'string' || typeof password !== 'string') {
      return sendFailure(res, 400, 'username/email and password are required');
    }

    const user = await User.findOne({
      where: { [Op.or]: [{ email: identifier }, { username: identifier }], is_active: 1 },
      raw: true,
    });
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return sendFailure(res, 401, 'Invalid credentials');
    }

    const sid = await createSession(user.user_id);
    const token = jwt.sign({ userId: user.user_id, sid }, JWT_SECRET, {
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

/** The session id in the request's token, if the token was issued by this server. */
const sessionOf = (req) => {
  try {
    return jwt.verify(req.cookies?.token, JWT_SECRET, { ignoreExpiration: true }).sid;
  } catch {
    return undefined;
  }
};

/** Ends the session on the server, so a copy of the token stops working too. */
export const logout = async (req, res) => {
  try {
    res.clearCookie('token', COOKIE_OPTIONS);
    const sid = sessionOf(req);
    if (sid) await endSession(sid);
    res.status(200).json({ success: true, message: 'Logout successful' });
  } catch (error) {
    serverError(res, 'Logout Error', error);
  }
};
