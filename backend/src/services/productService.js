const prisma = require('../lib/prisma');
const auditService = require('./auditService');
const { parsePositiveInt, createHttpError } = require('../lib/validation');

const VALID_STRATEGIES = ['MTS', 'MTO'];
const VALID_PROCUREMENT_TYPES = ['PURCHASE', 'MANUFACTURING'];

/**
 * Get all products with vendor info and computed freeToUseQty
 */
const getAllProducts = async () => {
  const products = await prisma.product.findMany({
    include: {
      vendor: true,
    },
    orderBy: { name: 'asc' },
  });

  return products.map((product) => ({
    ...product,
    freeToUseQty: product.onHandQty - product.reservedQty,
  }));
};

/**
 * Get single product by ID with vendor, boms, and computed freeToUseQty
 */
const getProductById = async (id) => {
  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      vendor: true,
      boms: {
        include: {
          components: {
            include: {
              componentProduct: true,
            },
          },
          operations: true,
        },
      },
    },
  });

  if (!product) return null;

  return {
    ...product,
    freeToUseQty: product.onHandQty - product.reservedQty,
  };
};

/**
 * Create a new product
 */
const createProduct = async (data) => {
  if (!data.name || !data.sku || !data.category) {
    throw createHttpError(400, 'Product name, sku, and category are required.');
  }

  const salesPrice = Number(data.salesPrice);
  const costPrice = Number(data.costPrice);
  if (!Number.isFinite(salesPrice) || salesPrice < 0 || !Number.isFinite(costPrice) || costPrice < 0) {
    throw createHttpError(400, 'Valid non-negative salesPrice and costPrice are required.');
  }

  const procurementStrategy = data.procurementStrategy || 'MTS';
  const procurementType = data.procurementType || 'PURCHASE';
  if (!VALID_STRATEGIES.includes(procurementStrategy)) {
    throw createHttpError(400, 'Invalid procurementStrategy.');
  }
  if (!VALID_PROCUREMENT_TYPES.includes(procurementType)) {
    throw createHttpError(400, 'Invalid procurementType.');
  }

  const vendorId = data.vendorId ? parsePositiveInt(data.vendorId) : null;
  if (data.vendorId && !vendorId) {
    throw createHttpError(400, 'Invalid vendorId.');
  }

  try {
    const product = await prisma.product.create({
      data: {
        name: String(data.name).trim(),
        sku: String(data.sku).trim(),
        description: data.description ? String(data.description).trim() : null,
        category: String(data.category).trim(),
        salesPrice,
        costPrice,
        onHandQty: Math.max(0, Number.parseInt(data.onHandQty, 10) || 0),
        reservedQty: Math.max(0, Number.parseInt(data.reservedQty, 10) || 0),
        procurementStrategy,
        procurementType,
        reorderPoint: Math.max(0, Number.parseInt(data.reorderPoint, 10) || 0),
        vendorId,
        status: data.status ? String(data.status).trim() : 'Active',
        type: data.type ? String(data.type).trim() : 'Standard',
      },
      include: { vendor: true },
    });

    if (data.createdById) {
      await auditService.createAuditLog({
        module: 'PRODUCT',
        action: 'CREATE',
        referenceId: product.id,
        changedById: data.createdById,
        afterData: { name: product.name, sku: product.sku, category: product.category },
      });
    }

    return {
      ...product,
      freeToUseQty: product.onHandQty - product.reservedQty,
    };
  } catch (error) {
    if (error?.code === 'P2002') {
      throw createHttpError(400, 'A product with this SKU already exists.');
    }
    throw error;
  }
};

/**
 * Update product by ID
 */
const updateProduct = async (id, data) => {
  const existing = await prisma.product.findUnique({ where: { id } });
  if (!existing) throw createHttpError(404, 'Product not found.');

  const updateData = {};

  if (data.name !== undefined) updateData.name = String(data.name).trim();
  if (data.sku !== undefined) updateData.sku = String(data.sku).trim();
  if (data.description !== undefined) updateData.description = data.description ? String(data.description).trim() : null;
  if (data.category !== undefined) updateData.category = String(data.category).trim();
  if (data.salesPrice !== undefined) updateData.salesPrice = Number(data.salesPrice);
  if (data.costPrice !== undefined) updateData.costPrice = Number(data.costPrice);
  if (data.onHandQty !== undefined) updateData.onHandQty = Math.max(0, Number.parseInt(data.onHandQty, 10) || 0);
  if (data.reservedQty !== undefined) updateData.reservedQty = Math.max(0, Number.parseInt(data.reservedQty, 10) || 0);
  if (data.procurementStrategy !== undefined) {
    if (!VALID_STRATEGIES.includes(data.procurementStrategy)) throw createHttpError(400, 'Invalid procurementStrategy.');
    updateData.procurementStrategy = data.procurementStrategy;
  }
  if (data.procurementType !== undefined) {
    if (!VALID_PROCUREMENT_TYPES.includes(data.procurementType)) throw createHttpError(400, 'Invalid procurementType.');
    updateData.procurementType = data.procurementType;
  }
  if (data.reorderPoint !== undefined) updateData.reorderPoint = Math.max(0, Number.parseInt(data.reorderPoint, 10) || 0);
  if (data.vendorId !== undefined) {
    updateData.vendorId = data.vendorId ? parsePositiveInt(data.vendorId) : null;
  }
  if (data.status !== undefined) updateData.status = String(data.status).trim();
  if (data.type !== undefined) updateData.type = String(data.type).trim();

  try {
    const product = await prisma.product.update({
      where: { id },
      data: updateData,
      include: { vendor: true },
    });

    if (data.userId) {
      await auditService.createAuditLog({
        module: 'PRODUCT',
        action: 'UPDATE',
        referenceId: id,
        changedById: data.userId,
        beforeData: existing,
        afterData: updateData,
      });
    }

    return {
      ...product,
      freeToUseQty: product.onHandQty - product.reservedQty,
    };
  } catch (error) {
    if (error?.code === 'P2025') {
      throw createHttpError(404, 'Product not found.');
    }
    if (error?.code === 'P2002') {
      throw createHttpError(400, 'A product with this SKU already exists.');
    }
    throw error;
  }
};

/**
 * Delete product by ID
 */
const deleteProduct = async (id, userId) => {
  const existing = await prisma.product.findUnique({ where: { id } });
  if (!existing) throw createHttpError(404, 'Product not found.');

  try {
    await prisma.product.delete({
      where: { id },
    });

    if (userId) {
      await auditService.createAuditLog({
        module: 'PRODUCT',
        action: 'DELETE',
        referenceId: id,
        changedById: userId,
        beforeData: existing,
      });
    }

    return { message: 'Product deleted successfully.' };
  } catch (error) {
    if (error?.code === 'P2025') {
      throw createHttpError(404, 'Product not found.');
    }
    if (error?.code === 'P2003') {
      throw createHttpError(400, 'Cannot delete product because it is referenced by orders, BoMs, or stock ledger.');
    }
    throw error;
  }
};

module.exports = {
  getAllProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
};
