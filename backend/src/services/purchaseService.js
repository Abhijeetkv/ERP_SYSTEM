const prisma = require('../lib/prisma');
const { parsePositiveInt, createHttpError } = require('../lib/validation');

const poIncludes = {
  lines: {
    include: {
      product: true,
    },
  },
  vendor: true,
  createdBy: {
    select: { id: true, name: true, email: true, role: true },
  },
};

const normalizePurchaseLines = (lines) => {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw createHttpError(400, 'At least one purchase order line is required.');
  }

  return lines.map((line) => {
    const productId = parsePositiveInt(line.productId);
    const qty = parsePositiveInt(line.qty);
    const unitCost = Number(line.unitCost);

    if (!productId || !qty || !Number.isFinite(unitCost) || unitCost < 0) {
      throw createHttpError(400, 'Each purchase line requires valid productId, positive qty, and non-negative unitCost.');
    }

    return { productId, qty, unitCost };
  });
};

/**
 * Get all purchase orders
 */
const getAllPurchaseOrders = async () => {
  return prisma.purchaseOrder.findMany({
    include: poIncludes,
    orderBy: { createdAt: 'desc' },
  });
};

/**
 * Get single purchase order by ID
 */
const getPurchaseOrderById = async (id) => {
  return prisma.purchaseOrder.findUnique({
    where: { id },
    include: poIncludes,
  });
};

/**
 * Create a new purchase order with lines
 */
const createPurchaseOrder = async ({ vendorId, lines, createdById }) => {
  const parsedVendorId = parsePositiveInt(vendorId);
  if (!parsedVendorId) throw createHttpError(400, 'Valid vendorId is required.');
  const normalizedLines = normalizePurchaseLines(lines);

  return prisma.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.create({
      data: {
        vendorId: parsedVendorId,
        createdById,
        lines: {
          create: normalizedLines,
        },
      },
      include: poIncludes,
    });

    await tx.auditLog.create({
      data: {
        module: 'PURCHASE',
        action: 'CREATE',
        referenceId: po.id,
        changedById: createdById,
        afterData: { vendorId: parsedVendorId, lines: normalizedLines },
      },
    });

    return po;
  });
};

/**
 * Update a draft purchase order
 */
const updatePurchaseOrder = async (id, data) => {
  const existing = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: { lines: true },
  });

  if (!existing) throw createHttpError(404, 'Purchase order not found.');
  if (existing.status !== 'DRAFT') throw createHttpError(400, 'Only DRAFT orders can be updated.');

  const normalizedLines = data.lines !== undefined ? normalizePurchaseLines(data.lines) : null;

  return prisma.$transaction(async (tx) => {
    const updateData = {};
    if (data.vendorId !== undefined) {
      const parsedVendorId = parsePositiveInt(data.vendorId);
      if (!parsedVendorId) throw createHttpError(400, 'Invalid vendorId.');
      updateData.vendorId = parsedVendorId;
    }

    if (Object.keys(updateData).length > 0) {
      await tx.purchaseOrder.update({
        where: { id },
        data: updateData,
      });
    }

    if (normalizedLines) {
      await tx.purchaseOrderLine.deleteMany({ where: { poId: id } });
      await tx.purchaseOrderLine.createMany({
        data: normalizedLines.map((line) => ({
          poId: id,
          ...line,
        })),
      });
    }

    await tx.auditLog.create({
      data: {
        module: 'PURCHASE',
        action: 'UPDATE',
        referenceId: id,
        changedById: data.userId || existing.createdById,
        beforeData: existing,
        afterData: data,
      },
    });

    return tx.purchaseOrder.findUnique({
      where: { id },
      include: poIncludes,
    });
  });
};

/**
 * Delete a draft purchase order
 */
const deletePurchaseOrder = async (id, userId) => {
  const existing = await prisma.purchaseOrder.findUnique({ where: { id } });

  if (!existing) throw createHttpError(404, 'Purchase order not found.');
  if (existing.status !== 'DRAFT') throw createHttpError(400, 'Only DRAFT orders can be deleted.');

  await prisma.$transaction(async (tx) => {
    await tx.purchaseOrder.delete({ where: { id } });
    await tx.auditLog.create({
      data: {
        module: 'PURCHASE',
        action: 'DELETE',
        referenceId: id,
        changedById: userId || existing.createdById,
        beforeData: existing,
      },
    });
  });

  return { message: 'Purchase order deleted successfully.' };
};

/**
 * Confirm a purchase order
 */
const confirmPurchaseOrder = async (id, userId) => {
  const existing = await prisma.purchaseOrder.findUnique({ where: { id } });

  if (!existing) throw createHttpError(404, 'Purchase order not found.');
  if (existing.status !== 'DRAFT') throw createHttpError(400, 'Only DRAFT orders can be confirmed.');

  await prisma.$transaction(async (tx) => {
    await tx.purchaseOrder.update({
      where: { id },
      data: { status: 'CONFIRMED' },
    });

    await tx.auditLog.create({
      data: {
        module: 'PURCHASE',
        action: 'CONFIRM',
        referenceId: id,
        changedById: userId,
        beforeData: { status: 'DRAFT' },
        afterData: { status: 'CONFIRMED' },
      },
    });
  });

  return prisma.purchaseOrder.findUnique({
    where: { id },
    include: poIncludes,
  });
};

/**
 * Receive purchase order lines (partial or full)
 */
const receivePurchaseOrder = async (id, receiveLines, userId) => {
  const po = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: { lines: { include: { product: true } } },
  });

  if (!po) throw createHttpError(404, 'Purchase order not found.');
  if (!['CONFIRMED', 'PARTIALLY_RECEIVED'].includes(po.status)) {
    throw createHttpError(400, 'Order must be CONFIRMED or PARTIALLY_RECEIVED to receive.');
  }

  await prisma.$transaction(async (tx) => {
    for (const item of receiveLines) {
      const lineId = parsePositiveInt(item.lineId);
      const receiveQty = parsePositiveInt(item.receiveQty);
      if (!lineId || !receiveQty) {
        throw createHttpError(400, 'Each receive line requires valid lineId and positive receiveQty.');
      }

      const line = po.lines.find((l) => l.id === lineId);
      if (!line) throw createHttpError(404, `Purchase order line ${lineId} not found.`);

      const remainingQty = line.qty - line.receivedQty;
      if (receiveQty > remainingQty) {
        throw createHttpError(
          400,
          `Cannot receive ${receiveQty} units for line ${lineId}. Remaining: ${remainingQty}`
        );
      }

      // Update received qty
      await tx.purchaseOrderLine.update({
        where: { id: lineId },
        data: { receivedQty: { increment: receiveQty } },
      });

      // Increase on-hand
      await tx.product.update({
        where: { id: line.productId },
        data: { onHandQty: { increment: receiveQty } },
      });

      // Stock ledger entry
      await tx.stockLedger.create({
        data: {
          productId: line.productId,
          movementType: 'PURCHASE_RECEIPT',
          qtyChange: receiveQty,
          reference: `PO-${id}`,
          referenceType: 'PURCHASE_ORDER',
          createdById: userId,
        },
      });
    }

    // Check if all lines fully received
    const updatedLines = await tx.purchaseOrderLine.findMany({ where: { poId: id } });
    const allReceived = updatedLines.every((l) => l.receivedQty >= l.qty);
    const newStatus = allReceived ? 'FULLY_RECEIVED' : 'PARTIALLY_RECEIVED';

    await tx.purchaseOrder.update({
      where: { id },
      data: { status: newStatus },
    });

    await tx.auditLog.create({
      data: {
        module: 'PURCHASE',
        action: 'RECEIVE',
        referenceId: id,
        changedById: userId,
        afterData: { receiveLines, newStatus },
      },
    });
  });

  return prisma.purchaseOrder.findUnique({
    where: { id },
    include: poIncludes,
  });
};

module.exports = {
  getAllPurchaseOrders,
  getPurchaseOrderById,
  createPurchaseOrder,
  updatePurchaseOrder,
  deletePurchaseOrder,
  confirmPurchaseOrder,
  receivePurchaseOrder,
};
