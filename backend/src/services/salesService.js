const prisma = require('../lib/prisma');
const procurementService = require('./procurementService');
const { parsePositiveInt, createHttpError } = require('../lib/validation');

const soIncludes = {
  customer: true,
  lines: {
    include: {
      product: true,
    },
  },
  payments: {
    include: {
      recordedBy: {
        select: { id: true, name: true, email: true },
      },
    },
    orderBy: { paymentDate: 'desc' },
  },
  createdBy: {
    select: { id: true, name: true, email: true, role: true },
  },
};

/**
 * Authoritative GST & invoice totals calculation
 */
const computeOrderTotals = (order) => {
  const lines = order?.lines || [];
  let subTotal = 0;
  let totalDiscount = 0;
  let totalGST = 0;

  for (const line of lines) {
    const qty = Number(line.qty || 0);
    const unitPrice = Number(line.unitPrice || 0);
    const discount = Number(line.discount || 0);
    const gstPercent = Number(line.gstPercent ?? 18);
    const base = unitPrice * qty;
    const taxable = Math.max(0, base - discount);
    const gst = (taxable * gstPercent) / 100;

    subTotal += base;
    totalDiscount += discount;
    totalGST += gst;
  }

  const grandTotal = Number((subTotal - totalDiscount + totalGST).toFixed(2));
  const paidAmount = Number(Number(order?.paidAmount || 0).toFixed(2));
  const balance = Number((grandTotal - paidAmount).toFixed(2));

  return {
    subTotal: Number(subTotal.toFixed(2)),
    totalDiscount: Number(totalDiscount.toFixed(2)),
    totalGST: Number(totalGST.toFixed(2)),
    grandTotal,
    paidAmount,
    balance,
  };
};

const attachTotals = (order) => {
  if (!order) return null;
  return {
    ...order,
    totals: computeOrderTotals(order),
  };
};

const normalizeOrderLines = (lines) => {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw createHttpError(400, 'At least one sales order line is required.');
  }

  return lines.map((line) => {
    const productId = parsePositiveInt(line.productId);
    const qty = parsePositiveInt(line.qty);
    const unitPrice = Number(line.unitPrice);
    const gstPercent = line.gstPercent !== undefined ? Number(line.gstPercent) : 18;
    const discount = line.discount !== undefined ? Number(line.discount) : 0;

    if (!productId || !qty || !Number.isFinite(unitPrice) || unitPrice < 0) {
      throw createHttpError(400, 'Each sales line requires valid productId, positive qty, and non-negative unitPrice.');
    }

    return {
      productId,
      qty,
      unitPrice,
      gstPercent: Number.isFinite(gstPercent) && gstPercent >= 0 ? gstPercent : 18,
      discount: Number.isFinite(discount) && discount >= 0 ? discount : 0,
    };
  });
};

/**
 * Get all sales orders
 */
const getAllSalesOrders = async () => {
  const orders = await prisma.salesOrder.findMany({
    include: soIncludes,
    orderBy: { createdAt: 'desc' },
  });
  return orders.map(attachTotals);
};

/**
 * Get single sales order by ID
 */
const getSalesOrderById = async (id) => {
  const order = await prisma.salesOrder.findUnique({
    where: { id },
    include: soIncludes,
  });
  return attachTotals(order);
};

/**
 * Generate a unique invoice number: INV-YYYY-XXXXXX
 */
const generateInvoiceNo = async (tx = prisma) => {
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  const existing = await tx.salesOrder.findMany({
    where: { invoiceNo: { startsWith: prefix } },
    select: { invoiceNo: true },
  });

  let maxSeq = 0;
  for (const row of existing) {
    const suffix = row.invoiceNo?.slice(prefix.length);
    const num = Number.parseInt(suffix, 10);
    if (Number.isInteger(num) && num > maxSeq) {
      maxSeq = num;
    }
  }

  const seq = String(maxSeq + 1).padStart(6, '0');
  return `${prefix}${seq}`;
};

/**
 * Create a new sales order with lines
 */
const createSalesOrder = async ({
  customerId,
  customerName,
  customerPhone,
  customerAddress,
  invoiceNo,
  orderDate,
  paymentMethod,
  paidAmount,
  notes,
  lines,
  createdById,
}) => {
  const normalizedLines = normalizeOrderLines(lines);
  const parsedOrderDate = orderDate ? new Date(orderDate) : undefined;
  if (orderDate && Number.isNaN(parsedOrderDate.getTime())) {
    throw createHttpError(400, 'Invalid orderDate.');
  }
  const parsedCustomerId = customerId ? parsePositiveInt(customerId) : null;
  if (customerId && !parsedCustomerId) {
    throw createHttpError(400, 'Invalid customerId.');
  }

  try {
    const order = await prisma.$transaction(async (tx) => {
      const trimmedInvoice = invoiceNo ? String(invoiceNo).trim() : '';
      const resolvedInvoiceNo = trimmedInvoice || (await generateInvoiceNo(tx));

      let resolvedName = customerName;
      let resolvedPhone = customerPhone || null;
      let resolvedAddress = customerAddress || null;
      if (parsedCustomerId) {
        const cust = await tx.customer.findUnique({ where: { id: parsedCustomerId } });
        if (!cust) throw createHttpError(404, 'Customer not found.');
        resolvedName = resolvedName || cust.name;
        resolvedPhone = resolvedPhone ?? cust.phone;
        resolvedAddress = resolvedAddress ?? cust.address;
      }

      const initialPaid = paidAmount ? parseFloat(paidAmount) : 0;

      const so = await tx.salesOrder.create({
        data: {
          customerId: parsedCustomerId,
          customerName: resolvedName,
          customerPhone: resolvedPhone,
          customerAddress: resolvedAddress,
          invoiceNo: resolvedInvoiceNo,
          ...(parsedOrderDate ? { orderDate: parsedOrderDate } : {}),
          paymentMethod: paymentMethod || 'Cash',
          paidAmount: initialPaid,
          notes: notes || null,
          createdById,
          lines: {
            create: normalizedLines,
          },
          ...(initialPaid > 0
            ? {
                payments: {
                  create: {
                    amount: initialPaid,
                    paymentDate: parsedOrderDate || new Date(),
                    paymentMethod: paymentMethod || 'Cash',
                    reference: 'INITIAL_PAYMENT',
                    recordedById: createdById,
                  },
                },
              }
            : {}),
        },
        include: soIncludes,
      });

      await tx.auditLog.create({
        data: {
          module: 'SALES',
          action: 'CREATE',
          referenceId: so.id,
          changedById: createdById,
          afterData: { customerId: parsedCustomerId, customerName: resolvedName, invoiceNo: resolvedInvoiceNo, lines: normalizedLines },
        },
      });

      return so;
    });

    return attachTotals(order);
  } catch (error) {
    if (error?.code === 'P2002') {
      throw createHttpError(400, 'Invoice number already exists.');
    }
    throw error;
  }
};

/**
 * Update a draft sales order
 */
const updateSalesOrder = async (id, data) => {
  const existing = await prisma.salesOrder.findUnique({
    where: { id },
    include: { lines: true },
  });

  if (!existing) throw createHttpError(404, 'Sales order not found.');
  if (existing.status !== 'DRAFT') throw createHttpError(400, 'Only DRAFT orders can be updated.');

  const normalizedLines = data.lines !== undefined ? normalizeOrderLines(data.lines) : null;

  try {
    return await prisma.$transaction(async (tx) => {
      // Build scalar update payload
      const scalarUpdate = {};
      if (data.customerId !== undefined) {
        scalarUpdate.customerId = data.customerId ? parsePositiveInt(data.customerId) : null;
      }
      if (data.customerName !== undefined) scalarUpdate.customerName = data.customerName;
      if (data.customerPhone !== undefined) scalarUpdate.customerPhone = data.customerPhone || null;
      if (data.customerAddress !== undefined) scalarUpdate.customerAddress = data.customerAddress || null;
      if (data.invoiceNo !== undefined && data.invoiceNo !== null && String(data.invoiceNo).trim()) {
        scalarUpdate.invoiceNo = String(data.invoiceNo).trim();
      }
      if (data.orderDate !== undefined && data.orderDate) {
        const parsed = new Date(data.orderDate);
        if (Number.isNaN(parsed.getTime())) throw createHttpError(400, 'Invalid orderDate.');
        scalarUpdate.orderDate = parsed;
      }
      if (data.paymentMethod !== undefined) scalarUpdate.paymentMethod = data.paymentMethod;
      if (data.paidAmount !== undefined) scalarUpdate.paidAmount = parseFloat(data.paidAmount) || 0;
      if (data.notes !== undefined) scalarUpdate.notes = data.notes || null;

      if (Object.keys(scalarUpdate).length > 0) {
        await tx.salesOrder.update({ where: { id }, data: scalarUpdate });
      }

      // Replace lines if provided
      if (normalizedLines) {
        await tx.salesOrderLine.deleteMany({ where: { soId: id } });
        await tx.salesOrderLine.createMany({
          data: normalizedLines.map((line) => ({
            soId: id,
            ...line,
          })),
        });
      }

      await tx.auditLog.create({
        data: {
          module: 'SALES',
          action: 'UPDATE',
          referenceId: id,
          changedById: data.userId || existing.createdById,
          beforeData: existing,
          afterData: data,
        },
      });

      const updated = await tx.salesOrder.findUnique({
        where: { id },
        include: soIncludes,
      });
      return attachTotals(updated);
    });
  } catch (error) {
    if (error?.code === 'P2002') {
      throw createHttpError(400, 'Invoice number already exists.');
    }
    throw error;
  }
};

/**
 * Delete a draft sales order
 */
const deleteSalesOrder = async (id, userId) => {
  const existing = await prisma.salesOrder.findUnique({ where: { id } });

  if (!existing) throw createHttpError(404, 'Sales order not found.');
  if (existing.status !== 'DRAFT') throw createHttpError(400, 'Only DRAFT orders can be deleted.');

  await prisma.$transaction(async (tx) => {
    await tx.salesOrder.delete({ where: { id } });
    await tx.auditLog.create({
      data: {
        module: 'SALES',
        action: 'DELETE',
        referenceId: id,
        changedById: userId || existing.createdById,
        beforeData: existing,
      },
    });
  });

  return { message: 'Sales order deleted successfully.' };
};

/**
 * Confirm a sales order — reserves stock, triggers procurement for MTO shortfalls
 */
const confirmSalesOrder = async (id, userId) => {
  const so = await prisma.salesOrder.findUnique({
    where: { id },
    include: {
      lines: {
        include: { product: true },
      },
    },
  });

  if (!so) throw createHttpError(404, 'Sales order not found.');
  if (so.status !== 'DRAFT') throw createHttpError(400, 'Only DRAFT orders can be confirmed.');

  const procurementNeeds = [];

  await prisma.$transaction(async (tx) => {
    for (const line of so.lines) {
      const product = await tx.product.findUnique({ where: { id: line.productId } });
      const freeToUseQty = Math.max(0, product.onHandQty - product.reservedQty);

      if (freeToUseQty >= line.qty) {
        // Sufficient stock — reserve
        await tx.product.update({
          where: { id: product.id },
          data: { reservedQty: { increment: line.qty } },
        });
      } else if (product.procurementStrategy === 'MTO') {
        // MTO — reserve what's available, procurement for shortfall
        if (freeToUseQty > 0) {
          await tx.product.update({
            where: { id: product.id },
            data: { reservedQty: { increment: freeToUseQty } },
          });
        }
        const shortfall = line.qty - freeToUseQty;
        procurementNeeds.push({
          productId: product.id,
          qty: shortfall,
        });
      } else {
        // MTS — insufficient stock error
        throw createHttpError(
          400,
          `Insufficient stock for product "${product.name}". Available: ${freeToUseQty}, Requested: ${line.qty}`
        );
      }
    }

    await tx.salesOrder.update({
      where: { id },
      data: { status: 'CONFIRMED' },
    });

    await tx.auditLog.create({
      data: {
        module: 'SALES',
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
        reference: `SO-${id}`,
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

  const updatedOrder = await prisma.salesOrder.findUnique({
    where: { id },
    include: soIncludes,
  });

  return { order: attachTotals(updatedOrder), procurementNotifications };
};

/**
 * Deliver sales order lines (partial or full)
 */
const deliverSalesOrder = async (id, deliveryLines, userId) => {
  const so = await prisma.salesOrder.findUnique({
    where: { id },
    include: { lines: { include: { product: true } } },
  });

  if (!so) throw createHttpError(404, 'Sales order not found.');
  if (!['CONFIRMED', 'PARTIALLY_DELIVERED'].includes(so.status)) {
    throw createHttpError(400, 'Order must be CONFIRMED or PARTIALLY_DELIVERED to deliver.');
  }

  await prisma.$transaction(async (tx) => {
    for (const item of deliveryLines) {
      const lineId = parsePositiveInt(item.lineId);
      const deliverQty = parsePositiveInt(item.deliverQty);
      if (!lineId || !deliverQty) {
        throw createHttpError(400, 'Each delivery line requires valid lineId and positive deliverQty.');
      }

      const line = so.lines.find((l) => l.id === lineId);
      if (!line) throw createHttpError(404, `Sales order line ${lineId} not found.`);

      const remainingQty = line.qty - line.deliveredQty;
      if (deliverQty > remainingQty) {
        throw createHttpError(
          400,
          `Cannot deliver ${deliverQty} units for line ${lineId}. Remaining: ${remainingQty}`
        );
      }

      const product = await tx.product.findUnique({ where: { id: line.productId } });
      if (product.onHandQty < deliverQty) {
        throw createHttpError(
          400,
          `Insufficient on-hand stock for "${product.name}". On hand: ${product.onHandQty}, Requested: ${deliverQty}`
        );
      }

      // Update delivered qty
      await tx.salesOrderLine.update({
        where: { id: lineId },
        data: { deliveredQty: { increment: deliverQty } },
      });

      // Decrease on-hand and clamp reserved decrement so reservedQty never goes negative
      const releaseReserved = Math.min(product.reservedQty, deliverQty);
      await tx.product.update({
        where: { id: line.productId },
        data: {
          onHandQty: { decrement: deliverQty },
          reservedQty: { decrement: releaseReserved },
        },
      });

      // Stock ledger entry
      await tx.stockLedger.create({
        data: {
          productId: line.productId,
          movementType: 'SALE',
          qtyChange: -deliverQty,
          reference: `SO-${id}`,
          referenceType: 'SALES_ORDER',
          createdById: userId,
        },
      });
    }

    // Check if all lines fully delivered
    const updatedLines = await tx.salesOrderLine.findMany({ where: { soId: id } });
    const allDelivered = updatedLines.every((l) => l.deliveredQty >= l.qty);
    const newStatus = allDelivered ? 'FULLY_DELIVERED' : 'PARTIALLY_DELIVERED';

    await tx.salesOrder.update({
      where: { id },
      data: { status: newStatus },
    });

    await tx.auditLog.create({
      data: {
        module: 'SALES',
        action: 'DELIVER',
        referenceId: id,
        changedById: userId,
        afterData: { deliveryLines, newStatus },
      },
    });
  });

  const deliveredOrder = await prisma.salesOrder.findUnique({
    where: { id },
    include: soIncludes,
  });
  return attachTotals(deliveredOrder);
};

/**
 * Cancel a sales order — releases reserved stock if the order was confirmed
 */
const cancelSalesOrder = async (id, userId) => {
  const so = await prisma.salesOrder.findUnique({
    where: { id },
    include: { lines: true },
  });

  if (!so) throw createHttpError(404, 'Sales order not found.');
  if (['CANCELLED', 'FULLY_DELIVERED'].includes(so.status)) {
    throw createHttpError(400, 'Cannot cancel a CANCELLED or FULLY_DELIVERED order.');
  }

  await prisma.$transaction(async (tx) => {
    if (['CONFIRMED', 'PARTIALLY_DELIVERED'].includes(so.status)) {
      for (const line of so.lines) {
        const unreserveQty = line.qty - line.deliveredQty;
        if (unreserveQty > 0) {
          const product = await tx.product.findUnique({ where: { id: line.productId } });
          const releaseQty = Math.min(product.reservedQty, unreserveQty);
          if (releaseQty > 0) {
            await tx.product.update({
              where: { id: line.productId },
              data: { reservedQty: { decrement: releaseQty } },
            });
          }
        }
      }
    }

    await tx.salesOrder.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    await tx.auditLog.create({
      data: {
        module: 'SALES',
        action: 'CANCEL',
        referenceId: id,
        changedById: userId,
        beforeData: { status: so.status },
        afterData: { status: 'CANCELLED' },
      },
    });
  });

  const cancelledOrder = await prisma.salesOrder.findUnique({
    where: { id },
    include: soIncludes,
  });
  return attachTotals(cancelledOrder);
};

module.exports = {
  soIncludes,
  computeOrderTotals,
  attachTotals,
  getAllSalesOrders,
  getSalesOrderById,
  createSalesOrder,
  updateSalesOrder,
  deleteSalesOrder,
  confirmSalesOrder,
  deliverSalesOrder,
  cancelSalesOrder,
};
