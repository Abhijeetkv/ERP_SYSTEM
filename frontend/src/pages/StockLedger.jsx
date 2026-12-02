import { useEffect, useState, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import { FiSliders, FiSearch, FiRefreshCw } from 'react-icons/fi';
import { getStockLedger, adjustStock } from '../api/inventory';
import { getProducts } from '../api/products';
import DataTable from '../components/DataTable';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import Pagination from '../components/Pagination';
import SearchableSelect from '../components/SearchableSelect';
import { useAuth } from '../context/AuthContext';
import { formatDateTime } from '../utils/format';

const PAGE_SIZE = 15;
const MOVEMENT_TYPES = ['SALE', 'PURCHASE_RECEIPT', 'MFG_IN', 'MFG_OUT', 'ADJUSTMENT'];

const movementBadgeClass = {
  SALE: 'bg-blue-100 text-blue-700',
  PURCHASE_RECEIPT: 'bg-emerald-100 text-emerald-700',
  MFG_IN: 'bg-indigo-100 text-indigo-700',
  MFG_OUT: 'bg-amber-100 text-amber-700',
  ADJUSTMENT: 'bg-purple-100 text-purple-700',
};

const StockAdjustModal = ({ isOpen, onClose, products, onAdjusted }) => {
  const [productId, setProductId] = useState('');
  const [adjustmentType, setAdjustmentType] = useState('INCREASE');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setProductId('');
    setAdjustmentType('INCREASE');
    setQuantity('1');
    setReason('');
  }, [isOpen]);

  const selectedProduct = useMemo(
    () => products.find((p) => String(p.id) === String(productId)),
    [products, productId]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!productId) {
      toast.error('Please select a product.');
      return;
    }
    const qty = parseInt(quantity, 10);
    if (!Number.isInteger(qty) || qty <= 0) {
      toast.error('Quantity must be a positive integer.');
      return;
    }
    if (!reason.trim()) {
      toast.error('Please provide a reason for the adjustment.');
      return;
    }

    const qtyChange = adjustmentType === 'INCREASE' ? qty : -qty;
    setSaving(true);
    try {
      await adjustStock({
        productId: parseInt(productId, 10),
        qtyChange,
        reason: reason.trim(),
      });
      toast.success('Stock adjusted successfully!');
      onAdjusted();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to adjust stock.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title="Manual Stock Adjustment"
      size="md"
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
            form="stock-adjust-form"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving && <LoadingSpinner size={14} className="text-white" />}
            {saving ? 'Applying…' : 'Apply Adjustment'}
          </button>
        </>
      }
    >
      <form id="stock-adjust-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">
            Product <span className="text-red-500">*</span>
          </label>
          <SearchableSelect
            options={products}
            value={productId}
            onChange={setProductId}
            placeholder="Select product..."
            searchPlaceholder="Search products..."
            getOptionLabel={(p) => `${p.name} (${p.sku}) — On hand: ${p.onHandQty}`}
            required
          />
        </div>

        {selectedProduct && (
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs">
            <div>
              <span className="block text-slate-400">On Hand</span>
              <span className="font-bold text-slate-900">{selectedProduct.onHandQty}</span>
            </div>
            <div>
              <span className="block text-slate-400">Reserved</span>
              <span className="font-bold text-slate-900">{selectedProduct.reservedQty}</span>
            </div>
            <div>
              <span className="block text-slate-400">Free to Use</span>
              <span className="font-bold text-emerald-600">
                {selectedProduct.onHandQty - selectedProduct.reservedQty}
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Adjustment Type</label>
            <select
              value={adjustmentType}
              onChange={(e) => setAdjustmentType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="INCREASE">Stock In (+)</option>
              <option value="DECREASE">Stock Out (-)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Quantity <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              required
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">
            Reason / Notes <span className="text-red-500">*</span>
          </label>
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Cycle count reconciliation, damaged goods write-off..."
            className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            required
          />
        </div>
      </form>
    </Modal>
  );
};

const StockLedger = () => {
  const { user } = useAuth();
  const canAdjust = user?.role === 'ADMIN' || user?.role === 'INVENTORY_MANAGER';

  const [entries, setEntries] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [adjustOpen, setAdjustOpen] = useState(false);

  const fetchLedger = useCallback(async () => {
    try {
      setLoading(true);
      const filters = {};
      if (productFilter) filters.productId = productFilter;
      if (typeFilter) filters.movementType = typeFilter;
      if (startDate) filters.startDate = startDate;
      if (endDate) filters.endDate = `${endDate}T23:59:59.999Z`;

      const [ledgerRes, prodRes] = await Promise.all([
        getStockLedger(filters),
        getProducts(),
      ]);
      setEntries(ledgerRes.data?.data || ledgerRes.data || []);
      setProducts(prodRes.data?.data || prodRes.data || []);
    } catch (error) {
      console.error('Stock ledger load failed', error);
      toast.error('Failed to load stock ledger.');
    } finally {
      setLoading(false);
    }
  }, [productFilter, typeFilter, startDate, endDate]);

  useEffect(() => {
    fetchLedger();
  }, [fetchLedger]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        (e.product?.name || '').toLowerCase().includes(q) ||
        (e.product?.sku || '').toLowerCase().includes(q) ||
        (e.reference || '').toLowerCase().includes(q) ||
        (e.createdBy?.name || '').toLowerCase().includes(q)
    );
  }, [entries, search]);

  const paginatedEntries = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredEntries.slice(start, start + PAGE_SIZE);
  }, [filteredEntries, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, productFilter, typeFilter, startDate, endDate]);

  const clearFilters = () => {
    setSearch('');
    setProductFilter('');
    setTypeFilter('');
    setStartDate('');
    setEndDate('');
  };

  const columns = [
    {
      header: 'Product',
      accessor: (item) => (
        <div>
          <span className="font-medium text-slate-900">{item.product?.name || '-'}</span>
          {item.product?.sku && (
            <span className="ml-2 font-mono text-xs text-slate-400">{item.product.sku}</span>
          )}
        </div>
      ),
    },
    {
      header: 'Movement Type',
      accessor: (item) => (
        <span
          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            movementBadgeClass[item.movementType] || 'bg-gray-100 text-gray-700'
          }`}
        >
          {item.movementType?.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      header: 'Qty Change',
      accessor: (item) => {
        const val = Number(item.qtyChange || 0);
        return (
          <span className={`font-bold ${val > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
            {val > 0 ? `+${val}` : val}
          </span>
        );
      },
    },
    { header: 'Reference', accessor: 'reference' },
    { header: 'Reference Type', accessor: 'referenceType' },
    { header: 'Recorded By', accessor: 'createdBy.name' },
    { header: 'Date', accessor: (item) => formatDateTime(item.createdAt) },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-gray-200 bg-white px-6 py-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-slate-900">Stock Ledger</h2>
            <p className="text-sm text-slate-500">Review inventory movements and perform manual stock adjustments.</p>
          </div>
          {canAdjust && (
            <button
              type="button"
              onClick={() => setAdjustOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <FiSliders className="h-4 w-4" /> Adjust Stock
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <FiSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search product, SKU, reference, or user..."
            className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
        </div>
        <select
          value={productFilter}
          onChange={(e) => setProductFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="">All Products</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="">All Movement Types</option>
          {MOVEMENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          title="Start Date"
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        />
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            title="End Date"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            onClick={clearFilters}
            title="Reset Filters"
            className="shrink-0 rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50"
          >
            <FiRefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingSpinner fullPage={false} />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={paginatedEntries}
            emptyMessage="No stock ledger entries found."
          />
          <Pagination
            currentPage={currentPage}
            totalItems={filteredEntries.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </>
      )}

      <StockAdjustModal
        isOpen={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        products={products}
        onAdjusted={fetchLedger}
      />
    </div>
  );
};

export default StockLedger;
