const prisma = require('../lib/prisma');
const { parsePositiveInt, createHttpError } = require('../lib/validation');

const bomIncludes = {
  product: true,
  components: {
    include: {
      componentProduct: true,
    },
  },
  operations: {
    orderBy: { sequence: 'asc' },
  },
};

const normalizeComponents = (components) => {
  if (!Array.isArray(components) || components.length === 0) {
    throw createHttpError(400, 'At least one BoM component is required.');
  }

  return components.map((comp) => {
    const componentProductId = parsePositiveInt(comp.componentProductId);
    const qty = parsePositiveInt(comp.qty);
    if (!componentProductId || !qty) {
      throw createHttpError(400, 'Each BoM component requires a valid componentProductId and positive qty.');
    }
    return { componentProductId, qty };
  });
};

const normalizeOperations = (operations = []) => {
  if (!Array.isArray(operations)) {
    throw createHttpError(400, 'Operations must be an array.');
  }

  return operations.map((op, index) => {
    const durationMins = Number.parseInt(op.durationMins, 10);
    const sequence = op.sequence !== undefined ? Number.parseInt(op.sequence, 10) : index + 1;
    if (!op.name || !op.workCenter || !Number.isInteger(durationMins) || durationMins < 0) {
      throw createHttpError(400, 'Each operation requires name, workCenter, and non-negative durationMins.');
    }
    return {
      sequence: Number.isInteger(sequence) && sequence > 0 ? sequence : index + 1,
      name: String(op.name).trim(),
      durationMins,
      workCenter: String(op.workCenter).trim(),
    };
  });
};

/**
 * Get all BoMs
 */
const getAllBoms = async () => {
  return prisma.bom.findMany({
    include: bomIncludes,
    orderBy: { createdAt: 'desc' },
  });
};

/**
 * Get single BoM by ID
 */
const getBomById = async (id) => {
  return prisma.bom.findUnique({
    where: { id },
    include: bomIncludes,
  });
};

/**
 * Create a new BoM with components and operations
 */
const createBom = async ({ productId, notes, components, operations, userId }) => {
  const parsedProductId = parsePositiveInt(productId);
  if (!parsedProductId) {
    throw createHttpError(400, 'Valid productId is required.');
  }

  const normalizedComponents = normalizeComponents(components);
  const normalizedOperations = normalizeOperations(operations);

  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({ where: { id: parsedProductId } });
    if (!product) {
      throw createHttpError(404, 'Finished product not found.');
    }

    const bom = await tx.bom.create({
      data: {
        productId: parsedProductId,
        notes: notes || null,
        components: {
          create: normalizedComponents,
        },
        operations: {
          create: normalizedOperations,
        },
      },
      include: bomIncludes,
    });

    await tx.auditLog.create({
      data: {
        module: 'BOM',
        action: 'CREATE',
        referenceId: bom.id,
        changedById: userId,
        afterData: {
          productId: parsedProductId,
          notes: notes || null,
          components: normalizedComponents,
          operations: normalizedOperations,
        },
      },
    });

    return bom;
  });
};

/**
 * Update a BoM — replace components and operations if provided
 */
const updateBom = async (id, data) => {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.bom.findUnique({
      where: { id },
      include: { components: true, operations: true },
    });
    if (!existing) {
      throw createHttpError(404, 'BoM not found.');
    }

    // Update bom fields
    const updateData = {};
    if (data.productId !== undefined) {
      const parsedProductId = parsePositiveInt(data.productId);
      if (!parsedProductId) throw createHttpError(400, 'Invalid productId.');
      const product = await tx.product.findUnique({ where: { id: parsedProductId } });
      if (!product) throw createHttpError(404, 'Finished product not found.');
      updateData.productId = parsedProductId;
    }
    if (data.notes !== undefined) updateData.notes = data.notes || null;

    if (Object.keys(updateData).length > 0) {
      await tx.bom.update({
        where: { id },
        data: updateData,
      });
    }

    // Replace components if provided
    if (data.components !== undefined) {
      const normalizedComponents = normalizeComponents(data.components);
      await tx.bomComponent.deleteMany({ where: { bomId: id } });
      await tx.bomComponent.createMany({
        data: normalizedComponents.map((comp) => ({
          bomId: id,
          ...comp,
        })),
      });
    }

    // Replace operations if provided
    if (data.operations !== undefined) {
      const normalizedOperations = normalizeOperations(data.operations);
      await tx.bomOperation.deleteMany({ where: { bomId: id } });
      if (normalizedOperations.length > 0) {
        await tx.bomOperation.createMany({
          data: normalizedOperations.map((op) => ({
            bomId: id,
            ...op,
          })),
        });
      }
    }

    await tx.auditLog.create({
      data: {
        module: 'BOM',
        action: 'UPDATE',
        referenceId: id,
        changedById: data.userId,
        beforeData: existing,
        afterData: data,
      },
    });

    return tx.bom.findUnique({
      where: { id },
      include: bomIncludes,
    });
  });
};

/**
 * Delete a BoM (cascade deletes components and operations)
 */
const deleteBom = async (id, userId) => {
  const existing = await prisma.bom.findUnique({ where: { id } });
  if (!existing) throw createHttpError(404, 'BoM not found.');

  const linkedMoCount = await prisma.manufacturingOrder.count({ where: { bomId: id } });
  if (linkedMoCount > 0) {
    throw createHttpError(400, 'Cannot delete BoM because it is referenced by manufacturing orders.');
  }

  await prisma.$transaction(async (tx) => {
    await tx.bom.delete({ where: { id } });

    await tx.auditLog.create({
      data: {
        module: 'BOM',
        action: 'DELETE',
        referenceId: id,
        changedById: userId,
        beforeData: existing,
      },
    });
  });

  return { message: 'BoM deleted successfully.' };
};

module.exports = {
  getAllBoms,
  getBomById,
  createBom,
  updateBom,
  deleteBom,
};
