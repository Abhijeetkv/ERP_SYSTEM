const prisma = require('../lib/prisma');
const { computeOrderTotals } = require('./salesService');
const { createHttpError } = require('../lib/validation');

const parseDateRange = (startDate, endDate) => {
  const range = {};
  if (startDate) {
    const start = new Date(startDate);
    if (Number.isNaN(start.getTime())) throw createHttpError(400, 'Invalid startDate.');
    range.gte = start;
  }
  if (endDate) {
    const end = new Date(endDate);
    if (Number.isNaN(end.getTime())) throw createHttpError(400, 'Invalid endDate.');
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(endDate))) {
      end.setHours(23, 59, 59, 999);
    }
    range.lte = end;
  }
  return Object.keys(range).length > 0 ? range : undefined;
};

const getSalesReport = async ({ startDate, endDate }) => {
  const dateFilter = parseDateRange(startDate, endDate);
  const orders = await prisma.salesOrder.findMany({
    where: dateFilter ? { orderDate: dateFilter } : undefined,
    include: {
      lines: { include: { product: true } },
    },
    orderBy: { orderDate: 'desc' },
  });

  const rows = orders.map((o) => {
    const t = computeOrderTotals(o);
    return {
      id: o.id,
      invoiceNo: o.invoiceNo || `#${o.id}`,
      customerName: o.customerName,
      orderDate: o.orderDate,
      status: o.status,
      subTotal: t.subTotal,
      discount: t.totalDiscount,
      gst: t.totalGST,
      grandTotal: t.grandTotal,
      paidAmount: t.paidAmount,
      balance: t.balance,
    };
  });

  const active = rows.filter((r) => r.status !== 'CANCELLED');
  const summary = {
    totalOrders: rows.length,
    activeOrders: active.length,
    totalRevenue: Number(active.reduce((s, r) => s + r.grandTotal, 0).toFixed(2)),
    totalGST: Number(active.reduce((s, r) => s + r.gst, 0).toFixed(2)),
    totalCollected: Number(active.reduce((s, r) => s + r.paidAmount, 0).toFixed(2)),
    totalOutstanding: Number(active.reduce((s, r) => s + Math.max(0, r.balance), 0).toFixed(2)),
  };

  return { summary, rows };
};

const getPurchaseReport = async ({ startDate, endDate }) => {
  const dateFilter = parseDateRange(startDate, endDate);
  const orders = await prisma.purchaseOrder.findMany({
    where: dateFilter ? { orderDate: dateFilter } : undefined,
    include: {
      vendor: true,
      lines: { include: { product: true } },
    },
    orderBy: { orderDate: 'desc' },
  });

  const rows = orders.map((o) => {
    const orderedQty = o.lines.reduce((s, l) => s + l.qty, 0);
    const receivedQty = o.lines.reduce((s, l) => s + l.receivedQty, 0);
    const totalCost = Number(
      o.lines.reduce((s, l) => s + Number(l.unitCost) * l.qty, 0).toFixed(2)
    );
    return {
      id: o.id,
      vendorName: o.vendor?.name || '-',
      orderDate: o.orderDate,
      status: o.status,
      lineCount: o.lines.length,
      orderedQty,
      receivedQty,
      totalCost,
    };
  });

  const active = rows.filter((r) => r.status !== 'CANCELLED');
  const summary = {
    totalOrders: rows.length,
    totalSpend: Number(active.reduce((s, r) => s + r.totalCost, 0).toFixed(2)),
    totalOrderedQty: active.reduce((s, r) => s + r.orderedQty, 0),
    totalReceivedQty: active.reduce((s, r) => s + r.receivedQty, 0),
  };

  return { summary, rows };
};

const getInventoryValuationReport = async () => {
  const products = await prisma.product.findMany({
    include: { vendor: true },
    orderBy: { name: 'asc' },
  });

  const rows = products.map((p) => {
    const costPrice = Number(p.costPrice);
    const salesPrice = Number(p.salesPrice);
    const freeToUseQty = p.onHandQty - p.reservedQty;
    const costValue = Number((p.onHandQty * costPrice).toFixed(2));
    const retailValue = Number((p.onHandQty * salesPrice).toFixed(2));
    return {
      id: p.id,
      name: p.name,
      sku: p.sku,
      category: p.category,
      onHandQty: p.onHandQty,
      reservedQty: p.reservedQty,
      freeToUseQty,
      costPrice,
      salesPrice,
      costValue,
      retailValue,
    };
  });

  const summary = {
    totalSkus: rows.length,
    totalUnits: rows.reduce((s, r) => s + r.onHandQty, 0),
    totalCostValue: Number(rows.reduce((s, r) => s + r.costValue, 0).toFixed(2)),
    totalRetailValue: Number(rows.reduce((s, r) => s + r.retailValue, 0).toFixed(2)),
  };

  return { summary, rows };
};

const getGstSummaryReport = async ({ startDate, endDate }) => {
  const dateFilter = parseDateRange(startDate, endDate);
  const orders = await prisma.salesOrder.findMany({
    where: {
      status: { not: 'CANCELLED' },
      ...(dateFilter ? { orderDate: dateFilter } : {}),
    },
    include: { lines: true },
  });

  const byRate = new Map();
  let totalTaxable = 0;
  let totalGST = 0;

  for (const order of orders) {
    for (const line of order.lines) {
      const rate = Number(line.gstPercent ?? 18);
      const base = Number(line.unitPrice) * line.qty;
      const taxable = Math.max(0, base - Number(line.discount || 0));
      const gstAmt = (taxable * rate) / 100;

      totalTaxable += taxable;
      totalGST += gstAmt;

      const cur = byRate.get(rate) || { gstRate: rate, lineCount: 0, taxableValue: 0, gstAmount: 0 };
      cur.lineCount += 1;
      cur.taxableValue = Number((cur.taxableValue + taxable).toFixed(2));
      cur.gstAmount = Number((cur.gstAmount + gstAmt).toFixed(2));
      byRate.set(rate, cur);
    }
  }

  const rows = Array.from(byRate.values()).sort((a, b) => a.gstRate - b.gstRate);
  const summary = {
    invoiceCount: orders.length,
    totalTaxableValue: Number(totalTaxable.toFixed(2)),
    totalGSTAmount: Number(totalGST.toFixed(2)),
    totalInvoiceValue: Number((totalTaxable + totalGST).toFixed(2)),
  };

  return { summary, rows };
};

const getManufacturingReport = async ({ startDate, endDate }) => {
  const dateFilter = parseDateRange(startDate, endDate);
  const orders = await prisma.manufacturingOrder.findMany({
    where: dateFilter ? { createdAt: dateFilter } : undefined,
    include: {
      product: true,
      assignedTo: { select: { id: true, name: true } },
      workOrders: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  const rows = orders.map((mo) => {
    const doneWOs = mo.workOrders.filter((w) => w.status === 'DONE').length;
    const totalMins = mo.workOrders.reduce((s, w) => s + w.durationMins, 0);
    return {
      id: mo.id,
      productName: mo.product?.name || '-',
      sku: mo.product?.sku || '-',
      qty: mo.qty,
      status: mo.status,
      assignedTo: mo.assignedTo?.name || 'Unassigned',
      workOrdersDone: `${doneWOs}/${mo.workOrders.length}`,
      estimatedMins: totalMins,
      createdAt: mo.createdAt,
    };
  });

  const summary = {
    totalOrders: rows.length,
    completedOrders: rows.filter((r) => r.status === 'DONE').length,
    activeOrders: rows.filter((r) => ['CONFIRMED', 'IN_PROGRESS'].includes(r.status)).length,
    totalUnitsCompleted: rows.filter((r) => r.status === 'DONE').reduce((s, r) => s + r.qty, 0),
  };

  return { summary, rows };
};

const getLowStockReport = async () => {
  const products = await prisma.product.findMany({
    include: { vendor: true },
    orderBy: { onHandQty: 'asc' },
  });

  const rows = products
    .filter((p) => p.onHandQty <= p.reorderPoint)
    .map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      category: p.category,
      onHandQty: p.onHandQty,
      reservedQty: p.reservedQty,
      reorderPoint: p.reorderPoint,
      shortfall: Math.max(0, p.reorderPoint - p.onHandQty),
      strategy: p.procurementStrategy,
      type: p.procurementType,
      vendorName: p.vendor?.name || '-',
    }));

  const summary = {
    lowStockCount: rows.length,
    outOfStockCount: rows.filter((r) => r.onHandQty <= 0).length,
    totalDeficitUnits: rows.reduce((s, r) => s + r.shortfall, 0),
  };

  return { summary, rows };
};

const getPaymentsReport = async ({ startDate, endDate }) => {
  const dateFilter = parseDateRange(startDate, endDate);
  const [payments, orders] = await Promise.all([
    prisma.payment.findMany({
      where: dateFilter ? { paymentDate: dateFilter } : undefined,
      include: {
        salesOrder: { select: { id: true, invoiceNo: true, customerName: true } },
        recordedBy: { select: { id: true, name: true } },
      },
      orderBy: { paymentDate: 'desc' },
    }),
    prisma.salesOrder.findMany({
      where: { status: { not: 'CANCELLED' } },
      include: { lines: true },
      orderBy: { orderDate: 'desc' },
    }),
  ]);

  const paymentRows = payments.map((p) => ({
    id: p.id,
    invoiceNo: p.salesOrder?.invoiceNo || `#${p.salesOrderId}`,
    customerName: p.salesOrder?.customerName || '-',
    paymentDate: p.paymentDate,
    paymentMethod: p.paymentMethod,
    reference: p.reference || '-',
    amount: Number(p.amount),
    recordedBy: p.recordedBy?.name || '-',
  }));

  const outstandingRows = orders
    .map((o) => {
      const t = computeOrderTotals(o);
      return {
        id: o.id,
        invoiceNo: o.invoiceNo || `#${o.id}`,
        customerName: o.customerName,
        orderDate: o.orderDate,
        status: o.status,
        grandTotal: t.grandTotal,
        paidAmount: t.paidAmount,
        balance: t.balance,
      };
    })
    .filter((o) => o.balance > 0);

  const summary = {
    paymentsCount: paymentRows.length,
    totalReceived: Number(paymentRows.reduce((s, p) => s + p.amount, 0).toFixed(2)),
    outstandingInvoices: outstandingRows.length,
    totalOutstanding: Number(outstandingRows.reduce((s, o) => s + o.balance, 0).toFixed(2)),
  };

  return { summary, rows: paymentRows, outstandingRows };
};

module.exports = {
  getSalesReport,
  getPurchaseReport,
  getInventoryValuationReport,
  getGstSummaryReport,
  getManufacturingReport,
  getLowStockReport,
  getPaymentsReport,
};

