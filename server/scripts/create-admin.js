// Creates an administrator, or promotes an existing user. Run on the server itself:
//
//   npm run admin:create -- <username>             promote an existing user
//   npm run admin:create -- <username> <email>     create a new one; set ADMIN_PASSWORD first
import 'dotenv/config';
import bcrypt from 'bcrypt';
import pool from '../config/database.js';
import { isValidEmail } from '../utils/validators.js';

const ADMIN_ROLE = 'administrator';
const MIN_PASSWORD_LENGTH = 12;

async function createAdmin([username, email]) {
  if (!username) throw new Error('Usage: npm run admin:create -- <username> [email]');

  const [roles] = await pool.query('SELECT role_id FROM roles WHERE role_name = ?', [ADMIN_ROLE]);
  if (roles.length === 0) throw new Error(`Role "${ADMIN_ROLE}" does not exist. Run the seeders first.`);
  const roleId = roles[0].role_id;

  const [users] = await pool.query('SELECT user_id FROM users WHERE username = ?', [username]);
  if (users.length > 0) {
    await pool.query('UPDATE users SET role_id = ? WHERE user_id = ?', [roleId, users[0].user_id]);
    return `User "${username}" is now an administrator. Log in again to get a new session.`;
  }

  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!email || !isValidEmail(email)) throw new Error('A new user needs a valid e-mail address.');
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Set ADMIN_PASSWORD to at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  await pool.query(
    'INSERT INTO users (username, email, password_hash, role_id) VALUES (?, ?, ?, ?)',
    [username, email, await bcrypt.hash(password, 10), roleId]
  );
  return `Administrator "${username}" created.`;
}

try {
  console.log(await createAdmin(process.argv.slice(2)));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
