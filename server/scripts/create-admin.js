// Creates an administrator, or promotes an existing user. Run on the server itself:
//
//   npm run admin:create -- <username>             promote an existing user
//   npm run admin:create -- <username> <email>     create a new one; set ADMIN_PASSWORD first
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { sequelize, Role, User } from '../models/index.js';
import { isValidEmail } from '../utils/validators.js';

const ADMIN_ROLE = 'administrator';
const MIN_PASSWORD_LENGTH = 12;

async function createAdmin([username, email]) {
  if (!username) throw new Error('Usage: npm run admin:create -- <username> [email]');

  const role = await Role.findOne({ attributes: ['role_id'], where: { role_name: ADMIN_ROLE }, raw: true });
  if (!role) throw new Error(`Role "${ADMIN_ROLE}" does not exist. Run the seeders first.`);

  const user = await User.findOne({ attributes: ['user_id'], where: { username }, raw: true });
  if (user) {
    await User.update({ role_id: role.role_id }, { where: { user_id: user.user_id } });
    return `User "${username}" is now an administrator. Log in again to get a new session.`;
  }

  const password = process.env.ADMIN_PASSWORD ?? '';
  if (!email || !isValidEmail(email)) throw new Error('A new user needs a valid e-mail address.');
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Set ADMIN_PASSWORD to at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  await User.create({
    username,
    email,
    password_hash: await bcrypt.hash(password, 10),
    role_id: role.role_id,
  });
  return `Administrator "${username}" created.`;
}

try {
  console.log(await createAdmin(process.argv.slice(2)));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
