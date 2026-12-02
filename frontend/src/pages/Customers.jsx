import { useEffect, useState, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import { FiPlus, FiEdit2, FiTrash2, FiEye, FiSearch } from 'react-icons/fi';
import {
  getCustomers,
  getCustomer,
  createCustomer,
  updateCustomer,
  deleteCustomer,
} from '../api/customers';
import DataTable from '../components/DataTable';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatDate } from '../utils/format';

const PAGE_SIZE = 10;

const INITIAL_FORM = {
  name: '',
  phone: '',
  email: '',
  address: '',
  gstNumber: '',
  notes: '',
};

const CustomerModal = ({ isOpen, onClose, customer, onSaved }) => {
  const isEdit = Boolean(customer);
  const [form, setForm] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (customer) {
      setForm({
        name: customer.name || '',
        phone: customer.phone || '',
        email: customer.email || '',
        address: customer.address || '',
        gstNumber: customer.gstNumber || '',
        notes: customer.notes || '',
      });
    } else {
      setForm(INITIAL_FORM);
    }
  }, [isOpen, customer]);

  const setField = (field, val) => setForm((p) => ({ ...p, [field]: val }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Customer name is required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        gstNumber: form.gstNumber.trim() || null,
        notes: form.notes.trim() || null,
      };

      if (isEdit) {
        await updateCustomer(customer.id, payload);
        toast.success('Customer updated!');
      } else {
        await createCustomer(payload);
        toast.success('Customer created!');
      }
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to save customer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={isEdit ? `Edit Customer — ${customer.name}` : 'Add Customer'}
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="customer-form"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving && <LoadingSpinner size={14} className="text-white" />}
            {saving ? 'Saving…' : isEdit ? 'Update Customer' : 'Add Customer'}
          </button>
        </>
      }
    >
      <form id="customer-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Customer Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Phone</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setField('phone', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setField('email', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">GST Number</label>
            <input
              type="text"
              value={form.gstNumber}
              onChange={(e) => setField('gstNumber', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase outline-none focus:border-indigo-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600">Address</label>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => setField('address', e.target.value)}
              className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setField('notes', e.target.value)}
              className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
};

const CustomerHistoryModal = ({ isOpen, onClose, customerId }) => {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !customerId) return;
    setLoading(true);
    getCustomer(customerId)
      .then((res) => setDetail(res.data?.data || null))
      .catch(() => toast.error('Failed to load customer order history.'))
      .finally(() => setLoading(false));
  }, [isOpen, customerId]);

  const totalSpent = useMemo(
    () =>
      (detail?.salesOrders || [])
        .filter((o) => o.status !== 'CANCELLED')
        .reduce((sum, o) => sum + Number(o.totals?.grandTotal || 0), 0),
    [detail]
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={detail ? `Customer History — ${detail.name}` : 'Customer History'}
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
      {loading ? (
        <div className="flex justify-center py-8">
          <LoadingSpinner />
        </div>
      ) : !detail ? (
        <p className="py-6 text-center text-sm text-slate-400">Customer details unavailable.</p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-4">
            <div>
              <span className="block text-slate-400">Phone</span>
              <span className="font-semibold text-slate-900">{detail.phone || '-'}</span>
            </div>
            <div>
              <span className="block text-slate-400">GST No.</span>
              <span className="font-mono font-semibold text-slate-900">{detail.gstNumber || '-'}</span>
            </div>
            <div>
              <span className="block text-slate-400">Orders</span>
              <span className="font-semibold text-slate-900">{detail.salesOrders?.length || 0}</span>
            </div>
            <div>
              <span className="block text-slate-400">Total Value</span>
              <span className="font-bold text-indigo-600">{formatCurrency(totalSpent)}</span>
            </div>
          </div>

          {!detail.salesOrders?.length ? (
            <p className="py-6 text-center text-xs text-slate-400">No sales orders for this customer yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Invoice #</th>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                    <th className="px-4 py-2.5 text-right">Paid</th>
                    <th className="px-4 py-2.5 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.salesOrders.map((so) => (
                    <tr key={so.id}>
                      <td className="px-4 py-2.5 font-mono font-semibold">{so.invoiceNo || `#${so.id}`}</td>
                      <td className="px-4 py-2.5">{formatDate(so.orderDate)}</td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={so.status} />
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold">
                        {formatCurrency(so.totals?.grandTotal)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-emerald-600">
                        {formatCurrency(so.totals?.paidAmount)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-red-600">
                        {formatCurrency(so.totals?.balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};

const Customers = () => {
  const { user } = useAuth();
  const canEdit = user?.role === 'ADMIN' || user?.role === 'SALES_USER';

  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const [formModal, setFormModal] = useState({ open: false, customer: null });
  const [historyModal, setHistoryModal] = useState({ open: false, customerId: null });
  const [deleteDialog, setDeleteDialog] = useState({ open: false, customer: null });

  const fetchCustomers = useCallback(async () => {
    try {
      const res = await getCustomers();
      setCustomers(res.data?.data || []);
    } catch (err) {
      console.error('Customers load failed', err);
      toast.error('Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.gstNumber || '').toLowerCase().includes(q)
    );
  }, [customers, search]);

  const paginatedCustomers = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredCustomers.slice(start, start + PAGE_SIZE);
  }, [filteredCustomers, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  const handleDelete = async () => {
    if (!deleteDialog.customer) return;
    try {
      await deleteCustomer(deleteDialog.customer.id);
      toast.success(`Customer "${deleteDialog.customer.name}" deleted.`);
      setDeleteDialog({ open: false, customer: null });
      fetchCustomers();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to delete customer.');
    }
  };

  const columns = [
    { header: 'Name', accessor: 'name' },
    { header: 'Phone', accessor: 'phone' },
    { header: 'Email', accessor: 'email' },
    { header: 'GST No.', accessor: (item) => item.gstNumber ? <span className="font-mono text-xs">{item.gstNumber}</span> : '-' },
    { header: 'Address', accessor: (item) => item.address ? <span className="block max-w-xs truncate">{item.address}</span> : '-' },
    { header: 'Orders', accessor: (item) => item._count?.salesOrders ?? 0 },
    {
      header: 'Actions',
      accessor: (item) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setHistoryModal({ open: true, customerId: item.id })}
            title="Order History"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            <FiEye className="h-3.5 w-3.5" />
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setFormModal({ open: true, customer: item })}
                title="Edit Customer"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600"
              >
                <FiEdit2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteDialog({ open: true, customer: item })}
                title="Delete Customer"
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
            <h2 className="text-2xl font-semibold text-slate-900">Customers</h2>
            <p className="text-sm text-slate-500">Manage customer contacts, GST details, and order histories.</p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setFormModal({ open: true, customer: null })}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <FiPlus className="h-4 w-4" /> Add Customer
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
            placeholder="Search by customer name, phone, email, or GST..."
            className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {loading ? (
        <LoadingSpinner fullPage={false} />
      ) : (
        <>
          <DataTable columns={columns} data={paginatedCustomers} emptyMessage="No customers found." />
          <Pagination
            currentPage={currentPage}
            totalItems={filteredCustomers.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </>
      )}

      <CustomerModal
        isOpen={formModal.open}
        onClose={() => setFormModal({ open: false, customer: null })}
        customer={formModal.customer}
        onSaved={fetchCustomers}
      />

      <CustomerHistoryModal
        isOpen={historyModal.open}
        onClose={() => setHistoryModal({ open: false, customerId: null })}
        customerId={historyModal.customerId}
      />

      <ConfirmDialog
        isOpen={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, customer: null })}
        onConfirm={handleDelete}
        title="Delete Customer"
        message={`Delete customer "${deleteDialog.customer?.name}"? Customers with linked sales orders cannot be deleted.`}
        confirmText="Delete"
        variant="danger"
      />
    </div>
  );
};

export default Customers;

