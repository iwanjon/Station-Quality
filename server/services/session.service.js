// Login sessions. A token is accepted only while its session exists here, so logging out, disabling
// or deleting an account takes effect at once.
//
// One row per session in `refresh_tokens`. The row holds a hash of the session id, so reading the
// database does not reveal a usable value.
import { createHash, randomUUID } from 'crypto';
import { Op } from 'sequelize';
import { RefreshToken, User, Role } from '../models/index.js';
import { SESSION_HOURS } from '../config/env.js';

const hash = (sessionId) => createHash('sha256').update(sessionId).digest('hex');

/** Starts a session and returns its id. Also removes the user's expired sessions. */
export async function createSession(userId) {
  await RefreshToken.destroy({ where: { user_id: userId, expires_at: { [Op.lte]: new Date() } } });

  const sessionId = randomUUID();
  await RefreshToken.create({
    user_id: userId,
    token: hash(sessionId),
    expires_at: new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000),
  });
  return sessionId;
}

/**
 * The signed-in user of a live session as `{ userId, roleId, roleName }`, read from the database so
 * that role changes apply immediately. Null when the session ended or expired, or the account is
 * disabled or gone.
 */
export async function findSessionUser(sessionId, userId) {
  if (typeof sessionId !== 'string' || !sessionId) return null;

  const session = await RefreshToken.findOne({
    attributes: ['token_id'],
    where: { token: hash(sessionId), user_id: userId ?? null, expires_at: { [Op.gt]: new Date() } },
    include: [{
      model: User,
      as: 'user',
      attributes: ['user_id', 'role_id'],
      where: { is_active: 1 },
      required: true,
      include: [{ model: Role, as: 'role', attributes: ['role_name'] }],
    }],
    raw: true,
    nest: true,
  });
  if (!session) return null;

  const { user } = session;
  return { userId: user.user_id, roleId: user.role_id, roleName: user.role.role_name };
}

export const endSession = (sessionId) => RefreshToken.destroy({ where: { token: hash(sessionId) } });
