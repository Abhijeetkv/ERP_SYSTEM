import { useEffect, useState, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import { FiPlus, FiEdit2, FiTrash2, FiSearch } from 'react-icons/fi';
import {
  getVendors,
  createVendor,
  updateVendor,
  deleteVendor,
} from '../api/vendors';
import DataTable from '../components/DataTable';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import Pagination from '../components/Pagination';
import { useAuth } from '../context/AuthContext';

const PAGE_SIZE = 10;

const INITIAL_FORM = {
  name: '',
  contact: '',
  phone: '',
  email: '',
  address: '',
  gstNumber: '',
  companyRegNo: '',
};

const VendorModal = ({ isOpen, onClose, vendor, onSaved }) => {
  const isEdit = Boolean(vendor);
  const [form, setForm] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (vendor) {
      setForm({
        name: vendor.name || '',
        contact: vendor.contact || '',
        phone: vendor.phone || '',
        email: vendor.email || '',
        address: vendor.address || '',
        gstNumber: vendor.gstNumber || '',
        companyRegNo: vendor.companyRegNo || '',
      });
    } else {
      setForm(INITIAL_FORM);
    }
  }, [isOpen, vendor]);

  const setField = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Vendor name is required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        contact: form.contact.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        gstNumber: form.gstNumber.trim() || null,
        companyRegNo: form.companyRegNo.trim() || null,
      };

      if (isEdit) {
        await updateVendor(vendor.id, payload);
        toast.success('Vendor updated!');
      } else {
        await createVendor(payload);
        toast.success('Vendor created!');
      }
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to save vendor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={isEdit ? `Edit Vendor — ${vendor.name}` : 'Add Vendor'}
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
            form="vendor-form"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving && <LoadingSpinner size={14} className="text-white" />}
            {saving ? 'Saving…' : isEdit ? 'Update Vendor' : 'Add Vendor'}
          </button>
        </>
      }
    >
      <form id="vendor-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Vendor Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              placeholder="e.g. TimberCraft Suppliers Pvt. Ltd."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Contact Person / Info</label>
            <input
              type="text"
              value={form.contact}
              onChange={(e) => setField('contact', e.target.value)}
              placeholder="e.g. Rajesh Patel"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Phone Number</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setField('phone', e.target.value)}
              placeholder="e.g. +91 9876543210"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setField('email', e.target.value)}
              placeholder="e.g. sales@supplier.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">GST Number</label>
            <input
              type="text"
              value={form.gstNumber}
              onChange={(e) => setField('gstNumber', e.target.value)}
              placeholder="e.g. 24AABCU9603R1ZM"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Company Reg. No.</label>
            <input
              type="text"
              value={form.companyRegNo}
              onChange={(e) => setField('companyRegNo', e.target.value)}
              placeholder="e.g. U36100GJ2020PTC112233"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono outline-none focus:border-indigo-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600">Address</label>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => setField('address', e.target.value)}
              placeholder="Full vendor address..."
              className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
};

const Vendors = () => {
  const { user } = useAuth();
  const canEdit = user?.role === 'ADMIN';

  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [gstFilter, setGstFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  const [modalState, setModalState] = useState({ open: false, vendor: null });
  const [deleteDialog, setDeleteDialog] = useState({ open: false, vendor: null });

  const fetchVendors = useCallback(async () => {
    try {
      const res = await getVendors();
      setVendors(res.data?.data || res.data || []);
    } catch (error) {
      console.error('Vendors load failed', error);
      toast.error('Failed to load vendors.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchVendors();
  }, [fetchVendors]);

  const filteredVendors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vendors.filter((v) => {
      if (gstFilter === 'WITH_GST' && !v.gstNumber) return false;
      if (gstFilter === 'WITHOUT_GST' && v.gstNumber) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        (v.contact || '').toLowerCase().includes(q) ||
        (v.phone || '').toLowerCase().includes(q) ||
        (v.email || '').toLowerCase().includes(q) ||
        (v.gstNumber || '').toLowerCase().includes(q)
      );
    });
  }, [vendors, search, gstFilter]);

  const paginatedVendors = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredVendors.slice(start, start + PAGE_SIZE);
  }, [filteredVendors, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, gstFilter]);

  const handleDelete = async () => {
    if (!deleteDialog.vendor) return;
    try {
      await deleteVendor(deleteDialog.vendor.id);
      toast.success(`Vendor "${deleteDialog.vendor.name}" deleted.`);
      setDeleteDialog({ open: false, vendor: null });
      fetchVendors();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to delete vendor.');
    }
  };

  const columns = [
    { header: 'Name', accessor: 'name' },
    { header: 'Contact', accessor: 'contact' },
    { header: 'Phone', accessor: 'phone' },
    { header: 'Email', accessor: 'email' },
    { header: 'GST No.', accessor: (item) => item.gstNumber ? <span className="font-mono text-xs">{item.gstNumber}</span> : '-' },
    { header: 'Reg. No.', accessor: (item) => item.companyRegNo ? <span className="font-mono text-xs">{item.companyRegNo}</span> : '-' },
    { header: 'Address', accessor: (item) => item.address ? <span className="block max-w-xs truncate">{item.address}</span> : '-' },
    { header: 'Products', accessor: (item) => item.products?.length ?? 0 },
    ...(canEdit
      ? [
          {
            header: 'Actions',
            accessor: (item) => (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setModalState({ open: true, vendor: item })}
                  title="Edit Vendor"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600"
                >
                  <FiEdit2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteDialog({ open: true, vendor: item })}
                  title="Delete Vendor"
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
            <h2 className="text-2xl font-semibold text-slate-900">Vendors</h2>
            <p className="text-sm text-slate-500">Manage supplier contacts, GST numbers, and registration details.</p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setModalState({ open: true, vendor: null })}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <FiPlus className="h-4 w-4" /> Add Vendor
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
            placeholder="Search by vendor name, contact, phone, email, or GST..."
            className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        <select
          value={gstFilter}
          onChange={(e) => setGstFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="ALL">All Vendors</option>
          <option value="WITH_GST">GST Registered</option>
          <option value="WITHOUT_GST">No GST</option>
        </select>
      </div>

      {loading ? (
        <LoadingSpinner fullPage={false} />
      ) : (
        <>
          <DataTable columns={columns} data={paginatedVendors} emptyMessage="No vendors found." />
          <Pagination
            currentPage={currentPage}
            totalItems={filteredVendors.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </>
      )}

      <VendorModal
        isOpen={modalState.open}
        onClose={() => setModalState({ open: false, vendor: null })}
        vendor={modalState.vendor}
        onSaved={fetchVendors}
      />

      <ConfirmDialog
        isOpen={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, vendor: null })}
        onConfirm={handleDelete}
        title="Delete Vendor"
        message={`Delete vendor "${deleteDialog.vendor?.name}"? Vendors linked to purchase orders cannot be deleted.`}
        confirmText="Delete"
        variant="danger"
      />
    </div>
  );
};

export default Vendors;
