const prisma = require('../lib/prisma');

/**
 * Get all dashboard data in a single call
 */
const getDashboardData = async () => {
  const [
    salesOrdersByStatus,
    pendingDeliveries,
    purchaseOrdersByStatus,
    pendingReceipts,
    activeManufacturingOrders,
    allProducts,
    recentAuditLogs,
  ] = await Promise.all([
    prisma.salesOrder.groupBy({
      by: ['status'],
      _count: { id: true },
    }),
    prisma.salesOrder.count({
      where: {
        status: { in: ['CONFIRMED', 'PARTIALLY_DELIVERED'] },
      },
    }),
    prisma.purchaseOrder.groupBy({
      by: ['status'],
      _count: { id: true },
    }),
    prisma.purchaseOrder.count({
      where: {
        status: { in: ['CONFIRMED', 'PARTIALLY_RECEIVED'] },
      },
    }),
    prisma.manufacturingOrder.count({
      where: {
        status: { in: ['CONFIRMED', 'IN_PROGRESS'] },
      },
    }),
    prisma.product.findMany({
      select: {
        id: true,
        name: true,
        sku: true,
        onHandQty: true,
        reorderPoint: true,
      },
      orderBy: { onHandQty: 'asc' },
    }),
    prisma.auditLog.findMany({
      take: 20,
      orderBy: { createdAt: 'desc' },
      include: {
        changedBy: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
    }),
  ]);

  const lowStockAlerts = allProducts.filter((p) => p.onHandQty <= p.reorderPoint);

  return {
    salesOrdersByStatus: salesOrdersByStatus.map((s) => ({
      status: s.status,
      count: s._count.id,
    })),
    pendingDeliveries,
    purchaseOrdersByStatus: purchaseOrdersByStatus.map((p) => ({
      status: p.status,
      count: p._count.id,
    })),
    pendingReceipts,
    activeManufacturingOrders,
    lowStockAlerts,
    recentAuditLogs,
  };
};

module.exports = { getDashboardData };
