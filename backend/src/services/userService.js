const bcrypt = require('bcryptjs');
const prisma = require('../lib/prisma');
const { createHttpError } = require('../lib/validation');

const VALID_ROLES = [
  'ADMIN',
  'BUSINESS_OWNER',
  'SALES_USER',
  'PURCHASE_USER',
  'MANUFACTURING_USER',
  'INVENTORY_MANAGER',
  'PRODUCT_MANAGER',
];

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
};

const getAllUsers = async () => {
  return prisma.user.findMany({
    select: userSelect,
    orderBy: { createdAt: 'desc' },
  });
};

const getAssignees = async () => {
  return prisma.user.findMany({
    where: { isActive: true },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
    orderBy: { name: 'asc' },
  });
};

const createUser = async ({ name, email, password, role, isActive = true, actorId }) => {
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  const trimmedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

  if (!trimmedName || !trimmedEmail || !password) {
    throw createHttpError(400, 'Name, email, and password are required.');
  }
  if (String(password).length < 6) {
    throw createHttpError(400, 'Password must be at least 6 characters.');
  }
  if (!VALID_ROLES.includes(role)) {
    throw createHttpError(400, `Invalid role. Allowed: ${VALID_ROLES.join(', ')}`);
  }

  const existing = await prisma.user.findFirst({
    where: { email: { equals: trimmedEmail, mode: 'insensitive' } },
  });
  if (existing) {
    throw createHttpError(400, 'A user with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(String(password), 10);

  const user = await prisma.user.create({
    data: {
      name: trimmedName,
      email: trimmedEmail,
      passwordHash,
      role,
      isActive: Boolean(isActive),
    },
    select: userSelect,
  });

  if (actorId) {
    await prisma.auditLog.create({
      data: {
        module: 'USER',
        action: 'CREATE',
        referenceId: user.id,
        changedById: actorId,
        afterData: { name: user.name, email: user.email, role: user.role, isActive: user.isActive },
      },
    });
  }

  return user;
};

const updateUser = async (id, { name, email, role, isActive, actorId }) => {
  const existing = await prisma.user.findUnique({ where: { id }, select: userSelect });
  if (!existing) throw createHttpError(404, 'User not found.');

  const updateData = {};
  if (name !== undefined) {
    if (!String(name).trim()) throw createHttpError(400, 'Name cannot be empty.');
    updateData.name = String(name).trim();
  }
  if (email !== undefined) {
    const normalized = String(email).trim().toLowerCase();
    if (!normalized) throw createHttpError(400, 'Email cannot be empty.');
    const dup = await prisma.user.findFirst({
      where: { email: { equals: normalized, mode: 'insensitive' }, NOT: { id } },
    });
    if (dup) throw createHttpError(400, 'Another user with this email already exists.');
    updateData.email = normalized;
  }
  if (role !== undefined) {
    if (!VALID_ROLES.includes(role)) throw createHttpError(400, 'Invalid role.');
    updateData.role = role;
  }
  if (isActive !== undefined) {
    if (id === actorId && !isActive) {
      throw createHttpError(400, 'You cannot deactivate your own account.');
    }
    updateData.isActive = Boolean(isActive);
  }

  const updated = await prisma.user.update({
    where: { id },
    data: updateData,
    select: userSelect,
  });

  if (actorId) {
    await prisma.auditLog.create({
      data: {
        module: 'USER',
        action: 'UPDATE',
        referenceId: id,
        changedById: actorId,
        beforeData: existing,
        afterData: updateData,
      },
    });
  }

  return updated;
};

const toggleUserStatus = async (id, isActive, actorId) => {
  return updateUser(id, { isActive, actorId });
};

const resetUserPassword = async (id, newPassword, actorId) => {
  if (!newPassword || String(newPassword).length < 6) {
    throw createHttpError(400, 'New password must be at least 6 characters.');
  }

  const existing = await prisma.user.findUnique({ where: { id }, select: userSelect });
  if (!existing) throw createHttpError(404, 'User not found.');

  const passwordHash = await bcrypt.hash(String(newPassword), 10);
  await prisma.user.update({
    where: { id },
    data: { passwordHash },
  });

  if (actorId) {
    await prisma.auditLog.create({
      data: {
        module: 'USER',
        action: 'RESET_PASSWORD',
        referenceId: id,
        changedById: actorId,
        afterData: { userId: id, email: existing.email },
      },
    });
  }

  return { message: 'Password reset successfully.' };
};

module.exports = {
  VALID_ROLES,
  getAllUsers,
  getAssignees,
  createUser,
  updateUser,
  toggleUserStatus,
  resetUserPassword,
};

