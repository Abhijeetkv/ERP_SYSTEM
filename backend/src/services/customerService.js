const prisma = require('../lib/prisma');
const auditService = require('./auditService');
const { createHttpError } = require('../lib/validation');
const { attachTotals } = require('./salesService');

const getAllCustomers = async () => {
  return prisma.customer.findMany({
    include: {
      _count: {
        select: { salesOrders: true },
      },
    },
    orderBy: { name: 'asc' },
  });
};

const getCustomerById = async (id) => {
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      salesOrders: {
        include: {
          lines: { include: { product: true } },
          payments: true,
        },
        orderBy: { orderDate: 'desc' },
      },
    },
  });

  if (!customer) return null;

  return {
    ...customer,
    salesOrders: customer.salesOrders.map(attachTotals),
  };
};

const createCustomer = async ({ name, phone, email, address, gstNumber, notes, isActive = true, userId }) => {
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  if (!trimmedName) {
    throw createHttpError(400, 'Customer name is required.');
  }

  const customer = await prisma.customer.create({
    data: {
      name: trimmedName,
      phone: phone ? String(phone).trim() : null,
      email: email ? String(email).trim() : null,
      address: address ? String(address).trim() : null,
      gstNumber: gstNumber ? String(gstNumber).trim() : null,
      notes: notes ? String(notes).trim() : null,
      isActive: Boolean(isActive),
    },
    include: {
      _count: { select: { salesOrders: true } },
    },
  });

  if (userId) {
    await auditService.createAuditLog({
      module: 'CUSTOMER',
      action: 'CREATE',
      referenceId: customer.id,
      changedById: userId,
      afterData: customer,
    });
  }

  return customer;
};

const updateCustomer = async (id, data) => {
  const existing = await prisma.customer.findUnique({ where: { id } });
  if (!existing) throw createHttpError(404, 'Customer not found.');

  const updateData = {};
  if (data.name !== undefined) {
    if (!String(data.name).trim()) throw createHttpError(400, 'Customer name cannot be empty.');
    updateData.name = String(data.name).trim();
  }
  if (data.phone !== undefined) updateData.phone = data.phone ? String(data.phone).trim() : null;
  if (data.email !== undefined) updateData.email = data.email ? String(data.email).trim() : null;
  if (data.address !== undefined) updateData.address = data.address ? String(data.address).trim() : null;
  if (data.gstNumber !== undefined) updateData.gstNumber = data.gstNumber ? String(data.gstNumber).trim() : null;
  if (data.notes !== undefined) updateData.notes = data.notes ? String(data.notes).trim() : null;
  if (data.isActive !== undefined) updateData.isActive = Boolean(data.isActive);

  const updated = await prisma.customer.update({
    where: { id },
    data: updateData,
    include: {
      _count: { select: { salesOrders: true } },
    },
  });

  if (data.userId) {
    await auditService.createAuditLog({
      module: 'CUSTOMER',
      action: 'UPDATE',
      referenceId: id,
      changedById: data.userId,
      beforeData: existing,
      afterData: updateData,
    });
  }

  return updated;
};

const deleteCustomer = async (id, userId) => {
  const existing = await prisma.customer.findUnique({ where: { id } });
  if (!existing) throw createHttpError(404, 'Customer not found.');

  const linkedOrders = await prisma.salesOrder.count({ where: { customerId: id } });
  if (linkedOrders > 0) {
    throw createHttpError(400, 'Cannot delete customer with linked sales orders.');
  }

  await prisma.customer.delete({ where: { id } });

  if (userId) {
    await auditService.createAuditLog({
      module: 'CUSTOMER',
      action: 'DELETE',
      referenceId: id,
      changedById: userId,
      beforeData: existing,
    });
  }

  return { message: 'Customer deleted successfully.' };
};

module.exports = {
  getAllCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
  deleteCustomer,
};

