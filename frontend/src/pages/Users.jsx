import { useEffect, useState, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  FiPlus,
  FiEdit2,
  FiKey,
  FiUserCheck,
  FiUserX,
  FiSearch,
} from 'react-icons/fi';
import {
  getUsers,
  createUser,
  updateUser,
  updateUserStatus,
  resetUserPassword,
} from '../api/users';
import DataTable from '../components/DataTable';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import Pagination from '../components/Pagination';
import { useAuth } from '../context/AuthContext';
import { formatDate } from '../utils/format';

const PAGE_SIZE = 10;

const ROLES = [
  'ADMIN',
  'BUSINESS_OWNER',
  'SALES_USER',
  'PURCHASE_USER',
  'MANUFACTURING_USER',
  'INVENTORY_MANAGER',
  'PRODUCT_MANAGER',
];

const roleColors = {
  ADMIN: 'bg-purple-100 text-purple-700',
  BUSINESS_OWNER: 'bg-emerald-100 text-emerald-700',
  SALES_USER: 'bg-blue-100 text-blue-700',
  PURCHASE_USER: 'bg-amber-100 text-amber-700',
  MANUFACTURING_USER: 'bg-indigo-100 text-indigo-700',
  INVENTORY_MANAGER: 'bg-teal-100 text-teal-700',
  PRODUCT_MANAGER: 'bg-cyan-100 text-cyan-700',
};

const UserFormModal = ({ isOpen, onClose, editingUser, onSaved }) => {
  const isEdit = Boolean(editingUser);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('SALES_USER');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingUser) {
      setName(editingUser.name || '');
      setEmail(editingUser.email || '');
      setPassword('');
      setRole(editingUser.role || 'SALES_USER');
      setIsActive(editingUser.isActive !== false);
    } else {
      setName('');
      setEmail('');
      setPassword('');
      setRole('SALES_USER');
      setIsActive(true);
    }
  }, [isOpen, editingUser]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      toast.error('Name and email are required.');
      return;
    }
    if (!isEdit && password.length < 6) {
      toast.error('Password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    try {
      if (isEdit) {
        await updateUser(editingUser.id, {
          name: name.trim(),
          email: email.trim(),
          role,
          isActive,
        });
        toast.success('User updated!');
      } else {
        await createUser({
          name: name.trim(),
          email: email.trim(),
          password,
          role,
          isActive,
        });
        toast.success('User created!');
      }
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to save user.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={isEdit ? `Edit User — ${editingUser.name}` : 'Create User'}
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
            form="user-form"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving && <LoadingSpinner size={14} className="text-white" />}
            {saving ? 'Saving…' : isEdit ? 'Update User' : 'Create User'}
          </button>
        </>
      }
    >
      <form id="user-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">
            Full Name <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            required
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">
            Email Address <span className="text-red-500">*</span>
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            required
          />
        </div>
        {!isEdit && (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Password <span className="text-red-500">*</span>
            </label>
            <input
              type="password"
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              required
            />
          </div>
        )}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Role</label>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
          />
          Active account
        </label>
      </form>
    </Modal>
  );
};

const ResetPasswordModal = ({ isOpen, onClose, targetUser }) => {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPassword('');
      setConfirm('');
    }
  }, [isOpen]);

  if (!targetUser) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password.length < 6) {
      toast.error('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      toast.error('Passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      await resetUserPassword(targetUser.id, password);
      toast.success(`Password reset for ${targetUser.email}.`);
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to reset password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={`Reset Password — ${targetUser.name}`}
      size="sm"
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
            form="reset-pw-form"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving && <LoadingSpinner size={14} className="text-white" />}
            Reset Password
          </button>
        </>
      }
    >
      <form id="reset-pw-form" onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">New Password</label>
          <input
            type="password"
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            required
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Confirm Password</label>
          <input
            type="password"
            minLength={6}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            required
          />
        </div>
      </form>
    </Modal>
  );
};

const Users = () => {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  const [formModal, setFormModal] = useState({ open: false, user: null });
  const [pwModal, setPwModal] = useState({ open: false, user: null });
  const [statusDialog, setStatusDialog] = useState({ open: false, user: null });

  const fetchUsers = useCallback(async () => {
    try {
      const res = await getUsers();
      setUsers(res.data?.data || []);
    } catch (err) {
      console.error('Users load failed', err);
      toast.error('Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (statusFilter === 'ACTIVE' && u.isActive === false) return false;
      if (statusFilter === 'INACTIVE' && u.isActive !== false) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  const paginatedUsers = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredUsers.slice(start, start + PAGE_SIZE);
  }, [filteredUsers, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, roleFilter, statusFilter]);

  const handleToggleStatus = async () => {
    const target = statusDialog.user;
    if (!target) return;
    try {
      const nextActive = target.isActive === false;
      await updateUserStatus(target.id, nextActive);
      toast.success(`User ${nextActive ? 'activated' : 'deactivated'}.`);
      setStatusDialog({ open: false, user: null });
      fetchUsers();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to update status.');
    }
  };

  const columns = [
    { header: 'Name', accessor: 'name' },
    { header: 'Email', accessor: 'email' },
    {
      header: 'Role',
      accessor: (item) => (
        <span
          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            roleColors[item.role] || 'bg-gray-100 text-gray-700'
          }`}
        >
          {item.role.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      header: 'Status',
      accessor: (item) => (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            item.isActive === false
              ? 'bg-rose-100 text-rose-700'
              : 'bg-emerald-100 text-emerald-700'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              item.isActive === false ? 'bg-rose-500' : 'bg-emerald-500'
            }`}
          />
          {item.isActive === false ? 'Inactive' : 'Active'}
        </span>
      ),
    },
    { header: 'Created', accessor: (item) => formatDate(item.createdAt) },
    {
      header: 'Actions',
      accessor: (item) => {
        const isSelf = item.id === currentUser?.id;
        return (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setFormModal({ open: true, user: item })}
              title="Edit User"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600"
            >
              <FiEdit2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPwModal({ open: true, user: item })}
              title="Reset Password"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-amber-50 hover:text-amber-600"
            >
              <FiKey className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={isSelf}
              onClick={() => setStatusDialog({ open: true, user: item })}
              title={item.isActive === false ? 'Activate Account' : 'Deactivate Account'}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30"
            >
              {item.isActive === false ? (
                <FiUserCheck className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <FiUserX className="h-3.5 w-3.5 text-red-500" />
              )}
            </button>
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
            <h2 className="text-2xl font-semibold text-slate-900">User Management</h2>
            <p className="text-sm text-slate-500">Manage user accounts, role assignments, and password resets.</p>
          </div>
          <button
            type="button"
            onClick={() => setFormModal({ open: true, user: null })}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <FiPlus className="h-4 w-4" /> Add User
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <FiSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, or role..."
            className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="ALL">All Roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
      </div>

      {loading ? (
        <LoadingSpinner fullPage={false} />
      ) : (
        <>
          <DataTable columns={columns} data={paginatedUsers} emptyMessage="No users found." />
          <Pagination
            currentPage={currentPage}
            totalItems={filteredUsers.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </>
      )}

      <UserFormModal
        isOpen={formModal.open}
        onClose={() => setFormModal({ open: false, user: null })}
        editingUser={formModal.user}
        onSaved={fetchUsers}
      />

      <ResetPasswordModal
        isOpen={pwModal.open}
        onClose={() => setPwModal({ open: false, user: null })}
        targetUser={pwModal.user}
      />

      <ConfirmDialog
        isOpen={statusDialog.open}
        onClose={() => setStatusDialog({ open: false, user: null })}
        onConfirm={handleToggleStatus}
        title={statusDialog.user?.isActive === false ? 'Activate User' : 'Deactivate User'}
        message={
          statusDialog.user?.isActive === false
            ? `Reactivate account for "${statusDialog.user?.name}" (${statusDialog.user?.email})?`
            : `Deactivate "${statusDialog.user?.name}" (${statusDialog.user?.email})? They will be blocked from signing in.`
        }
        confirmText={statusDialog.user?.isActive === false ? 'Activate' : 'Deactivate'}
        variant={statusDialog.user?.isActive === false ? 'warning' : 'danger'}
      />
    </div>
  );
};

export default Users;

