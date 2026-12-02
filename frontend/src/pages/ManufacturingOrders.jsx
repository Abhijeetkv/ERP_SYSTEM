import { useEffect, useState, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  FiPlus,
  FiEdit2,
  FiTrash2,
  FiCheck,
  FiPlay,
  FiCheckCircle,
  FiEye,
  FiSearch,
  FiAlertTriangle,
} from 'react-icons/fi';
import StatusBadge from '../components/StatusBadge';
import DataTable from '../components/DataTable';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import Pagination from '../components/Pagination';
import SearchableSelect from '../components/SearchableSelect';
import {
  getManufacturingOrders,
  createManufacturingOrder,
  updateManufacturingOrder,
  deleteManufacturingOrder,
  confirmMO,
  startMO,
  completeMO,
  updateWorkOrder,
} from '../api/manufacturing';
import { getBOMs } from '../api/bom';
import { getProducts } from '../api/products';
import { getAssignees } from '../api/users';
import { useAuth } from '../context/AuthContext';
import { formatDate } from '../utils/format';

const PAGE_SIZE = 10;

// ─── Create / Edit Manufacturing Order Modal ───────────────────────────────────
const MoFormModal = ({ isOpen, onClose, order, products, boms, assignees, onSaved }) => {
  const isEdit = Boolean(order);
  const [productId, setProductId] = useState('');
  const [bomId, setBomId] = useState('');
  const [qty, setQty] = useState('1');
  const [assignedToId, setAssignedToId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (order) {
      setProductId(String(order.productId || ''));
      setBomId(String(order.bomId || ''));
      setQty(String(order.qty || 1));
      setAssignedToId(order.assignedToId ? String(order.assignedToId) : '');
    } else {
      setProductId('');
      setBomId('');
      setQty('1');
      setAssignedToId('');
    }
  }, [isOpen, order]);

  const productBoms = useMemo(
    () => (productId ? boms.filter((b) => String(b.productId) === String(productId)) : boms),
    [boms, productId]
  );

  const selectedBom = useMemo(
    () => boms.find((b) => String(b.id) === String(bomId)),
    [boms, bomId]
  );

  const handleProductChange = (val) => {
    setProductId(val);
    const matching = boms.filter((b) => String(b.productId) === String(val));
    setBomId(matching.length === 1 ? String(matching[0].id) : '');
  };

  const handleBomChange = (val) => {
    setBomId(val);
    const found = boms.find((b) => String(b.id) === String(val));
    if (found && !productId) {
      setProductId(String(found.productId));
    }
  };

  const parsedQty = Math.max(1, parseInt(qty, 10) || 1);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!productId || !bomId) {
      toast.error('Product and BoM are required.');
      return;
    }
    const q = parseInt(qty, 10);
    if (!Number.isInteger(q) || q <= 0) {
      toast.error('Production quantity must be a positive integer.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        productId: parseInt(productId, 10),
        bomId: parseInt(bomId, 10),
        qty: q,
        assignedToId: assignedToId ? parseInt(assignedToId, 10) : null,
      };

      if (isEdit) {
        await updateManufacturingOrder(order.id, payload);
        toast.success(`Manufacturing Order #${order.id} updated!`);
      } else {
        await createManufacturingOrder(payload);
        toast.success('Manufacturing Order created!');
      }
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to save manufacturing order.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={isEdit ? `Edit MO #${order.id}` : 'Create Manufacturing Order'}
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
            form="mo-form"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving && <LoadingSpinner size={14} className="text-white" />}
            {saving ? 'Saving…' : isEdit ? 'Update MO' : 'Create MO'}
          </button>
        </>
      }
    >
      <form id="mo-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Product <span className="text-red-500">*</span>
            </label>
            <SearchableSelect
              options={products}
              value={productId}
              onChange={handleProductChange}
              placeholder="Select product..."
              searchPlaceholder="Search products..."
              getOptionLabel={(p) => `${p.name} (${p.sku})`}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Bill of Materials <span className="text-red-500">*</span>
            </label>
            <SearchableSelect
              options={productBoms}
              value={bomId}
              onChange={handleBomChange}
              placeholder={productBoms.length ? 'Select BoM...' : 'No BoM for product'}
              searchPlaceholder="Search BoMs..."
              getOptionLabel={(b) => `BoM #${b.id} — ${b.product?.name}${b.notes ? ` (${b.notes})` : ''}`}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Production Quantity <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="1"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Assign To</label>
            <SearchableSelect
              options={assignees}
              value={assignedToId}
              onChange={setAssignedToId}
              placeholder="Unassigned"
              searchPlaceholder="Search users..."
              getOptionLabel={(u) => `${u.name} (${u.role.replace(/_/g, ' ')})`}
            />
          </div>
        </div>

        {/* Required Component Preview */}
        {selectedBom && (
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Required Components (for {parsedQty} unit{parsedQty !== 1 ? 's' : ''})
            </h4>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Component</th>
                    <th className="px-4 py-2 text-right">Per Unit</th>
                    <th className="px-4 py-2 text-right">Total Needed</th>
                    <th className="px-4 py-2 text-right">Free to Use</th>
                    <th className="px-4 py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(selectedBom.components || []).map((comp) => {
                    const needed = comp.qty * parsedQty;
                    const prod = products.find((p) => p.id === comp.componentProductId) || comp.componentProduct;
                    const free = prod ? prod.onHandQty - prod.reservedQty : 0;
                    const short = Math.max(0, needed - Math.max(0, free));
                    return (
                      <tr key={comp.id}>
                        <td className="px-4 py-2 font-medium text-slate-800">{prod?.name}</td>
                        <td className="px-4 py-2 text-right">{comp.qty}</td>
                        <td className="px-4 py-2 text-right font-semibold">{needed}</td>
                        <td className="px-4 py-2 text-right">{free}</td>
                        <td className="px-4 py-2 text-right">
                          {short > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                              <FiAlertTriangle className="h-3 w-3" /> Short {short} (Auto-procure on confirm)
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              In Stock
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
};

// ─── MO Execution / Detail Modal ───────────────────────────────────────────────
const MoDetailModal = ({ isOpen, onClose, order, assignees, canEdit, onUpdated }) => {
  const [updatingWoId, setUpdatingWoId] = useState(null);
  const [assigning, setAssigning] = useState(false);

  if (!order) return null;

  const workOrders = order.workOrders || [];
  const doneCount = workOrders.filter((w) => w.status === 'DONE').length;
  const progressPct = workOrders.length > 0 ? Math.round((doneCount / workOrders.length) * 100) : 0;

  const handleWoStatusChange = async (woId, nextStatus) => {
    setUpdatingWoId(woId);
    try {
      await updateWorkOrder(woId, { status: nextStatus });
      toast.success('Work order status updated.');
      onUpdated();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to update work order.');
    } finally {
      setUpdatingWoId(null);
    }
  };

  const handleAssigneeChange = async (newAssigneeId) => {
    setAssigning(true);
    try {
      await updateManufacturingOrder(order.id, {
        assignedToId: newAssigneeId ? parseInt(newAssigneeId, 10) : null,
      });
      toast.success('Assignee updated.');
      onUpdated();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to update assignee.');
    } finally {
      setAssigning(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Manufacturing Order #${order.id} — ${order.product?.name}`}
      size="xl"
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
        <div className="grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-4">
          <div>
            <span className="block text-slate-400">Product & Qty</span>
            <span className="font-semibold text-slate-900">
              {order.product?.name} × {order.qty}
            </span>
          </div>
          <div>
            <span className="block text-slate-400">BoM</span>
            <span className="font-semibold text-slate-900">BoM #{order.bomId}</span>
          </div>
          <div>
            <span className="block text-slate-400">Status</span>
            <StatusBadge status={order.status} />
          </div>
          <div>
            <span className="block mb-1 text-slate-400">Assigned To</span>
            {canEdit && ['DRAFT', 'CONFIRMED', 'IN_PROGRESS'].includes(order.status) ? (
              <select
                disabled={assigning}
                value={order.assignedToId ? String(order.assignedToId) : ''}
                onChange={(e) => handleAssigneeChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs outline-none focus:border-indigo-500"
              >
                <option value="">Unassigned</option>
                {assignees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-semibold text-slate-900">{order.assignedTo?.name || 'Unassigned'}</span>
            )}
          </div>
        </div>

        {/* Component Consumption / Production Summary */}
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Component Consumption & Production
          </h4>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2">Component</th>
                  <th className="px-4 py-2 text-right">Qty / Unit</th>
                  <th className="px-4 py-2 text-right">Total Required</th>
                  <th className="px-4 py-2 text-right">Stock State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(order.bom?.components || []).map((c) => {
                  const totalReq = c.qty * order.qty;
                  const stateLabel =
                    order.status === 'DONE'
                      ? `Consumed (-${totalReq})`
                      : order.status === 'DRAFT'
                      ? 'Pending Confirm'
                      : 'Reserved / Procured';
                  return (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{c.componentProduct?.name}</td>
                      <td className="px-4 py-2.5 text-right">{c.qty}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">{totalReq}</td>
                      <td className="px-4 py-2.5 text-right text-slate-600">{stateLabel}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {order.status === 'DONE' && (
            <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
              Finished Goods Produced: +{order.qty} units of {order.product?.name} added to inventory.
            </p>
          )}
        </div>

        {/* Work Orders */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Work Orders ({doneCount}/{workOrders.length} Done)
            </h4>
            <span className="text-xs font-semibold text-indigo-600">{progressPct}%</span>
          </div>
          <div className="mb-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {workOrders.length === 0 ? (
            <p className="text-xs text-slate-400">No work orders for this manufacturing order.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Operation</th>
                    <th className="px-4 py-2">Work Center</th>
                    <th className="px-4 py-2 text-right">Duration</th>
                    <th className="px-4 py-2">Status</th>
                    {canEdit && order.status === 'IN_PROGRESS' && (
                      <th className="px-4 py-2 text-right">Update Status</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workOrders.map((wo) => (
                    <tr key={wo.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{wo.operationName}</td>
                      <td className="px-4 py-2.5 text-slate-600">{wo.workCenter}</td>
                      <td className="px-4 py-2.5 text-right">{wo.durationMins} mins</td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={wo.status} />
                      </td>
                      {canEdit && order.status === 'IN_PROGRESS' && (
                        <td className="px-4 py-2.5 text-right">
                          <select
                            disabled={updatingWoId === wo.id}
                            value={wo.status}
                            onChange={(e) => handleWoStatusChange(wo.id, e.target.value)}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs outline-none focus:border-indigo-500"
                          >
                            <option value="PENDING">PENDING</option>
                            <option value="IN_PROGRESS">IN_PROGRESS</option>
                            <option value="DONE">DONE</option>
                          </select>
                        </td>
                      )}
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

// ─── Main ManufacturingOrders Page ─────────────────────────────────────────────
const ManufacturingOrders = () => {
  const { user } = useAuth();
  const canEdit = user?.role === 'ADMIN' || user?.role === 'MANUFACTURING_USER';

  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [boms, setBoms] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  const [formModal, setFormModal] = useState({ open: false, order: null });
  const [detailModal, setDetailModal] = useState({ open: false, orderId: null });
  const [confirmDialog, setConfirmDialog] = useState({ open: false, type: null, order: null });

  const fetchAll = useCallback(async () => {
    try {
      const [moRes, prodRes, bomRes, userRes] = await Promise.all([
        getManufacturingOrders(),
        getProducts(),
        getBOMs(),
        getAssignees().catch(() => ({ data: { data: [] } })),
      ]);
      setOrders(moRes.data?.data || moRes.data || []);
      setProducts(prodRes.data?.data || prodRes.data || []);
      setBoms(bomRes.data?.data || bomRes.data || []);
      setAssignees(userRes.data?.data || []);
    } catch (error) {
      console.error('Manufacturing orders load failed', error);
      toast.error('Failed to load manufacturing orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const activeDetailOrder = useMemo(
    () => orders.find((o) => o.id === detailModal.orderId) || null,
    [orders, detailModal.orderId]
  );

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(o.id).includes(q) ||
        (o.product?.name || '').toLowerCase().includes(q) ||
        (o.assignedTo?.name || '').toLowerCase().includes(q)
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

  const handleActionConfirm = async () => {
    const { type, order } = confirmDialog;
    if (!order) return;
    try {
      if (type === 'confirm') {
        const res = await confirmMO(order.id);
        const notifications = res.data?.data?.procurementNotifications || [];
        toast.success(`MO #${order.id} confirmed!`);
        notifications.forEach((n) => {
          if (n.type === 'ERROR') {
            toast.error(`Auto-procurement warning: ${n.message}`);
          } else if (n.message) {
            toast.success(n.message);
          }
        });
      } else if (type === 'start') {
        await startMO(order.id);
        toast.success(`MO #${order.id} started!`);
      } else if (type === 'complete') {
        await completeMO(order.id);
        toast.success(`MO #${order.id} completed! Finished goods added to inventory.`);
      } else if (type === 'delete') {
        await deleteManufacturingOrder(order.id);
        toast.success(`MO #${order.id} deleted.`);
      }
      setConfirmDialog({ open: false, type: null, order: null });
      fetchAll();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Action failed.');
    }
  };

  const columns = [
    { header: 'Order #', accessor: (item) => `#${item.id}` },
    { header: 'Product', accessor: 'product.name' },
    { header: 'Qty', accessor: 'qty' },
    { header: 'Status', accessor: (item) => <StatusBadge status={item.status} /> },
    {
      header: 'Progress',
      accessor: (item) => {
        const wos = item.workOrders || [];
        const done = wos.filter((w) => w.status === 'DONE').length;
        return wos.length ? `${done}/${wos.length} WOs` : '-';
      },
    },
    { header: 'Assigned To', accessor: (item) => item.assignedTo?.name || 'Unassigned' },
    { header: 'Updated', accessor: (item) => formatDate(item.updatedAt) },
    {
      header: 'Actions',
      accessor: (item) => {
        const isDraft = item.status === 'DRAFT';
        const isConfirmed = item.status === 'CONFIRMED';
        const isInProgress = item.status === 'IN_PROGRESS';
        return (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setDetailModal({ open: true, orderId: item.id })}
              title="View Details & Work Orders"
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
                  title="Edit Draft MO"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <FiEdit2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!isDraft}
                  onClick={() => setConfirmDialog({ open: true, type: 'confirm', order: item })}
                  title="Confirm MO"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-blue-50 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <FiCheck className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!isConfirmed}
                  onClick={() => setConfirmDialog({ open: true, type: 'start', order: item })}
                  title="Start Production"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <FiPlay className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!isInProgress}
                  onClick={() => setConfirmDialog({ open: true, type: 'complete', order: item })}
                  title="Complete Production"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-emerald-50 hover:text-emerald-600 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <FiCheckCircle className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!isDraft}
                  onClick={() => setConfirmDialog({ open: true, type: 'delete', order: item })}
                  title="Delete Draft MO"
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

  const dialogConfig = {
    confirm: {
      title: 'Confirm Manufacturing Order',
      message: `Confirm MO #${confirmDialog.order?.id}? Component stock will be reserved and any shortfalls will trigger auto-procurement.`,
      confirmText: 'Confirm MO',
      variant: 'warning',
    },
    start: {
      title: 'Start Production',
      message: `Start production for MO #${confirmDialog.order?.id} (${confirmDialog.order?.product?.name} × ${confirmDialog.order?.qty})?`,
      confirmText: 'Start Production',
      variant: 'warning',
    },
    complete: {
      title: 'Complete Manufacturing Order',
      message: `Complete MO #${confirmDialog.order?.id}? Required components will be consumed and ${confirmDialog.order?.qty} units of ${confirmDialog.order?.product?.name} will be added to stock.`,
      confirmText: 'Complete MO',
      variant: 'warning',
    },
    delete: {
      title: 'Delete Manufacturing Order',
      message: `Delete draft MO #${confirmDialog.order?.id}? This action cannot be undone.`,
      confirmText: 'Delete',
      variant: 'danger',
    },
  };

  const activeDialog = dialogConfig[confirmDialog.type] || dialogConfig.delete;

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-gray-200 bg-white px-6 py-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-slate-900">Manufacturing Orders</h2>
            <p className="text-sm text-slate-500">Schedule production, reserve components, execute work orders, and produce finished goods.</p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setFormModal({ open: true, order: null })}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <FiPlus className="h-4 w-4" /> New Manufacturing Order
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
            placeholder="Search by order #, product, or assignee..."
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
          <option value="IN_PROGRESS">In Progress</option>
          <option value="DONE">Done</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      {loading ? (
        <LoadingSpinner fullPage={false} />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={paginatedOrders}
            emptyMessage="No manufacturing orders found."
          />
          <Pagination
            currentPage={currentPage}
            totalItems={filteredOrders.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </>
      )}

      <MoFormModal
        isOpen={formModal.open}
        onClose={() => setFormModal({ open: false, order: null })}
        order={formModal.order}
        products={products}
        boms={boms}
        assignees={assignees}
        onSaved={fetchAll}
      />

      <MoDetailModal
        isOpen={detailModal.open}
        onClose={() => setDetailModal({ open: false, orderId: null })}
        order={activeDetailOrder}
        assignees={assignees}
        canEdit={canEdit}
        onUpdated={fetchAll}
      />

      <ConfirmDialog
        isOpen={confirmDialog.open}
        onClose={() => setConfirmDialog({ open: false, type: null, order: null })}
        onConfirm={handleActionConfirm}
        title={activeDialog.title}
        message={activeDialog.message}
        confirmText={activeDialog.confirmText}
        variant={activeDialog.variant}
      />
    </div>
  );
};

export default ManufacturingOrders;
