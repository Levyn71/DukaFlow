import { prisma } from '../config/prisma.js';
import type { Prisma } from '../generated/prisma/client.js';
import { AppError } from '../utils/AppError.js';
import { buildMeta, skipTake } from '../utils/pagination.js';
import { serializeUser } from '../utils/serializers.js';
import type { CreateUserInput, ListUsersQuery, UpdateUserInput } from '../validators/user.js';
import { hashPassword } from './authService.js';

export async function listUsers(query: ListUsersQuery) {
  const where: Prisma.UserWhereInput = {};
  if (query.role) where.role = query.role;
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { email: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
      ...skipTake(query),
    }),
    prisma.user.count({ where }),
  ]);

  return { items: rows.map(serializeUser), meta: buildMeta(query, total) };
}

export async function createUser(input: CreateUserInput) {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existing) {
    throw AppError.conflict('EMAIL_IN_USE', 'An account with this email already exists');
  }

  const passwordHash = await hashPassword(input.password);
  const user = await prisma.user.create({
    data: { name: input.name, email: input.email, passwordHash, role: input.role },
  });
  return serializeUser(user);
}

async function assertNotLastAdmin(userId: string, message: string) {
  const remaining = await prisma.user.count({
    where: { role: 'ADMIN', isActive: true, id: { not: userId } },
  });
  if (remaining === 0) {
    throw AppError.conflict('LAST_ADMIN', message);
  }
}

export async function updateUser(id: string, input: UpdateUserInput, actorId: string) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw AppError.notFound('User not found');

  if (id === actorId && input.role && input.role !== user.role) {
    throw new AppError(400, 'INVALID_OPERATION', 'You cannot change your own role');
  }
  if (id === actorId && input.isActive === false) {
    throw new AppError(400, 'INVALID_OPERATION', 'You cannot deactivate your own account');
  }
  if (user.role === 'ADMIN' && (input.role === 'STAFF' || input.isActive === false)) {
    await assertNotLastAdmin(id, 'At least one active administrator is required');
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.role !== undefined ? { role: input.role } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });
  return serializeUser(updated);
}

/** Deactivate instead of delete: movements must resolve. */
export async function deleteUser(id: string, actorId: string) {
  if (id === actorId) {
    throw new AppError(400, 'INVALID_OPERATION', 'You cannot delete your own account');
  }

  const user = await prisma.user.findUnique({
    where: { id },
    include: { _count: { select: { movements: true } } },
  });
  if (!user) throw AppError.notFound('User not found');

  if (user.role === 'ADMIN' && user.isActive) {
    await assertNotLastAdmin(id, 'At least one active administrator is required');
  }

  if (user._count.movements > 0) {
    await prisma.user.update({ where: { id }, data: { isActive: false } });
    return {
      id,
      deleted: false,
      deactivated: true,
      message:
        'This user recorded stock movements, so the account was deactivated instead of deleted.',
    };
  }

  await prisma.user.delete({ where: { id } });
  return { id, deleted: true, deactivated: false };
}
