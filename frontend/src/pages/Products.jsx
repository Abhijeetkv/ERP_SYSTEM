import { useEffect, useState, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import { FiPlus, FiEdit2, FiTrash2, FiSearch, FiAlertTriangle } from 'react-icons/fi';
import {
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
} from '../api/products';
import { getVendors } from '../api/vendors';
import DataTable from '../components/DataTable';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import Pagination from '../components/Pagination';
import SearchableSelect from '../components/SearchableSelect';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../utils/format';

const PAGE_SIZE = 10;

const INITIAL_FORM = {
  name: '',
  sku: '',
  description: '',
  category: '',
  salesPrice: '',
  costPrice: '',
  onHandQty: '0',
  reorderPoint: '0',
  procurementStrategy: 'MTS',
  procurementType: 'PURCHASE',
  vendorId: '',
  status: 'Active',
  type: 'Standard',
};

const ProductModal = ({ isOpen, onClose, product, vendors, onSaved }) => {
  const isEdit = Boolean(product);
  const [form, setForm] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (product) {
      setForm({
        name: product.name || '',
        sku: product.sku || '',
        description: product.description || '',
        category: product.category || '',
        salesPrice: String(product.salesPrice ?? ''),
        costPrice: String(product.costPrice ?? ''),
        onHandQty: String(product.onHandQty ?? 0),
        reorderPoint: String(product.reorderPoint ?? 0),
        procurementStrategy: product.procurementStrategy || 'MTS',
        procurementType: product.procurementType || 'PURCHASE',
        vendorId: product.vendorId ? String(product.vendorId) : '',
        status: product.status || 'Active',
        type: product.type || 'Standard',
      });
    } else {
      setForm(INITIAL_FORM);
    }
  }, [isOpen, product]);

  const setField = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.sku.trim() || !form.category.trim()) {
      toast.error('Name, SKU, and Category are required.');
      return;
    }

    const salesPrice = parseFloat(form.salesPrice);
    const costPrice = parseFloat(form.costPrice);
    if (!Number.isFinite(salesPrice) || salesPrice < 0 || !Number.isFinite(costPrice) || costPrice < 0) {
      toast.error('Valid non-negative Sales Price and Cost Price are required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        sku: form.sku.trim(),
        description: form.description.trim() || null,
        category: form.category.trim(),
        salesPrice,
        costPrice,
        reorderPoint: Math.max(0, parseInt(form.reorderPoint, 10) || 0),
        procurementStrategy: form.procurementStrategy,
        procurementType: form.procurementType,
        vendorId: form.vendorId ? parseInt(form.vendorId, 10) : null,
        status: form.status,
        type: form.type,
        ...(isEdit ? {} : { onHandQty: Math.max(0, parseInt(form.onHandQty, 10) || 0) }),
      };

      if (isEdit) {
        await updateProduct(product.id, payload);
        toast.success('Product updated!');
      } else {
        await createProduct(payload);
        toast.success('Product created!');
      }
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={isEdit ? `Edit Product — ${product.name}` : 'Create Product'}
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
            form="product-form"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving && <LoadingSpinner size={14} className="text-white" />}
            {saving ? 'Saving…' : isEdit ? 'Update Product' : 'Create Product'}
          </button>
        </>
      }
    >
      <form id="product-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Product Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              placeholder="e.g. Wooden Dining Table"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              SKU <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.sku}
              onChange={(e) => setField('sku', e.target.value)}
              placeholder="e.g. FURN-TBL-002"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono outline-none focus:border-indigo-500"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Category <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.category}
              onChange={(e) => setField('category', e.target.value)}
              placeholder="e.g. Furniture, Components"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Vendor</label>
            <SearchableSelect
              options={vendors}
              value={form.vendorId}
              onChange={(val) => setField('vendorId', val)}
              placeholder="Optional vendor..."
              searchPlaceholder="Search vendors..."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Sales Price (₹) <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.salesPrice}
              onChange={(e) => setField('salesPrice', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Cost Price (₹) <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.costPrice}
              onChange={(e) => setField('costPrice', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Procurement Strategy</label>
            <select
              value={form.procurementStrategy}
              onChange={(e) => setField('procurementStrategy', e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="MTS">MTS (Make to Stock)</option>
              <option value="MTO">MTO (Make to Order)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Procurement Type</label>
            <select
              value={form.procurementType}
              onChange={(e) => setField('procurementType', e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="PURCHASE">PURCHASE</option>
              <option value="MANUFACTURING">MANUFACTURING</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Reorder Point</label>
            <input
              type="number"
              min="0"
              value={form.reorderPoint}
              onChange={(e) => setField('reorderPoint', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
          {!isEdit && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Initial On-Hand Qty</label>
              <input
                type="number"
                min="0"
                value={form.onHandQty}
                onChange={(e) => setField('onHandQty', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Status</label>
            <select
              value={form.status}
              onChange={(e) => setField('status', e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Type</label>
            <select
              value={form.type}
              onChange={(e) => setField('type', e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="Standard">Standard</option>
              <option value="Finished Good">Finished Good</option>
              <option value="Raw Material">Raw Material</option>
            </select>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Description</label>
          <textarea
            rows={2}
            value={form.description}
            onChange={(e) => setField('description', e.target.value)}
            placeholder="Optional product description..."
            className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
        </div>
      </form>
    </Modal>
  );
};

const Products = () => {
  const { user } = useAuth();
  const canEdit = user?.role === 'ADMIN' || user?.role === 'PRODUCT_MANAGER';

  const [products, setProducts] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [strategyFilter, setStrategyFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  const [modalState, setModalState] = useState({ open: false, product: null });
  const [deleteDialog, setDeleteDialog] = useState({ open: false, product: null });

  const fetchData = useCallback(async () => {
    try {
      const [prodRes, vendorRes] = await Promise.all([getProducts(), getVendors()]);
      setProducts(prodRes.data?.data || prodRes.data || []);
      setVendors(vendorRes.data?.data || vendorRes.data || []);
    } catch (error) {
      console.error('Products load failed', error);
      toast.error('Failed to load products.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category).filter(Boolean))).sort(),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (strategyFilter !== 'ALL' && p.procurementStrategy !== strategyFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.vendor?.name || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter, strategyFilter]);

  const paginatedProducts = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredProducts.slice(start, start + PAGE_SIZE);
  }, [filteredProducts, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, categoryFilter, strategyFilter]);

  const handleDelete = async () => {
    if (!deleteDialog.product) return;
    try {
      await deleteProduct(deleteDialog.product.id);
      toast.success(`Product "${deleteDialog.product.name}" deleted.`);
      setDeleteDialog({ open: false, product: null });
      fetchData();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to delete product.');
    }
  };

  const columns = [
    {
      header: 'Product',
      accessor: (item) => (
        <div>
          <p className="font-medium text-slate-900">{item.name}</p>
          {item.description && (
            <p className="max-w-xs truncate text-xs text-slate-400">{item.description}</p>
          )}
        </div>
      ),
    },
    { header: 'SKU', accessor: (item) => <span className="font-mono text-xs">{item.sku}</span> },
    { header: 'Category', accessor: 'category' },
    { header: 'Sales Price', accessor: (item) => formatCurrency(item.salesPrice) },
    { header: 'Cost Price', accessor: (item) => formatCurrency(item.costPrice) },
    {
      header: 'On Hand',
      accessor: (item) => {
        const isLow = item.onHandQty <= item.reorderPoint;
        return (
          <span className={`inline-flex items-center gap-1 font-semibold ${isLow ? 'text-red-600' : 'text-slate-800'}`}>
            {item.onHandQty}
            {isLow && <FiAlertTriangle className="h-3.5 w-3.5" title={`Reorder point: ${item.reorderPoint}`} />}
          </span>
        );
      },
    },
    { header: 'Reserved', accessor: 'reservedQty' },
    {
      header: 'Free to Use',
      accessor: (item) => {
        const free = item.freeToUseQty ?? item.onHandQty - item.reservedQty;
        return <span className="font-semibold text-emerald-700">{free}</span>;
      },
    },
    {
      header: 'Procurement',
      accessor: (item) => `${item.procurementStrategy || '-'} / ${item.procurementType || '-'}`,
    },
    { header: 'Vendor', accessor: 'vendor.name' },
    ...(canEdit
      ? [
          {
            header: 'Actions',
            accessor: (item) => (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setModalState({ open: true, product: item })}
                  title="Edit Product"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600"
                >
                  <FiEdit2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteDialog({ open: true, product: item })}
                  title="Delete Product"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"
                >
                  <FiTrash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-gray-200 bg-white px-6 py-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-slate-900">Products</h2>
            <p className="text-sm text-slate-500">Manage catalog items, pricing, stock levels, and procurement rules.</p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setModalState({ open: true, product: null })}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <FiPlus className="h-4 w-4" /> Add Product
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
            placeholder="Search by name, SKU, category, or vendor..."
            className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="ALL">All Categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <select
          value={strategyFilter}
          onChange={(e) => setStrategyFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="ALL">All Strategies</option>
          <option value="MTS">MTS</option>
          <option value="MTO">MTO</option>
        </select>
      </div>

      {loading ? (
        <LoadingSpinner fullPage={false} />
      ) : (
        <>
          <DataTable columns={columns} data={paginatedProducts} emptyMessage="No products found." />
          <Pagination
            currentPage={currentPage}
            totalItems={filteredProducts.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </>
      )}

      <ProductModal
        isOpen={modalState.open}
        onClose={() => setModalState({ open: false, product: null })}
        product={modalState.product}
        vendors={vendors}
        onSaved={fetchData}
      />

      <ConfirmDialog
        isOpen={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, product: null })}
        onConfirm={handleDelete}
        title="Delete Product"
        message={`Delete "${deleteDialog.product?.name}" (${deleteDialog.product?.sku})? Products referenced by orders, BoMs, or stock ledger cannot be deleted.`}
        confirmText="Delete"
        variant="danger"
      />
    </div>
  );
};

export default Products;
