const prisma = require('../lib/prisma');
const procurementService = require('./procurementService');
const { parsePositiveInt, createHttpError } = require('../lib/validation');

const VALID_WORK_ORDER_STATUSES = ['PENDING', 'IN_PROGRESS', 'DONE'];

const moIncludes = {
  product: true,
  bom: {
    include: {
      components: {
        include: { componentProduct: true },
      },
      operations: true,
    },
  },
  workOrders: true,
  assignedTo: {
    select: { id: true, name: true, email: true, role: true },
  },
  createdBy: {
    select: { id: true, name: true, email: true, role: true },
  },
};

/**
 * Get all manufacturing orders
 */
const getAllManufacturingOrders = async () => {
  return prisma.manufacturingOrder.findMany({
    include: moIncludes,
    orderBy: { createdAt: 'desc' },
  });
};

/**
 * Get single manufacturing order by ID
 */
const getManufacturingOrderById = async (id) => {
  return prisma.manufacturingOrder.findUnique({
    where: { id },
    include: moIncludes,
  });
};

/**
 * Create a new manufacturing order with auto-created work orders
 */
const createManufacturingOrder = async ({ productId, qty, bomId, assignedToId, createdById }) => {
  const parsedProductId = parsePositiveInt(productId);
  const parsedQty = parsePositiveInt(qty);
  const parsedBomId = parsePositiveInt(bomId);
  const parsedAssignedToId = assignedToId ? parsePositiveInt(assignedToId) : null;

  if (!parsedProductId || !parsedQty || !parsedBomId) {
    throw createHttpError(400, 'Valid productId, positive qty, and bomId are required.');
  }

  return prisma.$transaction(async (tx) => {
    const bom = await tx.bom.findUnique({
      where: { id: parsedBomId },
      include: { operations: true },
    });

    if (!bom) throw createHttpError(404, 'BoM not found.');

    const mo = await tx.manufacturingOrder.create({
      data: {
        productId: parsedProductId,
        qty: parsedQty,
        bomId: parsedBomId,
        status: 'DRAFT',
        assignedToId: parsedAssignedToId,
        createdById,
        workOrders: {
          create: bom.operations.map((op) => ({
            operationName: op.name,
            workCenter: op.workCenter,
            durationMins: op.durationMins,
            status: 'PENDING',
          })),
        },
      },
      include: moIncludes,
    });

    await tx.auditLog.create({
      data: {
        module: 'MANUFACTURING',
        action: 'CREATE',
        referenceId: mo.id,
        changedById: createdById,
        afterData: { productId: parsedProductId, qty: parsedQty, bomId: parsedBomId, assignedToId: parsedAssignedToId },
      },
    });

    return mo;
  });
};

/**
 * Update a draft manufacturing order
 */
const updateManufacturingOrder = async (id, data) => {
  const existing = await prisma.manufacturingOrder.findUnique({ where: { id } });

  if (!existing) throw createHttpError(404, 'Manufacturing order not found.');

  const isOnlyAssignmentUpdate =
    data.productId === undefined && data.qty === undefined && data.bomId === undefined;

  if (existing.status !== 'DRAFT' && !(isOnlyAssignmentUpdate && ['CONFIRMED', 'IN_PROGRESS'].includes(existing.status))) {
    throw createHttpError(400, 'Only DRAFT orders can be updated.');
  }

  return prisma.$transaction(async (tx) => {
    const updateData = {};
    if (data.productId !== undefined) {
      const parsedProductId = parsePositiveInt(data.productId);
      if (!parsedProductId) throw createHttpError(400, 'Invalid productId.');
      updateData.productId = parsedProductId;
    }
    if (data.qty !== undefined) {
      const parsedQty = parsePositiveInt(data.qty);
      if (!parsedQty) throw createHttpError(400, 'Quantity must be a positive integer.');
      updateData.qty = parsedQty;
    }
    if (data.assignedToId !== undefined) {
      updateData.assignedToId = data.assignedToId ? parsePositiveInt(data.assignedToId) : null;
    }

    if (data.bomId !== undefined) {
      const parsedBomId = parsePositiveInt(data.bomId);
      if (!parsedBomId) throw createHttpError(400, 'Invalid bomId.');
      if (parsedBomId !== existing.bomId) {
        const bom = await tx.bom.findUnique({
          where: { id: parsedBomId },
          include: { operations: true },
        });
        if (!bom) throw createHttpError(404, 'BoM not found.');
        updateData.bomId = parsedBomId;

        await tx.workOrder.deleteMany({ where: { moId: id } });
        if (bom.operations.length > 0) {
          await tx.workOrder.createMany({
            data: bom.operations.map((op) => ({
              moId: id,
              operationName: op.name,
              workCenter: op.workCenter,
              durationMins: op.durationMins,
              status: 'PENDING',
            })),
          });
        }
      }
    }

    const mo = await tx.manufacturingOrder.update({
      where: { id },
      data: updateData,
      include: moIncludes,
    });

    await tx.auditLog.create({
      data: {
        module: 'MANUFACTURING',
        action: 'UPDATE',
        referenceId: id,
        changedById: data.userId || existing.createdById,
        beforeData: existing,
        afterData: data,
      },
    });

    return mo;
  });
};

/**
 * Delete a draft manufacturing order
 */
const deleteManufacturingOrder = async (id, userId) => {
  const existing = await prisma.manufacturingOrder.findUnique({ where: { id } });

  if (!existing) throw createHttpError(404, 'Manufacturing order not found.');
  if (existing.status !== 'DRAFT') throw createHttpError(400, 'Only DRAFT orders can be deleted.');

  await prisma.$transaction(async (tx) => {
    await tx.manufacturingOrder.delete({ where: { id } });

    await tx.auditLog.create({
      data: {
        module: 'MANUFACTURING',
        action: 'DELETE',
        referenceId: id,
        changedById: userId,
        beforeData: existing,
      },
    });
  });

  return { message: 'Manufacturing order deleted successfully.' };
};

/**
 * Confirm a manufacturing order — reserves component stock, triggers procurement for shortfalls
 */
const confirmManufacturingOrder = async (id, userId) => {
  const mo = await prisma.manufacturingOrder.findUnique({
    where: { id },
    include: {
      bom: {
        include: {
          components: {
            include: { componentProduct: true },
          },
        },
      },
    },
  });

  if (!mo) throw createHttpError(404, 'Manufacturing order not found.');
  if (mo.status !== 'DRAFT') throw createHttpError(400, 'Only DRAFT orders can be confirmed.');

  const procurementNeeds = [];

  await prisma.$transaction(async (tx) => {
    for (const component of mo.bom.components) {
      const neededQty = component.qty * mo.qty;
      const product = await tx.product.findUnique({ where: { id: component.componentProductId } });
      const freeToUseQty = Math.max(0, product.onHandQty - product.reservedQty);

      if (freeToUseQty >= neededQty) {
        await tx.product.update({
          where: { id: product.id },
          data: { reservedQty: { increment: neededQty } },
        });
      } else {
        if (freeToUseQty > 0) {
          await tx.product.update({
            where: { id: product.id },
            data: { reservedQty: { increment: freeToUseQty } },
          });
        }
        const shortfall = neededQty - freeToUseQty;
        procurementNeeds.push({
          productId: product.id,
          qty: shortfall,
        });
      }
    }

    await tx.manufacturingOrder.update({
      where: { id },
      data: { status: 'CONFIRMED' },
    });

    await tx.auditLog.create({
      data: {
        module: 'MANUFACTURING',
        action: 'CONFIRM',
        referenceId: id,
        changedById: userId,
        afterData: { status: 'CONFIRMED' },
      },
    });
  });

  // Phase 2: Trigger procurement outside transaction
  const procurementNotifications = [];
  for (const need of procurementNeeds) {
    try {
      const result = await procurementService.triggerProcurement({
        productId: need.productId,
        qty: need.qty,
        reference: `MO-${id}`,
        userId,
      });
      procurementNotifications.push(result);
    } catch (error) {
      procurementNotifications.push({
        type: 'ERROR',
        productId: need.productId,
        message: error.message,
      });
    }
  }

  const updatedOrder = await prisma.manufacturingOrder.findUnique({
    where: { id },
    include: moIncludes,
  });

  return { order: updatedOrder, procurementNotifications };
};

/**
 * Start a manufacturing order
 */
const startManufacturingOrder = async (id, userId) => {
  const existing = await prisma.manufacturingOrder.findUnique({ where: { id } });

  if (!existing) throw createHttpError(404, 'Manufacturing order not found.');
  if (existing.status !== 'CONFIRMED') throw createHttpError(400, 'Only CONFIRMED orders can be started.');

  await prisma.$transaction(async (tx) => {
    await tx.manufacturingOrder.update({
      where: { id },
      data: { status: 'IN_PROGRESS' },
    });

    await tx.auditLog.create({
      data: {
        module: 'MANUFACTURING',
        action: 'START',
        referenceId: id,
        changedById: userId,
        beforeData: { status: 'CONFIRMED' },
        afterData: { status: 'IN_PROGRESS' },
      },
    });
  });

  return prisma.manufacturingOrder.findUnique({
    where: { id },
    include: moIncludes,
  });
};

/**
 * Complete a manufacturing order — consumes components, produces finished product
 */
const completeManufacturingOrder = async (id, userId) => {
  const mo = await prisma.manufacturingOrder.findUnique({
    where: { id },
    include: {
      bom: {
        include: {
          components: {
            include: { componentProduct: true },
          },
        },
      },
    },
  });

  if (!mo) throw createHttpError(404, 'Manufacturing order not found.');
  if (mo.status !== 'IN_PROGRESS') throw createHttpError(400, 'Only IN_PROGRESS orders can be completed.');

  await prisma.$transaction(async (tx) => {
    // Consume components
    for (const component of mo.bom.components) {
      const consumeQty = component.qty * mo.qty;
      const product = await tx.product.findUnique({ where: { id: component.componentProductId } });

      if (product.onHandQty < consumeQty) {
        throw createHttpError(
          400,
          `Insufficient on-hand stock for component "${product.name}". On hand: ${product.onHandQty}, Needed: ${consumeQty}`
        );
      }

      const releaseReserved = Math.min(product.reservedQty, consumeQty);
      await tx.product.update({
        where: { id: component.componentProductId },
        data: {
          onHandQty: { decrement: consumeQty },
          reservedQty: { decrement: releaseReserved },
        },
      });

      // Stock ledger — component consumed
      await tx.stockLedger.create({
        data: {
          productId: component.componentProductId,
          movementType: 'MFG_OUT',
          qtyChange: -consumeQty,
          reference: `MO-${id}`,
          referenceType: 'MANUFACTURING_ORDER',
          createdById: userId,
        },
      });
    }

    // Produce finished product
    await tx.product.update({
      where: { id: mo.productId },
      data: { onHandQty: { increment: mo.qty } },
    });

    // Stock ledger — finished product in
    await tx.stockLedger.create({
      data: {
        productId: mo.productId,
        movementType: 'MFG_IN',
        qtyChange: mo.qty,
        reference: `MO-${id}`,
        referenceType: 'MANUFACTURING_ORDER',
        createdById: userId,
      },
    });

    // Update status to DONE
    await tx.manufacturingOrder.update({
      where: { id },
      data: { status: 'DONE' },
    });

    await tx.auditLog.create({
      data: {
        module: 'MANUFACTURING',
        action: 'COMPLETE',
        referenceId: id,
        changedById: userId,
        afterData: { status: 'DONE', producedQty: mo.qty },
      },
    });
  });

  return prisma.manufacturingOrder.findUnique({
    where: { id },
    include: moIncludes,
  });
};

/**
 * Update a work order status
 */
const updateWorkOrder = async (woId, data) => {
  const wo = await prisma.workOrder.findUnique({ where: { id: woId } });
  if (!wo) throw createHttpError(404, 'Work order not found.');

  if (!VALID_WORK_ORDER_STATUSES.includes(data.status)) {
    throw createHttpError(400, `Invalid work order status. Allowed: ${VALID_WORK_ORDER_STATUSES.join(', ')}`);
  }

  const updated = await prisma.workOrder.update({
    where: { id: woId },
    data: {
      status: data.status,
    },
  });

  if (data.userId) {
    await prisma.auditLog.create({
      data: {
        module: 'MANUFACTURING',
        action: 'UPDATE_WORK_ORDER',
        referenceId: wo.moId,
        changedById: data.userId,
        beforeData: { workOrderId: woId, status: wo.status },
        afterData: { workOrderId: woId, status: data.status },
      },
    });
  }

  return updated;
};

module.exports = {
  getAllManufacturingOrders,
  getManufacturingOrderById,
  createManufacturingOrder,
  updateManufacturingOrder,
  deleteManufacturingOrder,
  confirmManufacturingOrder,
  startManufacturingOrder,
  completeManufacturingOrder,
  updateWorkOrder,
};
