import { useEffect, useState, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  FiPlus,
  FiEdit2,
  FiTrash2,
  FiCheck,
  FiPackage,
  FiEye,
  FiSearch,
} from 'react-icons/fi';
import StatusBadge from '../components/StatusBadge';
import DataTable from '../components/DataTable';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import Pagination from '../components/Pagination';
import SearchableSelect from '../components/SearchableSelect';
import {
  getPurchaseOrders,
  createPurchaseOrder,
  updatePurchaseOrder,
  deletePurchaseOrder,
  confirmPurchaseOrder,
  receivePurchaseOrder,
} from '../api/purchase';
import { getVendors } from '../api/vendors';
import { getProducts } from '../api/products';
import { getStockLedger } from '../api/inventory';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatDate, formatDateTime } from '../utils/format';

const EMPTY_LINE = { productId: '', qty: 1, unitCost: '' };
const PAGE_SIZE = 10;

const calcOrderTotal = (lines = []) =>
  lines.reduce((sum, l) => sum + (Number(l.unitCost) || 0) * (Number(l.qty) || 0), 0);

// ─── Create / Edit Purchase Order Modal ────────────────────────────────────────
const PurchaseOrderModal = ({ isOpen, onClose, order, vendors, products, onSaved }) => {
  const isEdit = Boolean(order);
  const [vendorId, setVendorId] = useState('');
  const [lines, setLines] = useState([{ ...EMPTY_LINE }]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (order) {
      setVendorId(String(order.vendorId || ''));
      setLines(
        order.lines?.length
          ? order.lines.map((l) => ({
              productId: String(l.productId),
              qty: l.qty,
              unitCost: String(l.unitCost ?? ''),
            }))
          : [{ ...EMPTY_LINE }]
      );
    } else {
      setVendorId('');
      setLines([{ ...EMPTY_LINE }]);
    }
  }, [isOpen, order]);

  const handleLineChange = (idx, field, value) => {
    setLines((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: value };
      if (field === 'productId' && value) {
        const product = products.find((p) => String(p.id) === String(value));
        if (product) next[idx].unitCost = String(product.costPrice ?? 0);
      }
      return next;
    });
  };

  const addLine = () => setLines((prev) => [...prev, { ...EMPTY_LINE }]);
  const removeLine = (idx) => {
    if (lines.length > 1) setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const subTotal = useMemo(
    () =>
      lines.reduce(
        (sum, l) => sum + (parseFloat(l.unitCost) || 0) * (parseInt(l.qty, 10) || 0),
        0
      ),
    [lines]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!vendorId) {
      toast.error('Please select a vendor.');
      return;
    }

    const validLines = lines.filter(
      (l) => l.productId && parseInt(l.qty, 10) > 0 && l.unitCost !== '' && Number(l.unitCost) >= 0
    );
    if (validLines.length === 0 || validLines.length !== lines.length) {
      toast.error('Each line item requires a product, positive quantity, and valid cost.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        vendorId: parseInt(vendorId, 10),
        lines: validLines.map((l) => ({
          productId: parseInt(l.productId, 10),
          qty: parseInt(l.qty, 10),
          unitCost: parseFloat(l.unitCost),
        })),
      };

      if (isEdit) {
        await updatePurchaseOrder(order.id, payload);
        toast.success(`Purchase Order #${order.id} updated!`);
      } else {
        await createPurchaseOrder(payload);
        toast.success('Purchase Order created!');
      }
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to save purchase order.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={isEdit ? `Edit Purchase Order #${order?.id}` : 'Create Purchase Order'}
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="po-form"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving && <LoadingSpinner size={14} className="text-white" />}
            {saving ? 'Saving…' : isEdit ? 'Update PO' : 'Create PO'}
          </button>
        </>
      }
    >
      <form id="po-form" onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Vendor <span className="text-red-500">*</span>
          </label>
          <SearchableSelect
            options={vendors}
            value={vendorId}
            onChange={setVendorId}
            placeholder="Select a vendor..."
            searchPlaceholder="Search vendors..."
            required
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Line Items <span className="text-red-500">*</span>
            </label>
            <button
              type="button"
              onClick={addLine}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-100"
            >
              <FiPlus className="h-3.5 w-3.5" /> Add Item
            </button>
          </div>

          <div className="space-y-2.5">
            {lines.map((line, idx) => {
              const lineTotal = (parseFloat(line.unitCost) || 0) * (parseInt(line.qty, 10) || 0);
              return (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 sm:items-end"
                >
                  <div className="sm:col-span-5">
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">Product</label>
                    <SearchableSelect
                      options={products}
                      value={line.productId}
                      onChange={(val) => handleLineChange(idx, 'productId', val)}
                      placeholder="Select product..."
                      searchPlaceholder="Search products..."
                      getOptionLabel={(p) => `${p.name} (${p.sku})`}
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">Qty</label>
                    <input
                      type="number"
                      min="1"
                      value={line.qty}
                      onChange={(e) => handleLineChange(idx, 'qty', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-indigo-500"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">Unit Cost (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.unitCost}
                      onChange={(e) => handleLineChange(idx, 'unitCost', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-indigo-500"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2 text-right">
                    <span className="block text-[11px] text-slate-400">Subtotal</span>
                    <span className="text-sm font-semibold text-slate-800">{formatCurrency(lineTotal)}</span>
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      onClick={() => removeLine(idx)}
                      disabled={lines.length === 1}
                      title="Remove line"
                      className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                    >
                      <FiTrash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <span className="text-sm font-medium text-slate-600">Total Purchase Cost</span>
          <span className="text-lg font-bold text-indigo-600">{formatCurrency(subTotal)}</span>
        </div>
      </form>
    </Modal>
  );
};

// ─── Receive Goods Modal ───────────────────────────────────────────────────────
const ReceiveGoodsModal = ({ isOpen, onClose, order, onReceived }) => {
  const [quantities, setQuantities] = useState({});
  const [receiptHistory, setReceiptHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !order) return;
    const init = {};
    for (const line of order.lines || []) {
      const pending = Math.max(0, line.qty - line.receivedQty);
      init[line.id] = pending > 0 ? String(pending) : '0';
    }
    setQuantities(init);

    setHistoryLoading(true);
    getStockLedger({ movementType: 'PURCHASE_RECEIPT', reference: `PO-${order.id}` })
      .then((res) => setReceiptHistory(res.data?.data || []))
      .catch(() => setReceiptHistory([]))
      .finally(() => setHistoryLoading(false));
  }, [isOpen, order]);

  if (!order) return null;

  const fillAllPending = () => {
    const next = {};
    for (const line of order.lines || []) {
      next[line.id] = String(Math.max(0, line.qty - line.receivedQty));
    }
    setQuantities(next);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const receiveLines = [];

    for (const line of order.lines || []) {
      const pending = Math.max(0, line.qty - line.receivedQty);
      const val = parseInt(quantities[line.id] || '0', 10);
      if (Number.isNaN(val) || val < 0) {
        toast.error(`Invalid quantity for ${line.product?.name || 'item'}.`);
        return;
      }
      if (val > pending) {
        toast.error(`Cannot receive ${val} for ${line.product?.name}. Pending: ${pending}.`);
        return;
      }
      if (val > 0) {
        receiveLines.push({ lineId: line.id, receiveQty: val });
      }
    }

    if (receiveLines.length === 0) {
      toast.error('Enter a receive quantity greater than 0 for at least one line.');
      return;
    }

    setSubmitting(true);
    try {
      await receivePurchaseOrder(order.id, receiveLines);
      toast.success(`Goods received for PO #${order.id}!`);
      onReceived();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to receive goods.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={`Receive Goods — PO #${order.id}`}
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
            form="receive-po-form"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {submitting && <LoadingSpinner size={14} className="text-white" />}
            {submitting ? 'Receiving…' : 'Confirm Receipt'}
          </button>
        </>
      }
    >
      <form id="receive-po-form" onSubmit={handleSubmit} className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <div>
            Vendor: <span className="font-semibold text-slate-900">{order.vendor?.name}</span>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={order.status} />
            <button
              type="button"
              onClick={fillAllPending}
              className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
            >
              Fill All Pending
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5 text-right">Ordered</th>
                <th className="px-4 py-2.5 text-right">Received</th>
                <th className="px-4 py-2.5 text-right">Pending</th>
                <th className="px-4 py-2.5 text-right">Receive Now</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(order.lines || []).map((line) => {
                const pending = Math.max(0, line.qty - line.receivedQty);
                return (
                  <tr key={line.id}>
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {line.product?.name}
                      <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                        {line.product?.sku}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">{line.qty}</td>
                    <td className="px-4 py-3 text-right text-emerald-600 font-medium">{line.receivedQty}</td>
                    <td className="px-4 py-3 text-right font-semibold text-amber-600">{pending}</td>
                    <td className="px-4 py-3 text-right">
                      <input
                        type="number"
                        min="0"
                        max={pending}
                        disabled={pending === 0}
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

        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Receipt History
          </h4>
          {historyLoading ? (
            <p className="text-xs text-slate-400">Loading receipt history…</p>
          ) : receiptHistory.length === 0 ? (
            <p className="text-xs text-slate-400">No goods received yet for this order.</p>
          ) : (
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-3">
              {receiptHistory.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between text-xs text-slate-600"
                >
                  <span>
                    <span className="font-semibold text-emerald-600">+{entry.qtyChange}</span>{' '}
                    {entry.product?.name}
                  </span>
                  <span className="text-slate-400">
                    {entry.createdBy?.name} • {formatDateTime(entry.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
};

// ─── View PO Details Modal ─────────────────────────────────────────────────────
const ViewPurchaseOrderModal = ({ isOpen, onClose, order }) => {
  const [history, setHistory] = useState([]);

  useEffect(() => {
    if (!isOpen || !order) return;
    getStockLedger({ movementType: 'PURCHASE_RECEIPT', reference: `PO-${order.id}` })
      .then((res) => setHistory(res.data?.data || []))
      .catch(() => setHistory([]));
  }, [isOpen, order]);

  if (!order) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Purchase Order #${order.id}`}
      size="lg"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Close
        </button>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-4">
          <div>
            <span className="block text-slate-400">Vendor</span>
            <span className="font-semibold text-slate-900">{order.vendor?.name || '-'}</span>
          </div>
          <div>
            <span className="block text-slate-400">Order Date</span>
            <span className="font-semibold text-slate-900">{formatDate(order.orderDate)}</span>
          </div>
          <div>
            <span className="block text-slate-400">Created By</span>
            <span className="font-semibold text-slate-900">{order.createdBy?.name || '-'}</span>
          </div>
          <div>
            <span className="block text-slate-400">Status</span>
            <StatusBadge status={order.status} />
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5 text-right">Ordered</th>
                <th className="px-4 py-2.5 text-right">Received</th>
                <th className="px-4 py-2.5 text-right">Unit Cost</th>
                <th className="px-4 py-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(order.lines || []).map((line) => (
                <tr key={line.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{line.product?.name}</td>
                  <td className="px-4 py-2.5 text-right">{line.qty}</td>
                  <td className="px-4 py-2.5 text-right text-emerald-600">{line.receivedQty}</td>
                  <td className="px-4 py-2.5 text-right">{formatCurrency(line.unitCost)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">
                    {formatCurrency(Number(line.unitCost) * line.qty)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end text-sm font-bold text-indigo-600">
          Grand Total: {formatCurrency(calcOrderTotal(order.lines))}
        </div>

        {history.length > 0 && (
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Receipt History
            </h4>
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-3">
              {history.map((entry) => (
                <div key={entry.id} className="flex justify-between text-xs text-slate-600">
                  <span>
                    <strong className="text-emerald-600">+{entry.qtyChange}</strong> {entry.product?.name}
                  </span>
                  <span className="text-slate-400">
                    {entry.createdBy?.name} • {formatDateTime(entry.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

// ─── Main PurchaseOrders Page ──────────────────────────────────────────────────
const PurchaseOrders = () => {
  const { user } = useAuth();
  const canEdit = user?.role === 'ADMIN' || user?.role === 'PURCHASE_USER';

  const [orders, setOrders] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  const [formModal, setFormModal] = useState({ open: false, order: null });
  const [receiveModal, setReceiveModal] = useState({ open: false, order: null });
  const [viewModal, setViewModal] = useState({ open: false, order: null });
  const [confirmDialog, setConfirmDialog] = useState({ open: false, type: null, order: null });

  const fetchAll = useCallback(async () => {
    try {
      const [poRes, vendorRes, prodRes] = await Promise.all([
        getPurchaseOrders(),
        getVendors(),
        getProducts(),
      ]);
      setOrders(poRes.data?.data || poRes.data || []);
      setVendors(vendorRes.data?.data || vendorRes.data || []);
      setProducts(prodRes.data?.data || prodRes.data || []);
    } catch (error) {
      console.error('Purchase orders load failed', error);
      toast.error('Failed to load purchase orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(o.id).includes(q) ||
        (o.vendor?.name || '').toLowerCase().includes(q) ||
        (o.createdBy?.name || '').toLowerCase().includes(q)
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

  const handleConfirmAction = async () => {
    const { type, order } = confirmDialog;
    if (!order) return;
    try {
      if (type === 'confirm') {
        await confirmPurchaseOrder(order.id);
        toast.success(`Purchase Order #${order.id} confirmed!`);
      } else if (type === 'delete') {
        await deletePurchaseOrder(order.id);
        toast.success(`Purchase Order #${order.id} deleted.`);
      }
      setConfirmDialog({ open: false, type: null, order: null });
      fetchAll();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Action failed.');
    }
  };

  const columns = [
    { header: 'Order #', accessor: (item) => `#${item.id}` },
    { header: 'Vendor', accessor: 'vendor.name' },
    { header: 'Status', accessor: (item) => <StatusBadge status={item.status} /> },
    { header: 'Order Date', accessor: (item) => formatDate(item.orderDate) },
    { header: 'Created By', accessor: 'createdBy.name' },
    {
      header: 'Received / Ordered',
      accessor: (item) => {
        const ordered = item.lines?.reduce((s, l) => s + (l.qty || 0), 0) ?? 0;
        const received = item.lines?.reduce((s, l) => s + (l.receivedQty || 0), 0) ?? 0;
        return `${received} / ${ordered}`;
      },
    },
    {
      header: 'Total Cost',
      accessor: (item) => formatCurrency(calcOrderTotal(item.lines)),
    },
    {
      header: 'Actions',
      accessor: (item) => {
        const isDraft = item.status === 'DRAFT';
        const canReceive = ['CONFIRMED', 'PARTIALLY_RECEIVED'].includes(item.status);
        return (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setViewModal({ open: true, order: item })}
              title="View Details"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            >
              <FiEye className="h-3.5 w-3.5" />
            </button>
            {canEdit && (
              <>
                <button
                  type="button"
                  disabled={!isDraft}
                  onClick={() => setFormModal({ open: true, order: item })}
                  title="Edit"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <FiEdit2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!isDraft}
                  onClick={() => setConfirmDialog({ open: true, type: 'confirm', order: item })}
                  title="Confirm PO"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-blue-50 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <FiCheck className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!canReceive}
                  onClick={() => setReceiveModal({ open: true, order: item })}
                  title="Receive Goods"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-emerald-50 hover:text-emerald-600 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <FiPackage className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!isDraft}
                  onClick={() => setConfirmDialog({ open: true, type: 'delete', order: item })}
                  title="Delete"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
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
            <h2 className="text-2xl font-semibold text-slate-900">Purchase Orders</h2>
            <p className="text-sm text-slate-500">Create, confirm, and receive supplier purchase orders.</p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setFormModal({ open: true, order: null })}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <FiPlus className="h-4 w-4" /> New Purchase Order
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <FiSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order #, vendor, or creator..."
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
          <option value="PARTIALLY_RECEIVED">Partially Received</option>
          <option value="FULLY_RECEIVED">Fully Received</option>
        </select>
      </div>

      {loading ? (
        <LoadingSpinner fullPage={false} />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={paginatedOrders}
            emptyMessage="No purchase orders found."
          />
          <Pagination
            currentPage={currentPage}
            totalItems={filteredOrders.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </>
      )}

      <PurchaseOrderModal
        isOpen={formModal.open}
        onClose={() => setFormModal({ open: false, order: null })}
        order={formModal.order}
        vendors={vendors}
        products={products}
        onSaved={fetchAll}
      />

      <ReceiveGoodsModal
        isOpen={receiveModal.open}
        onClose={() => setReceiveModal({ open: false, order: null })}
        order={receiveModal.order}
        onReceived={fetchAll}
      />

      <ViewPurchaseOrderModal
        isOpen={viewModal.open}
        onClose={() => setViewModal({ open: false, order: null })}
        order={viewModal.order}
      />

      <ConfirmDialog
        isOpen={confirmDialog.open}
        onClose={() => setConfirmDialog({ open: false, type: null, order: null })}
        onConfirm={handleConfirmAction}
        title={confirmDialog.type === 'confirm' ? 'Confirm Purchase Order' : 'Delete Purchase Order'}
        message={
          confirmDialog.type === 'confirm'
            ? `Confirm Purchase Order #${confirmDialog.order?.id} for "${confirmDialog.order?.vendor?.name}"? Confirmed orders can receive goods.`
            : `Delete draft Purchase Order #${confirmDialog.order?.id}? This action cannot be undone.`
        }
        confirmText={confirmDialog.type === 'confirm' ? 'Confirm PO' : 'Delete'}
        variant={confirmDialog.type === 'confirm' ? 'warning' : 'danger'}
      />
    </div>
  );
};

export default PurchaseOrders;
