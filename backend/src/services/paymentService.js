const prisma = require('../lib/prisma');
const { createHttpError } = require('../lib/validation');
const { computeOrderTotals, attachTotals, soIncludes } = require('./salesService');

const getPaymentsForOrder = async (salesOrderId) => {
  const so = await prisma.salesOrder.findUnique({ where: { id: salesOrderId } });
  if (!so) throw createHttpError(404, 'Sales order not found.');

  return prisma.payment.findMany({
    where: { salesOrderId },
    include: {
      recordedBy: {
        select: { id: true, name: true, email: true },
      },
    },
    orderBy: { paymentDate: 'desc' },
  });
};

const recordPayment = async ({
  salesOrderId,
  amount,
  paymentDate,
  paymentMethod,
  reference,
  notes,
  userId,
}) => {
  const parsedAmount = Number(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    throw createHttpError(400, 'Payment amount must be greater than 0.');
  }

  const parsedDate = paymentDate ? new Date(paymentDate) : new Date();
  if (Number.isNaN(parsedDate.getTime())) {
    throw createHttpError(400, 'Invalid paymentDate.');
  }

  return prisma.$transaction(async (tx) => {
    const so = await tx.salesOrder.findUnique({
      where: { id: salesOrderId },
      include: { lines: true },
    });

    if (!so) throw createHttpError(404, 'Sales order not found.');
    if (so.status === 'CANCELLED') {
      throw createHttpError(400, 'Cannot record payment for a CANCELLED order.');
    }

    const totals = computeOrderTotals(so);
    if (totals.balance <= 0) {
      throw createHttpError(400, 'Invoice is already fully paid.');
    }
    if (parsedAmount > totals.balance + 0.01) {
      throw createHttpError(
        400,
        `Payment amount (₹${parsedAmount.toFixed(2)}) exceeds outstanding balance (₹${totals.balance.toFixed(2)}).`
      );
    }

    const payment = await tx.payment.create({
      data: {
        salesOrderId,
        amount: Number(parsedAmount.toFixed(2)),
        paymentDate: parsedDate,
        paymentMethod: paymentMethod ? String(paymentMethod).trim() : 'Cash',
        reference: reference ? String(reference).trim() : null,
        notes: notes ? String(notes).trim() : null,
        recordedById: userId,
      },
      include: {
        recordedBy: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    const newPaidAmount = Number((Number(so.paidAmount || 0) + parsedAmount).toFixed(2));
    await tx.salesOrder.update({
      where: { id: salesOrderId },
      data: {
        paidAmount: newPaidAmount,
        paymentMethod: paymentMethod ? String(paymentMethod).trim() : so.paymentMethod,
      },
    });

    await tx.auditLog.create({
      data: {
        module: 'PAYMENT',
        action: 'RECORD',
        referenceId: salesOrderId,
        changedById: userId,
        beforeData: { paidAmount: Number(so.paidAmount || 0), balance: totals.balance },
        afterData: {
          paymentId: payment.id,
          amount: Number(parsedAmount.toFixed(2)),
          paymentMethod: payment.paymentMethod,
          reference: payment.reference,
          newPaidAmount,
        },
      },
    });

    const updatedOrder = await tx.salesOrder.findUnique({
      where: { id: salesOrderId },
      include: soIncludes,
    });

    return {
      payment,
      order: attachTotals(updatedOrder),
    };
  });
};

module.exports = {
  getPaymentsForOrder,
  recordPayment,
};

