import { useEffect, useState, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  FiPlus,
  FiEdit2,
  FiTrash2,
  FiCheck,
  FiX,
  FiUser,
  FiFileText,
  FiShoppingCart,
  FiCreditCard,
  FiTruck,
  FiPrinter,
  FiDownload,
  FiSearch,
  FiDollarSign,
} from 'react-icons/fi';
import StatusBadge from '../components/StatusBadge';
import {
  getSalesOrders,
  createSalesOrder,
  updateSalesOrder,
  deleteSalesOrder,
  confirmSalesOrder,
  deliverSalesOrder,
  cancelSalesOrder,
  recordOrderPayment,
} from '../api/sales';
import { getProducts } from '../api/products';
import { getCustomers } from '../api/customers';
import DataTable from '../components/DataTable';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import Pagination from '../components/Pagination';
import SearchableSelect from '../components/SearchableSelect';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatDate } from '../utils/format';
import { downloadInvoicePdf } from '../utils/invoicePdf';

const PAGE_SIZE = 10;
const todayISO = () => new Date().toISOString().slice(0, 10);
const EMPTY_LINE = { productId: '', qty: 1, unitPrice: '', gstPercent: 18, discount: 0 };
const PAYMENT_METHODS = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Credit'];

// ─── Live calculation helpers for unsaved draft input preview ──────────────────
const calcLine = (line) => {
  const base = (parseFloat(line.unitPrice) || 0) * (parseInt(line.qty, 10) || 0);
  const disc = parseFloat(line.discount) || 0;
  const taxable = Math.max(0, base - disc);
  const gst = (taxable * (parseFloat(line.gstPercent) || 0)) / 100;
  return { base, disc, taxable, gst, amount: taxable + gst };
};

const calcDraftTotals = (lines, paidAmount) => {
  let subTotal = 0;
  let totalDiscount = 0;
  let totalGST = 0;
  for (const l of lines) {
    const c = calcLine(l);
    subTotal += c.base;
    totalDiscount += c.disc;
    totalGST += c.gst;
  }
  const grandTotal = subTotal - totalDiscount + totalGST;
  const balance = grandTotal - (parseFloat(paidAmount) || 0);
  return { subTotal, totalDiscount, totalGST, grandTotal, balance };
};

const getOrderTotals = (order) => {
  if (order?.totals) return order.totals;
  const t = calcDraftTotals(order?.lines || [], order?.paidAmount || 0);
  return { ...t, paidAmount: Number(order?.paidAmount || 0) };
};

// ─── Invoice Modal (Create / Edit Draft) ───────────────────────────────────────
const InvoiceModal = ({ isOpen, onClose, order, products, customers, onSaved }) => {
  const isEdit = Boolean(order);

  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [paidAmount, setPaidAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([{ ...EMPTY_LINE }]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (order) {
      setCustomerId(order.customerId ? String(order.customerId) : '');
      setCustomerName(order.customerName || '');
      setCustomerPhone(order.customerPhone || '');
      setCustomerAddress(order.customerAddress || '');
      setInvoiceNo(order.invoiceNo || '');
      setInvoiceDate(order.orderDate ? order.orderDate.slice(0, 10) : todayISO());
      setPaymentMethod(order.paymentMethod || 'Cash');
      setPaidAmount(String(order.paidAmount ?? 0));
      setNotes(order.notes || '');
      setLines(
        order.lines?.length
          ? order.lines.map((l) => ({
              productId: String(l.productId),
              qty: l.qty,
              unitPrice: l.unitPrice,
              gstPercent: Number(l.gstPercent ?? 18),
              discount: Number(l.discount ?? 0),
            }))
          : [{ ...EMPTY_LINE }]
      );
    } else {
      setCustomerId('');
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setInvoiceNo('');
      setInvoiceDate(todayISO());
      setPaymentMethod('Cash');
      setPaidAmount('0');
      setNotes('');
      setLines([{ ...EMPTY_LINE }]);
    }
  }, [isOpen, order]);

  const totals = calcDraftTotals(lines, paidAmount);

  const handleLineChange = (idx, field, value) => {
    setLines((prev) => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], [field]: value };
      if (field === 'productId' && value) {
        const product = products.find((p) => String(p.id) === String(value));
        if (product) updated[idx].unitPrice = product.salesPrice;
      }
      return updated;
    });
  };

  const addLine = () => setLines((prev) => [...prev, { ...EMPTY_LINE }]);
  const removeLine = (idx) => {
    if (lines.length > 1) setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleClear = () => {
    setCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setInvoiceDate(todayISO());
    setPaymentMethod('Cash');
    setPaidAmount('0');
    setNotes('');
    setLines([{ ...EMPTY_LINE }]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!customerName.trim()) {
      toast.error('Customer name is required.');
      return;
    }
    const validLines = lines.filter((l) => l.productId && l.qty > 0 && l.unitPrice !== '');
    if (!validLines.length) {
      toast.error('At least one valid line item is required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        customerId: customerId ? parseInt(customerId, 10) : null,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim() || null,
        customerAddress: customerAddress.trim() || null,
        invoiceNo: invoiceNo.trim() || null,
        orderDate: invoiceDate || undefined,
        paymentMethod,
        paidAmount: parseFloat(paidAmount) || 0,
        notes: notes.trim() || null,
        lines: validLines.map((l) => ({
          productId: parseInt(l.productId, 10),
          qty: parseInt(l.qty, 10),
          unitPrice: parseFloat(l.unitPrice),
          gstPercent: parseFloat(l.gstPercent) || 0,
          discount: parseFloat(l.discount) || 0,
        })),
      };

      if (isEdit) {
        await updateSalesOrder(order.id, payload);
        toast.success('Sales order updated!');
      } else {
        await createSalesOrder(payload);
        toast.success('Sales order created!');
      }
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to save order.');
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    if (!saving) onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, saving, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 py-8">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={handleClose} />

      <div className="relative w-full max-w-7xl rounded-2xl bg-gray-50 shadow-2xl">
        <div className="flex items-center justify-between rounded-t-2xl border-b border-gray-200 bg-white px-6 py-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {isEdit ? `Edit Invoice #${order?.invoiceNo || order?.id}` : 'Create Invoice'}
            </h2>
            <p className="text-xs text-slate-500">Add customer, items and generate invoice</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={saving}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-30"
          >
            <FiX className="h-5 w-5" />
          </button>
        </div>

        <form id="invoice-form" onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-[1fr_1fr_280px]">
            <div className="space-y-4">
              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-indigo-600">
                  <FiUser className="h-4 w-4" /> Customer Details
                </h3>
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Select Saved Customer</label>
                    <SearchableSelect
                      options={customers}
                      value={customerId}
                      onChange={(val, cust) => {
                        setCustomerId(val);
                        if (cust) {
                          setCustomerName(cust.name || '');
                          setCustomerPhone(cust.phone || '');
                          setCustomerAddress(cust.address || '');
                        }
                      }}
                      placeholder="Optional — or type walk-in below"
                      searchPlaceholder="Search customers..."
                      getOptionLabel={(c) => `${c.name}${c.phone ? ` (${c.phone})` : ''}`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Customer Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Walk In Customer"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Mobile No.</label>
                    <input
                      type="text"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="e.g. 9876543210"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Address</label>
                    <textarea
                      value={customerAddress}
                      onChange={(e) => setCustomerAddress(e.target.value)}
                      placeholder="Customer address..."
                      rows={2}
                      className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-indigo-600">
                  <FiFileText className="h-4 w-4" /> Invoice Details
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Date</label>
                    <input
                      type="date"
                      value={invoiceDate}
                      onChange={(e) => setInvoiceDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Invoice No.</label>
                    <input
                      type="text"
                      value={invoiceNo}
                      onChange={(e) => setInvoiceNo(e.target.value)}
                      placeholder="Auto Generated"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    />
                    <p className="mt-0.5 text-center text-[10px] text-indigo-400">( Auto Generated )</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-indigo-600">
                <FiShoppingCart className="h-4 w-4" /> Product Details
              </h3>

              <div className="overflow-x-auto">
                <table className="min-w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="w-6 pb-2 pr-2">#</th>
                      <th className="pb-2 pr-2">Product Name</th>
                      <th className="w-14 pb-2 pr-2">Qty</th>
                      <th className="w-20 pb-2 pr-2">Price (₹)</th>
                      <th className="w-16 pb-2 pr-2">GST %</th>
                      <th className="w-20 pb-2 pr-2">Disc (₹)</th>
                      <th className="w-20 pb-2 pr-2 text-right">Amount</th>
                      <th className="w-6 pb-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lines.map((line, idx) => {
                      const { amount } = calcLine(line);
                      return (
                        <tr key={idx}>
                          <td className="py-1.5 pr-2 text-slate-400">{idx + 1}</td>
                          <td className="py-1.5 pr-2">
                            <select
                              value={line.productId}
                              onChange={(e) => handleLineChange(idx, 'productId', e.target.value)}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                              required
                            >
                              <option value="">Product...</option>
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.procurementStrategy} • Free: {p.onHandQty - p.reservedQty})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 pr-2">
                            <input
                              type="number"
                              min="1"
                              value={line.qty}
                              onChange={(e) => handleLineChange(idx, 'qty', e.target.value)}
                              className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                            />
                          </td>
                          <td className="py-1.5 pr-2">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={line.unitPrice}
                              onChange={(e) => handleLineChange(idx, 'unitPrice', e.target.value)}
                              placeholder="0.00"
                              className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                            />
                          </td>
                          <td className="py-1.5 pr-2">
                            <select
                              value={line.gstPercent}
                              onChange={(e) => handleLineChange(idx, 'gstPercent', e.target.value)}
                              className="w-full rounded border border-slate-300 bg-white px-1.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                            >
                              {[0, 5, 12, 18, 28].map((r) => (
                                <option key={r} value={r}>
                                  {r}%
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 pr-2">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={line.discount}
                              onChange={(e) => handleLineChange(idx, 'discount', e.target.value)}
                              className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                            />
                          </td>
                          <td className="py-1.5 pr-2 text-right font-semibold text-slate-700">
                            ₹{amount.toFixed(2)}
                          </td>
                          <td className="py-1.5">
                            <button
                              type="button"
                              onClick={() => removeLine(idx)}
                              disabled={lines.length === 1}
                              className="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-500 disabled:opacity-30"
                            >
                              <FiTrash2 className="h-3 w-3" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <button
                type="button"
                onClick={addLine}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-600 transition hover:bg-indigo-100"
              >
                <FiPlus className="h-3.5 w-3.5" /> Add Row
              </button>

              <div className="mt-4 grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Notes</label>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add any notes here..."
                    rows={4}
                    className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  />
                </div>
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Sub Total</span>
                    <span>₹{totals.subTotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-red-500">
                    <span>Total Discount</span>
                    <span>₹{totals.totalDiscount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Total GST</span>
                    <span>₹{totals.totalGST.toFixed(2)}</span>
                  </div>
                  <div className="mt-2 flex justify-between border-t border-slate-300 pt-2 text-sm font-bold text-indigo-600">
                    <span>Grand Total (₹)</span>
                    <span>₹{totals.grandTotal.toFixed(2)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-indigo-600">
                  <FiCreditCard className="h-4 w-4" /> Payment Details
                </h3>
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Payment Method</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Paid Amount (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>
                  <div className="rounded-lg bg-green-50 p-3">
                    <p className="text-xs font-medium text-slate-600">Balance Amount (₹)</p>
                    <p
                      className={`mt-1 text-2xl font-bold ${
                        totals.balance < 0 ? 'text-red-500' : 'text-green-600'
                      }`}
                    >
                      {totals.balance.toFixed(2)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-b-2xl border-t border-gray-200 bg-white px-6 py-4">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-green-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-green-700 disabled:opacity-50"
            >
              {saving && <LoadingSpinner size={14} className="text-white" />}
              {saving ? 'Saving…' : isEdit ? 'Update Invoice' : 'Save Invoice'}
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={handleClose}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <FiX className="h-4 w-4" /> Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ─── Deliver Sales Order Modal ─────────────────────────────────────────────────
const DeliverModal = ({ isOpen, onClose, order, onDelivered }) => {
  const [quantities, setQuantities] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !order) return;
    const init = {};
    for (const line of order.lines || []) {
      const remaining = Math.max(0, line.qty - (line.deliveredQty || 0));
      init[line.id] = remaining > 0 ? String(remaining) : '0';
    }
    setQuantities(init);
  }, [isOpen, order]);

  if (!order) return null;

  const fillAllRemaining = () => {
    const next = {};
    for (const line of order.lines || []) {
      next[line.id] = String(Math.max(0, line.qty - (line.deliveredQty || 0)));
    }
    setQuantities(next);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const deliveryLines = [];

    for (const line of order.lines || []) {
      const remaining = Math.max(0, line.qty - (line.deliveredQty || 0));
      const val = parseInt(quantities[line.id] || '0', 10);
      if (Number.isNaN(val) || val < 0) {
        toast.error(`Invalid delivery quantity for ${line.product?.name || 'item'}.`);
        return;
      }
      if (val > remaining) {
        toast.error(`Cannot deliver ${val} for ${line.product?.name}. Remaining: ${remaining}.`);
        return;
      }
      if (val > 0) {
        deliveryLines.push({ lineId: line.id, deliverQty: val });
      }
    }

    if (deliveryLines.length === 0) {
      toast.error('Enter a delivery quantity greater than 0 for at least one item.');
      return;
    }

    setSubmitting(true);
    try {
      await deliverSalesOrder(order.id, deliveryLines);
      toast.success(`Delivery recorded for ${order.invoiceNo || `Order #${order.id}`}!`);
      onDelivered();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to deliver sales order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={`Deliver Sales Order — ${order.invoiceNo || `#${order.id}`}`}
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="deliver-so-form"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {submitting && <LoadingSpinner size={14} className="text-white" />}
            {submitting ? 'Delivering…' : 'Confirm Delivery'}
          </button>
        </>
      }
    >
      <form id="deliver-so-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <div>
            Customer: <span className="font-semibold text-slate-900">{order.customerName}</span>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={order.status} />
            <button
              type="button"
              onClick={fillAllRemaining}
              className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
            >
              Fill All Remaining
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5 text-right">Ordered</th>
                <th className="px-4 py-2.5 text-right">Delivered</th>
                <th className="px-4 py-2.5 text-right">Remaining</th>
                <th className="px-4 py-2.5 text-right">On Hand</th>
                <th className="px-4 py-2.5 text-right">Deliver Now</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(order.lines || []).map((line) => {
                const delivered = line.deliveredQty || 0;
                const remaining = Math.max(0, line.qty - delivered);
                return (
                  <tr key={line.id}>
                    <td className="px-4 py-3 font-medium text-slate-800">{line.product?.name}</td>
                    <td className="px-4 py-3 text-right">{line.qty}</td>
                    <td className="px-4 py-3 text-right font-medium text-emerald-600">{delivered}</td>
                    <td className="px-4 py-3 text-right font-semibold text-amber-600">{remaining}</td>
                    <td className="px-4 py-3 text-right text-slate-500">{line.product?.onHandQty ?? '-'}</td>
                    <td className="px-4 py-3 text-right">
                      <input
                        type="number"
                        min="0"
                        max={remaining}
                        disabled={remaining === 0}
                        value={quantities[line.id] ?? '0'}
                        onChange={(e) =>
                          setQuantities((prev) => ({ ...prev, [line.id]: e.target.value }))
                        }
                        className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-right text-xs outline-none focus:border-indigo-500 disabled:bg-slate-100"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </form>
    </Modal>
  );
};

// ─── Printable & PDF Invoice Preview Modal ─────────────────────────────────────
const InvoicePreviewModal = ({ isOpen, onClose, order }) => {
  if (!order) return null;
  const totals = getOrderTotals(order);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Invoice ${order.invoiceNo || `#${order.id}`}`}
      size="xl"
      footer={
        <div className="no-print flex items-center gap-2">
          <button
            type="button"
            onClick={() => downloadInvoicePdf(order)}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <FiDownload className="h-4 w-4" /> Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FiPrinter className="h-4 w-4" /> Print Invoice
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
        </div>
      }
    >
      <div id="printable-invoice" className="space-y-6 text-sm text-slate-800">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row">
          <div>
            <h3 className="text-xl font-bold text-slate-900">Shiv Furniture Works</h3>
            <p className="text-xs text-slate-500">Tax Invoice / Sales Order</p>
          </div>
          <div className="text-left text-xs sm:text-right">
            <p>
              <span className="text-slate-500">Invoice No:</span>{' '}
              <strong className="font-mono">{order.invoiceNo || `#${order.id}`}</strong>
            </p>
            <p>
              <span className="text-slate-500">Order Date:</span>{' '}
              <strong>{formatDate(order.orderDate)}</strong>
            </p>
            <div className="mt-1">
              <StatusBadge status={order.status} />
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 p-4 text-xs">
          <p className="mb-1 font-semibold uppercase tracking-wide text-slate-500">Bill To</p>
          <p className="text-sm font-bold text-slate-900">{order.customerName}</p>
          {order.customerPhone && <p className="text-slate-600">Phone: {order.customerPhone}</p>}
          {order.customerAddress && <p className="text-slate-600">Address: {order.customerAddress}</p>}
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2.5">#</th>
                <th className="px-3 py-2.5">Product</th>
                <th className="px-3 py-2.5 text-right">Qty</th>
                <th className="px-3 py-2.5 text-right">Delivered</th>
                <th className="px-3 py-2.5 text-right">Unit Price</th>
                <th className="px-3 py-2.5 text-right">Discount</th>
                <th className="px-3 py-2.5 text-right">GST %</th>
                <th className="px-3 py-2.5 text-right">GST Amt</th>
                <th className="px-3 py-2.5 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(order.lines || []).map((line, i) => {
                const c = calcLine(line);
                return (
                  <tr key={line.id || i}>
                    <td className="px-3 py-2.5 text-slate-400">{i + 1}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{line.product?.name}</td>
                    <td className="px-3 py-2.5 text-right">{line.qty}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-600">{line.deliveredQty || 0}</td>
                    <td className="px-3 py-2.5 text-right">{formatCurrency(line.unitPrice)}</td>
                    <td className="px-3 py-2.5 text-right">{formatCurrency(line.discount)}</td>
                    <td className="px-3 py-2.5 text-right">{Number(line.gstPercent ?? 18)}%</td>
                    <td className="px-3 py-2.5 text-right">{formatCurrency(c.gst)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold">{formatCurrency(c.amount)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col justify-between gap-4 sm:flex-row">
          <div className="flex-1 text-xs text-slate-600">
            {order.notes && (
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="font-semibold text-slate-700">Notes</p>
                <p className="mt-1">{order.notes}</p>
              </div>
            )}
          </div>
          <div className="w-full space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:w-72">
            <div className="flex justify-between text-slate-600">
              <span>Sub Total</span>
              <span>{formatCurrency(totals.subTotal)}</span>
            </div>
            <div className="flex justify-between text-red-500">
              <span>Discount</span>
              <span>- {formatCurrency(totals.totalDiscount)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Total GST</span>
              <span>{formatCurrency(totals.totalGST)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-bold text-indigo-600">
              <span>Grand Total</span>
              <span>{formatCurrency(totals.grandTotal)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Paid ({order.paymentMethod || 'Cash'})</span>
              <span>{formatCurrency(totals.paidAmount)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold text-slate-900">
              <span>Balance Due</span>
              <span className={totals.balance > 0 ? 'text-red-600' : 'text-emerald-600'}>
                {formatCurrency(totals.balance)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};

// ─── Payment Management Modal ──────────────────────────────────────────────────
const PaymentsModal = ({ isOpen, onClose, order, canEdit, onPaid }) => {
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const totals = getOrderTotals(order);

  useEffect(() => {
    if (!isOpen || !order) return;
    setAmount(totals.balance > 0 ? totals.balance.toFixed(2) : '');
    setPaymentMethod(order.paymentMethod || 'Cash');
    setPaymentDate(todayISO());
    setReference('');
    setNotes('');
  }, [isOpen, order, totals.balance]);

  if (!order) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const parsed = parseFloat(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      toast.error('Payment amount must be greater than 0.');
      return;
    }
    if (parsed > totals.balance + 0.01) {
      toast.error(`Cannot exceed balance due (${formatCurrency(totals.balance)}).`);
      return;
    }

    setSaving(true);
    try {
      await recordOrderPayment(order.id, {
        amount: parsed,
        paymentMethod,
        paymentDate,
        reference: reference.trim() || null,
        notes: notes.trim() || null,
      });
      toast.success(`Recorded payment of ${formatCurrency(parsed)}!`);
      onPaid();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  const payments = order.payments || [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={`Payments — ${order.invoiceNo || `#${order.id}`}`}
      size="lg"
      footer={
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Close
        </button>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-4 text-center text-xs">
          <div>
            <span className="block text-slate-400">Grand Total</span>
            <span className="text-base font-bold text-slate-900">{formatCurrency(totals.grandTotal)}</span>
          </div>
          <div>
            <span className="block text-slate-400">Paid</span>
            <span className="text-base font-bold text-emerald-600">{formatCurrency(totals.paidAmount)}</span>
          </div>
          <div>
            <span className="block text-slate-400">Balance Due</span>
            <span className={`text-base font-bold ${totals.balance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
              {formatCurrency(totals.balance)}
            </span>
          </div>
        </div>

        {canEdit && order.status !== 'CANCELLED' && totals.balance > 0 && (
          <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
              Record New Payment
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Amount (₹)</label>
                <input
                  type="number"
                  min="0.01"
                  max={totals.balance}
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Date</label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Reference</label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="UTR / Cheque #"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional payment note..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving && <LoadingSpinner size={12} className="text-white" />}
                Record Payment
              </button>
            </div>
          </form>
        )}

        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Payment History ({payments.length})
          </h4>
          {payments.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">No payments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Method</th>
                    <th className="px-3 py-2">Reference</th>
                    <th className="px-3 py-2">Recorded By</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-3 py-2">{formatDate(p.paymentDate)}</td>
                      <td className="px-3 py-2">{p.paymentMethod}</td>
                      <td className="px-3 py-2 font-mono text-slate-500">{p.reference || '-'}</td>
                      <td className="px-3 py-2">{p.recordedBy?.name || '-'}</td>
                      <td className="px-3 py-2 text-right font-semibold text-emerald-600">
                        {formatCurrency(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

// ─── Main SalesOrders Page ─────────────────────────────────────────────────────
const SalesOrders = () => {
  const { user } = useAuth();
  const canEdit = user?.role === 'SALES_USER' || user?.role === 'ADMIN';

  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);
  const [deliverModal, setDeliverModal] = useState({ open: false, order: null });
  const [previewModal, setPreviewModal] = useState({ open: false, order: null });
  const [paymentModal, setPaymentModal] = useState({ open: false, order: null });
  const [deleteDialog, setDeleteDialog] = useState({ open: false, order: null });

  const fetchOrders = useCallback(async () => {
    try {
      const [soRes, prodRes, custRes] = await Promise.all([
        getSalesOrders(),
        getProducts(),
        getCustomers().catch(() => ({ data: { data: [] } })),
      ]);
      setOrders(soRes.data?.data || soRes.data || []);
      setProducts(prodRes.data?.data || prodRes.data || []);
      setCustomers(custRes.data?.data || []);
    } catch {
      toast.error('Failed to load sales orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(o.id).includes(q) ||
        (o.invoiceNo || '').toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.customerPhone || '').toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter]);

  const paginatedOrders = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredOrders.slice(start, start + PAGE_SIZE);
  }, [filteredOrders, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter]);

  const openCreate = () => {
    setEditingOrder(null);
    setModalOpen(true);
  };

  const openEdit = (order) => {
    if (order.status !== 'DRAFT') {
      toast.error('Only DRAFT orders can be edited.');
      return;
    }
    setEditingOrder(order);
    setModalOpen(true);
  };

  const openDelete = (order) => {
    if (order.status !== 'DRAFT') {
      toast.error('Only DRAFT orders can be deleted.');
      return;
    }
    setDeleteDialog({ open: true, order });
  };

  const handleDelete = async () => {
    try {
      await deleteSalesOrder(deleteDialog.order.id);
      toast.success(`Order #${deleteDialog.order.id} deleted.`);
      setDeleteDialog({ open: false, order: null });
      fetchOrders();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to delete order.');
    }
  };

  const handleConfirm = async (order) => {
    try {
      const res = await confirmSalesOrder(order.id);
      toast.success(`Order ${order.invoiceNo || `#${order.id}`} confirmed!`);
      const notifications = res.data?.data?.procurementNotifications || [];
      notifications.forEach((n) => {
        if (n.type === 'ERROR') {
          toast.error(`MTO procurement failed: ${n.message}`);
        } else if (n.message) {
          toast.success(n.message, { duration: 6000 });
        }
      });
      fetchOrders();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to confirm order.');
    }
  };

  const handleCancel = async (order) => {
    try {
      await cancelSalesOrder(order.id);
      toast.success(`Order ${order.invoiceNo || `#${order.id}`} cancelled.`);
      fetchOrders();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to cancel order.');
    }
  };

  const columns = [
    { header: 'Invoice No.', accessor: (item) => item.invoiceNo || `#${item.id}` },
    { header: 'Customer', accessor: 'customerName' },
    { header: 'Phone', accessor: (item) => item.customerPhone || '-' },
    { header: 'Status', accessor: (item) => <StatusBadge status={item.status} /> },
    { header: 'Date', accessor: (item) => formatDate(item.orderDate) },
    {
      header: 'Delivered',
      accessor: (item) => {
        const ordered = item.lines?.reduce((s, l) => s + (l.qty || 0), 0) ?? 0;
        const delivered = item.lines?.reduce((s, l) => s + (l.deliveredQty || 0), 0) ?? 0;
        return `${delivered} / ${ordered}`;
      },
    },
    {
      header: 'Grand Total',
      accessor: (item) => formatCurrency(getOrderTotals(item).grandTotal),
    },
    {
      header: 'Balance',
      accessor: (item) => {
        const bal = getOrderTotals(item).balance;
        return (
          <span className={bal > 0 ? 'font-semibold text-red-500' : 'font-semibold text-green-600'}>
            {formatCurrency(bal)}
          </span>
        );
      },
    },
    {
      header: 'Actions',
      accessor: (item) => {
        const canDeliver = ['CONFIRMED', 'PARTIALLY_DELIVERED'].includes(item.status);
        return (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPreviewModal({ open: true, order: item })}
              title="Print / Download Invoice"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <FiPrinter className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPaymentModal({ open: true, order: item })}
              title="Payments"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-emerald-50 hover:text-emerald-600"
            >
              <FiDollarSign className="h-3.5 w-3.5" />
            </button>
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  disabled={item.status !== 'DRAFT'}
                  title="Edit"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <FiEdit2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirm(item)}
                  disabled={item.status !== 'DRAFT'}
                  title="Confirm"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-green-50 hover:text-green-600 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <FiCheck className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeliverModal({ open: true, order: item })}
                  disabled={!canDeliver}
                  title="Deliver Goods"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-emerald-50 hover:text-emerald-600 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <FiTruck className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleCancel(item)}
                  disabled={!['DRAFT', 'CONFIRMED', 'PARTIALLY_DELIVERED'].includes(item.status)}
                  title="Cancel"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-amber-50 hover:text-amber-600 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <FiX className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openDelete(item)}
                  disabled={item.status !== 'DRAFT'}
                  title="Delete"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <FiTrash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-gray-200 bg-white px-6 py-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-slate-900">Sales Orders</h2>
            <p className="text-sm text-slate-500">Manage invoices, stock reservation, deliveries, and PDF receipts.</p>
          </div>
          {canEdit && (
            <button
              id="btn-new-sales-order"
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 active:scale-95"
            >
              <FiPlus className="h-4 w-4" /> New Invoice
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <FiSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by invoice #, customer name, or phone..."
            className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="ALL">All Statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="PARTIALLY_DELIVERED">Partially Delivered</option>
          <option value="FULLY_DELIVERED">Fully Delivered</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      {loading ? (
        <LoadingSpinner fullPage={false} />
      ) : (
        <>
          <DataTable columns={columns} data={paginatedOrders} emptyMessage="No sales orders found." />
          <Pagination
            currentPage={currentPage}
            totalItems={filteredOrders.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </>
      )}

      <InvoiceModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        order={editingOrder}
        products={products}
        customers={customers}
        onSaved={fetchOrders}
      />

      <DeliverModal
        isOpen={deliverModal.open}
        onClose={() => setDeliverModal({ open: false, order: null })}
        order={deliverModal.order}
        onDelivered={fetchOrders}
      />

      <InvoicePreviewModal
        isOpen={previewModal.open}
        onClose={() => setPreviewModal({ open: false, order: null })}
        order={previewModal.order}
      />

      <PaymentsModal
        isOpen={paymentModal.open}
        onClose={() => setPaymentModal({ open: false, order: null })}
        order={paymentModal.order}
        canEdit={canEdit}
        onPaid={fetchOrders}
      />

      <ConfirmDialog
        isOpen={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, order: null })}
        onConfirm={handleDelete}
        title="Delete Sales Order"
        message={`Are you sure you want to delete Order #${deleteDialog.order?.id} for "${deleteDialog.order?.customerName}"? This action cannot be undone.`}
        confirmText="Delete"
        variant="danger"
      />
    </div>
  );
};

export default SalesOrders;
