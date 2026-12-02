import { jsPDF } from 'jspdf';

const fmt = (val) => `Rs. ${Number(val || 0).toFixed(2)}`;

export const downloadInvoicePdf = (order) => {
  const doc = new jsPDF();
  const totals = order.totals || {};
  const lines = order.lines || [];

  // Header
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text('SHIV FURNITURE WORKS', 14, 20);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text('Tax Invoice / Sales Order', 14, 26);

  // Invoice Meta
  doc.setFontSize(10);
  doc.text(`Invoice No: ${order.invoiceNo || `#${order.id}`}`, 140, 20);
  doc.text(`Date: ${order.orderDate ? new Date(order.orderDate).toLocaleDateString('en-IN') : '-'}`, 140, 26);
  doc.text(`Status: ${(order.status || '').replace(/_/g, ' ')}`, 140, 32);

  // Divider
  doc.setDrawColor(200);
  doc.line(14, 38, 196, 38);

  // Customer Details
  doc.setFont('helvetica', 'bold');
  doc.text('Bill To:', 14, 46);
  doc.setFont('helvetica', 'normal');
  doc.text(order.customerName || '-', 14, 52);
  let y = 58;
  if (order.customerPhone) {
    doc.text(`Phone: ${order.customerPhone}`, 14, y);
    y += 6;
  }
  if (order.customerAddress) {
    const addrLines = doc.splitTextToSize(`Address: ${order.customerAddress}`, 120);
    doc.text(addrLines, 14, y);
    y += addrLines.length * 5 + 2;
  }

  y = Math.max(y + 4, 72);

  // Table Header
  doc.setFillColor(241, 245, 249);
  doc.rect(14, y, 182, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('#', 16, y + 5.5);
  doc.text('Product', 24, y + 5.5);
  doc.text('Qty', 92, y + 5.5, { align: 'right' });
  doc.text('Price', 115, y + 5.5, { align: 'right' });
  doc.text('Disc', 136, y + 5.5, { align: 'right' });
  doc.text('GST%', 154, y + 5.5, { align: 'right' });
  doc.text('Amount', 193, y + 5.5, { align: 'right' });
  y += 12;

  // Table Rows
  doc.setFont('helvetica', 'normal');
  let subTotal = 0;
  let totalDiscount = 0;
  let totalGST = 0;

  lines.forEach((line, idx) => {
    if (y > 260) {
      doc.addPage();
      y = 20;
    }
    const qty = Number(line.qty || 0);
    const price = Number(line.unitPrice || 0);
    const disc = Number(line.discount || 0);
    const gstPct = Number(line.gstPercent ?? 18);
    const base = price * qty;
    const taxable = Math.max(0, base - disc);
    const gstAmt = (taxable * gstPct) / 100;
    const amount = taxable + gstAmt;

    subTotal += base;
    totalDiscount += disc;
    totalGST += gstAmt;

    const name = doc.splitTextToSize(line.product?.name || `Product #${line.productId}`, 56)[0];
    doc.text(String(idx + 1), 16, y);
    doc.text(name, 24, y);
    doc.text(String(qty), 92, y, { align: 'right' });
    doc.text(price.toFixed(2), 115, y, { align: 'right' });
    doc.text(disc.toFixed(2), 136, y, { align: 'right' });
    doc.text(`${gstPct}%`, 154, y, { align: 'right' });
    doc.text(amount.toFixed(2), 193, y, { align: 'right' });
    y += 7;
  });

  const finalSub = totals.subTotal ?? subTotal;
  const finalDisc = totals.totalDiscount ?? totalDiscount;
  const finalGst = totals.totalGST ?? totalGST;
  const finalGrand = totals.grandTotal ?? finalSub - finalDisc + finalGst;
  const finalPaid = totals.paidAmount ?? Number(order.paidAmount || 0);
  const finalBalance = totals.balance ?? finalGrand - finalPaid;

  y += 4;
  doc.line(120, y, 196, y);
  y += 7;

  doc.setFontSize(9);
  doc.text('Sub Total:', 130, y);
  doc.text(fmt(finalSub), 193, y, { align: 'right' });
  y += 6;
  doc.text('Discount:', 130, y);
  doc.text(`- ${fmt(finalDisc)}`, 193, y, { align: 'right' });
  y += 6;
  doc.text('GST Total:', 130, y);
  doc.text(fmt(finalGst), 193, y, { align: 'right' });
  y += 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Grand Total:', 130, y);
  doc.text(fmt(finalGrand), 193, y, { align: 'right' });
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Paid (${order.paymentMethod || 'Cash'}):`, 130, y);
  doc.text(fmt(finalPaid), 193, y, { align: 'right' });
  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.text('Balance Due:', 130, y);
  doc.text(fmt(finalBalance), 193, y, { align: 'right' });

  if (order.notes) {
    y += 12;
    doc.setFont('helvetica', 'bold');
    doc.text('Notes:', 14, y);
    doc.setFont('helvetica', 'normal');
    doc.text(doc.splitTextToSize(order.notes, 180), 14, y + 5);
  }

  doc.save(`${order.invoiceNo || `Invoice-${order.id}`}.pdf`);
};

