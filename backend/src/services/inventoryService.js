const prisma = require('../lib/prisma');
const { parsePositiveInt, createHttpError } = require('../lib/validation');

/**
 * Create a stock ledger entry
 */
const createStockEntry = async ({ productId, movementType, qtyChange, reference, referenceType, createdById }) => {
  return prisma.stockLedger.create({
    data: {
      productId,
      movementType,
      qtyChange,
      reference: reference || null,
      referenceType: referenceType || null,
      createdById,
    },
    include: {
      product: true,
      createdBy: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
  });
};

/**
 * Get filtered stock ledger entries
 */
const getStockLedger = async (filters = {}) => {
  const where = {};

  if (filters.productId) {
    where.productId = filters.productId;
  }

  if (filters.movementType) {
    where.movementType = filters.movementType;
  }

  if (filters.reference) {
    where.reference = { contains: filters.reference, mode: 'insensitive' };
  }

  if (filters.startDate || filters.endDate) {
    where.createdAt = {};
    if (filters.startDate) {
      const start = new Date(filters.startDate);
      if (Number.isNaN(start.getTime())) throw createHttpError(400, 'Invalid startDate.');
      where.createdAt.gte = start;
    }
    if (filters.endDate) {
      const end = new Date(filters.endDate);
      if (Number.isNaN(end.getTime())) throw createHttpError(400, 'Invalid endDate.');
      where.createdAt.lte = end;
    }
  }

  return prisma.stockLedger.findMany({
    where,
    include: {
      product: {
        select: { id: true, name: true, sku: true, category: true },
      },
      createdBy: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
};

/**
 * Manual stock adjustment
 */
const adjustStock = async ({ productId, qtyChange, reason, userId }) => {
  const parsedProductId = parsePositiveInt(productId);
  const parsedQtyChange = Number.parseInt(qtyChange, 10);

  if (!parsedProductId) {
    throw createHttpError(400, 'Valid productId is required.');
  }
  if (!Number.isInteger(parsedQtyChange) || parsedQtyChange === 0) {
    throw createHttpError(400, 'qtyChange must be a non-zero integer.');
  }

  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({ where: { id: parsedProductId } });
    if (!product) {
      throw createHttpError(404, 'Product not found.');
    }
    if (product.onHandQty + parsedQtyChange < 0) {
      throw createHttpError(
        400,
        `Adjustment would result in negative stock. Current on-hand: ${product.onHandQty}`
      );
    }

    await tx.product.update({
      where: { id: parsedProductId },
      data: {
        onHandQty: { increment: parsedQtyChange },
      },
    });

    const stockEntry = await tx.stockLedger.create({
      data: {
        productId: parsedProductId,
        movementType: 'ADJUSTMENT',
        qtyChange: parsedQtyChange,
        reference: reason || 'Manual Adjustment',
        referenceType: 'ADJUSTMENT',
        createdById: userId,
      },
      include: {
        product: true,
        createdBy: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
    });

    await tx.auditLog.create({
      data: {
        module: 'INVENTORY',
        action: 'ADJUSTMENT',
        referenceId: stockEntry.id,
        changedById: userId,
        afterData: { productId: parsedProductId, qtyChange: parsedQtyChange, reason },
      },
    });

    return stockEntry;
  });
};

module.exports = { createStockEntry, getStockLedger, adjustStock };
