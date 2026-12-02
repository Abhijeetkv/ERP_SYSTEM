import { useEffect, useState, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import { FiPlus, FiEdit2, FiTrash2, FiEye, FiSearch, FiLayers, FiTool } from 'react-icons/fi';
import { getBOMs, createBOM, updateBOM, deleteBOM } from '../api/bom';
import { getProducts } from '../api/products';
import DataTable from '../components/DataTable';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import Pagination from '../components/Pagination';
import SearchableSelect from '../components/SearchableSelect';
import { useAuth } from '../context/AuthContext';
import { formatDate } from '../utils/format';

const PAGE_SIZE = 10;
const EMPTY_COMP = { componentProductId: '', qty: '1' };
const EMPTY_OP = { sequence: '1', name: '', workCenter: '', durationMins: '30' };

const BomFormModal = ({ isOpen, onClose, bom, products, onSaved }) => {
  const isEdit = Boolean(bom);
  const [productId, setProductId] = useState('');
  const [notes, setNotes] = useState('');
  const [components, setComponents] = useState([{ ...EMPTY_COMP }]);
  const [operations, setOperations] = useState([{ ...EMPTY_OP }]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (bom) {
      setProductId(String(bom.productId || ''));
      setNotes(bom.notes || '');
      setComponents(
        bom.components?.length
          ? bom.components.map((c) => ({
              componentProductId: String(c.componentProductId),
              qty: String(c.qty),
            }))
          : [{ ...EMPTY_COMP }]
      );
      setOperations(
        bom.operations?.length
          ? bom.operations.map((op, i) => ({
              sequence: String(op.sequence ?? i + 1),
              name: op.name || '',
              workCenter: op.workCenter || '',
              durationMins: String(op.durationMins ?? 0),
            }))
          : []
      );
    } else {
      setProductId('');
      setNotes('');
      setComponents([{ ...EMPTY_COMP }]);
      setOperations([{ ...EMPTY_OP }]);
    }
  }, [isOpen, bom]);

  const handleCompChange = (idx, field, val) => {
    setComponents((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      return next;
    });
  };

  const handleOpChange = (idx, field, val) => {
    setOperations((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      return next;
    });
  };

  const addComp = () => setComponents((prev) => [...prev, { ...EMPTY_COMP }]);
  const removeComp = (idx) => {
    if (components.length > 1) setComponents((prev) => prev.filter((_, i) => i !== idx));
  };

  const addOp = () =>
    setOperations((prev) => [
      ...prev,
      { ...EMPTY_OP, sequence: String(prev.length + 1) },
    ]);
  const removeOp = (idx) => setOperations((prev) => prev.filter((_, i) => i !== idx));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!productId) {
      toast.error('Please select a finished product.');
      return;
    }

    const parsedComps = [];
    for (const c of components) {
      const qty = parseInt(c.qty, 10);
      if (!c.componentProductId || !Number.isInteger(qty) || qty <= 0) {
        toast.error('Every component requires a product and a positive integer quantity.');
        return;
      }
      if (String(c.componentProductId) === String(productId)) {
        toast.error('Finished product cannot be added as its own component.');
        return;
      }
      parsedComps.push({ componentProductId: parseInt(c.componentProductId, 10), qty });
    }

    const parsedOps = [];
    for (let i = 0; i < operations.length; i++) {
      const op = operations[i];
      const dur = parseInt(op.durationMins, 10);
      const seq = parseInt(op.sequence, 10) || i + 1;
      if (!op.name.trim() || !op.workCenter.trim() || !Number.isInteger(dur) || dur < 0) {
        toast.error('Every operation requires a name, work center, and non-negative duration.');
        return;
      }
      parsedOps.push({
        sequence: seq,
        name: op.name.trim(),
        workCenter: op.workCenter.trim(),
        durationMins: dur,
      });
    }

    setSaving(true);
    try {
      const payload = {
        productId: parseInt(productId, 10),
        notes: notes.trim() || null,
        components: parsedComps,
        operations: parsedOps,
      };

      if (isEdit) {
        await updateBOM(bom.id, payload);
        toast.success(`BoM #${bom.id} updated!`);
      } else {
        await createBOM(payload);
        toast.success('Bill of Materials created!');
      }
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to save BoM.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={isEdit ? `Edit BoM #${bom.id}` : 'Create Bill of Materials'}
      size="xl"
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
            form="bom-form"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving && <LoadingSpinner size={14} className="text-white" />}
            {saving ? 'Saving…' : isEdit ? 'Update BoM' : 'Create BoM'}
          </button>
        </>
      }
    >
      <form id="bom-form" onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Finished Product <span className="text-red-500">*</span>
            </label>
            <SearchableSelect
              options={products}
              value={productId}
              onChange={setProductId}
              placeholder="Select finished product..."
              searchPlaceholder="Search products..."
              getOptionLabel={(p) => `${p.name} (${p.sku})`}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Standard assembly specification"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Components */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <FiLayers className="h-3.5 w-3.5 text-indigo-500" /> Components <span className="text-red-500">*</span>
            </h4>
            <button
              type="button"
              onClick={addComp}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-100"
            >
              <FiPlus className="h-3.5 w-3.5" /> Add Component
            </button>
          </div>
          <div className="space-y-2">
            {components.map((comp, idx) => (
              <div key={idx} className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-8">
                  <label className="mb-1 block text-[11px] font-medium text-slate-500">Component Product</label>
                  <SearchableSelect
                    options={products.filter((p) => String(p.id) !== String(productId))}
                    value={comp.componentProductId}
                    onChange={(val) => handleCompChange(idx, 'componentProductId', val)}
                    placeholder="Select component..."
                    searchPlaceholder="Search components..."
                    getOptionLabel={(p) => `${p.name} (${p.sku}) — On hand: ${p.onHandQty}`}
                    required
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] font-medium text-slate-500">Qty per Unit</label>
                  <input
                    type="number"
                    min="1"
                    value={comp.qty}
                    onChange={(e) => handleCompChange(idx, 'qty', e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-indigo-500"
                    required
                  />
                </div>
                <div className="flex justify-end sm:col-span-1">
                  <button
                    type="button"
                    onClick={() => removeComp(idx)}
                    disabled={components.length === 1}
                    className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                  >
                    <FiTrash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Operations */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <FiTool className="h-3.5 w-3.5 text-indigo-500" /> Manufacturing Operations
            </h4>
            <button
              type="button"
              onClick={addOp}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-100"
            >
              <FiPlus className="h-3.5 w-3.5" /> Add Operation
            </button>
          </div>
          {operations.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-4 text-center text-xs text-slate-400">
              No operations configured. Click &ldquo;Add Operation&rdquo; to define routing steps.
            </p>
          ) : (
            <div className="space-y-2">
              {operations.map((op, idx) => (
                <div key={idx} className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-12 sm:items-end">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">Seq</label>
                    <input
                      type="number"
                      min="1"
                      value={op.sequence}
                      onChange={(e) => handleOpChange(idx, 'sequence', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-indigo-500"
                      required
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">Operation Name</label>
                    <input
                      type="text"
                      value={op.name}
                      onChange={(e) => handleOpChange(idx, 'name', e.target.value)}
                      placeholder="e.g. Cut Wood"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-indigo-500"
                      required
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">Work Center</label>
                    <input
                      type="text"
                      value={op.workCenter}
                      onChange={(e) => handleOpChange(idx, 'workCenter', e.target.value)}
                      placeholder="e.g. Cutting Station"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-indigo-500"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">Duration (mins)</label>
                    <input
                      type="number"
                      min="0"
                      value={op.durationMins}
                      onChange={(e) => handleOpChange(idx, 'durationMins', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-indigo-500"
                      required
                    />
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      onClick={() => removeOp(idx)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <FiTrash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
};

const BomDetailModal = ({ isOpen, onClose, bom }) => {
  if (!bom) return null;
  const totalMins = (bom.operations || []).reduce((s, o) => s + (o.durationMins || 0), 0);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`BoM #${bom.id} — ${bom.product?.name || ''}`}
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
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-3">
          <div>
            <span className="block text-slate-400">Finished Product</span>
            <span className="font-semibold text-slate-900">
              {bom.product?.name} ({bom.product?.sku})
            </span>
          </div>
          <div>
            <span className="block text-slate-400">Total Operation Time</span>
            <span className="font-semibold text-slate-900">{totalMins} mins</span>
          </div>
          <div>
            <span className="block text-slate-400">Updated</span>
            <span className="font-semibold text-slate-900">{formatDate(bom.updatedAt)}</span>
          </div>
          {bom.notes && (
            <div className="col-span-full">
              <span className="block text-slate-400">Notes</span>
              <span className="text-slate-700">{bom.notes}</span>
            </div>
          )}
        </div>

        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Components ({bom.components?.length || 0})
          </h4>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Component</th>
                  <th className="px-4 py-2.5">SKU</th>
                  <th className="px-4 py-2.5 text-right">Required Qty</th>
                  <th className="px-4 py-2.5 text-right">Current On Hand</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(bom.components || []).map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-800">{c.componentProduct?.name}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-500">{c.componentProduct?.sku}</td>
                    <td className="px-4 py-2.5 text-right font-semibold">{c.qty}</td>
                    <td className="px-4 py-2.5 text-right">{c.componentProduct?.onHandQty ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Routing Operations ({bom.operations?.length || 0})
          </h4>
          {!bom.operations?.length ? (
            <p className="text-xs text-slate-400">No operations defined.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Seq</th>
                    <th className="px-4 py-2.5">Operation</th>
                    <th className="px-4 py-2.5">Work Center</th>
                    <th className="px-4 py-2.5 text-right">Duration (mins)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...(bom.operations || [])]
                    .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
                    .map((op, i) => (
                      <tr key={op.id || i}>
                        <td className="px-4 py-2.5 text-slate-500">{op.sequence ?? i + 1}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-800">{op.name}</td>
                        <td className="px-4 py-2.5 text-slate-600">{op.workCenter}</td>
                        <td className="px-4 py-2.5 text-right">{op.durationMins}</td>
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

const BillOfMaterials = () => {
  const { user } = useAuth();
  const canEdit = user?.role === 'ADMIN' || user?.role === 'MANUFACTURING_USER';

  const [boms, setBoms] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const [formModal, setFormModal] = useState({ open: false, bom: null });
  const [viewModal, setViewModal] = useState({ open: false, bom: null });
  const [deleteDialog, setDeleteDialog] = useState({ open: false, bom: null });

  const fetchAll = useCallback(async () => {
    try {
      const [bomRes, prodRes] = await Promise.all([getBOMs(), getProducts()]);
      setBoms(bomRes.data?.data || bomRes.data || []);
      setProducts(prodRes.data?.data || prodRes.data || []);
    } catch (error) {
      console.error('BoMs load failed', error);
      toast.error('Failed to load bill of materials.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const filteredBoms = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return boms;
    return boms.filter(
      (b) =>
        String(b.id).includes(q) ||
        (b.product?.name || '').toLowerCase().includes(q) ||
        (b.product?.sku || '').toLowerCase().includes(q) ||
        (b.notes || '').toLowerCase().includes(q)
    );
  }, [boms, search]);

  const paginatedBoms = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredBoms.slice(start, start + PAGE_SIZE);
  }, [filteredBoms, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  const handleDelete = async () => {
    if (!deleteDialog.bom) return;
    try {
      await deleteBOM(deleteDialog.bom.id);
      toast.success(`BoM #${deleteDialog.bom.id} deleted.`);
      setDeleteDialog({ open: false, bom: null });
      fetchAll();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to delete BoM.');
    }
  };

  const columns = [
    { header: 'BoM #', accessor: (item) => `#${item.id}` },
    { header: 'Product', accessor: 'product.name' },
    { header: 'Notes', accessor: 'notes' },
    { header: 'Components', accessor: (item) => item.components?.length ?? 0 },
    { header: 'Operations', accessor: (item) => item.operations?.length ?? 0 },
    { header: 'Updated', accessor: (item) => formatDate(item.updatedAt) },
    {
      header: 'Actions',
      accessor: (item) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewModal({ open: true, bom: item })}
            title="View BoM Details"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            <FiEye className="h-3.5 w-3.5" />
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setFormModal({ open: true, bom: item })}
                title="Edit BoM"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600"
              >
                <FiEdit2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteDialog({ open: true, bom: item })}
                title="Delete BoM"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"
              >
                <FiTrash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-gray-200 bg-white px-6 py-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-slate-900">Bill of Materials</h2>
            <p className="text-sm text-slate-500">Define component structures and routing operations for manufactured products.</p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setFormModal({ open: true, bom: null })}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <FiPlus className="h-4 w-4" /> New BoM
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="relative">
          <FiSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search BoMs by product name, SKU, or notes..."
            className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </div>
      </div>

      {loading ? (
        <LoadingSpinner fullPage={false} />
      ) : (
        <>
          <DataTable columns={columns} data={paginatedBoms} emptyMessage="No BoMs found." />
          <Pagination
            currentPage={currentPage}
            totalItems={filteredBoms.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </>
      )}

      <BomFormModal
        isOpen={formModal.open}
        onClose={() => setFormModal({ open: false, bom: null })}
        bom={formModal.bom}
        products={products}
        onSaved={fetchAll}
      />

      <BomDetailModal
        isOpen={viewModal.open}
        onClose={() => setViewModal({ open: false, bom: null })}
        bom={viewModal.bom}
      />

      <ConfirmDialog
        isOpen={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, bom: null })}
        onConfirm={handleDelete}
        title="Delete BoM"
        message={`Delete BoM #${deleteDialog.bom?.id} for "${deleteDialog.bom?.product?.name}"? BoMs referenced by Manufacturing Orders cannot be deleted.`}
        confirmText="Delete"
        variant="danger"
      />
    </div>
  );
};

export default BillOfMaterials;
