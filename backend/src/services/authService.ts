import bcrypt from 'bcryptjs';

import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { serializeUser } from '../utils/serializers.js';
import { signSessionToken } from '../utils/session.js';

const BCRYPT_ROUNDS = 12;

/** Same message for unknown email and bad password: no enumeration. */
export async function login(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  const passwordMatches = user ? await bcrypt.compare(password, user.passwordHash) : false;

  if (!user || !user.isActive || !passwordMatches) {
    throw AppError.unauthorized('Invalid email or password');
  }

  const token = signSessionToken({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  });

  return { token, user: serializeUser(user) };
}

export async function getProfile(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw AppError.notFound('User not found');
  return serializeUser(user);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}
