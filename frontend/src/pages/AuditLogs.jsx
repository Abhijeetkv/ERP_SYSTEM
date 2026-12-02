import { useEffect, useState, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import { FiSearch, FiEye, FiRefreshCw } from 'react-icons/fi';
import { getAuditLogs } from '../api/audit';
import { getUsers } from '../api/users';
import DataTable from '../components/DataTable';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import Pagination from '../components/Pagination';
import { formatDateTime } from '../utils/format';

const PAGE_SIZE = 15;

const formatJsonValue = (val) => {
  if (val === undefined) return '—';
  if (val === null) return 'null';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
};

const computeDiffRows = (beforeData, afterData) => {
  const b = beforeData && typeof beforeData === 'object' && !Array.isArray(beforeData) ? beforeData : {};
  const a = afterData && typeof afterData === 'object' && !Array.isArray(afterData) ? afterData : {};
  const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)]));

  return keys.map((key) => {
    const oldVal = b[key];
    const newVal = a[key];
    const same = JSON.stringify(oldVal) === JSON.stringify(newVal);
    return { key, oldVal, newVal, changed: !same };
  });
};

const AuditDiffModal = ({ isOpen, onClose, log }) => {
  const [showRaw, setShowRaw] = useState(false);

  if (!log) return null;
  const diffRows = computeDiffRows(log.beforeData, log.afterData);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Audit Log #${log.id} — ${log.module} ${log.action}`}
      size="xl"
      footer={
        <div className="flex w-full items-center justify-between">
          <button
            type="button"
            onClick={() => setShowRaw((p) => !p)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {showRaw ? 'Show Field Diff' : 'Show Raw JSON'}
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
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-4">
          <div>
            <span className="block text-slate-400">Module</span>
            <span className="font-semibold text-slate-900">{log.module}</span>
          </div>
          <div>
            <span className="block text-slate-400">Action</span>
            <span className="font-semibold text-slate-900">{log.action}</span>
          </div>
          <div>
            <span className="block text-slate-400">Changed By</span>
            <span className="font-semibold text-slate-900">
              {log.changedBy?.name || 'System'} ({log.changedBy?.role || '-'})
            </span>
          </div>
          <div>
            <span className="block text-slate-400">Timestamp</span>
            <span className="font-semibold text-slate-900">{formatDateTime(log.createdAt)}</span>
          </div>
        </div>

        {showRaw ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <h4 className="mb-1.5 text-xs font-semibold uppercase text-slate-500">Before Data</h4>
              <pre className="max-h-80 overflow-auto rounded-xl border border-slate-200 bg-slate-900 p-3 text-xs text-slate-100">
                {log.beforeData ? JSON.stringify(log.beforeData, null, 2) : 'null'}
              </pre>
            </div>
            <div>
              <h4 className="mb-1.5 text-xs font-semibold uppercase text-slate-500">After Data</h4>
              <pre className="max-h-80 overflow-auto rounded-xl border border-slate-200 bg-slate-900 p-3 text-xs text-slate-100">
                {log.afterData ? JSON.stringify(log.afterData, null, 2) : 'null'}
              </pre>
            </div>
          </div>
        ) : diffRows.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">No before/after payload recorded.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Field</th>
                  <th className="px-4 py-2.5">Before</th>
                  <th className="px-4 py-2.5">After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {diffRows.map((row) => (
                  <tr key={row.key} className={row.changed ? 'bg-amber-50/50' : ''}>
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-700">{row.key}</td>
                    <td className="max-w-xs break-all px-4 py-2.5 font-mono text-red-700">
                      {formatJsonValue(row.oldVal)}
                    </td>
                    <td className="max-w-xs break-all px-4 py-2.5 font-mono text-emerald-700">
                      {formatJsonValue(row.newVal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
};

const AuditLogs = () => {
  const [logs, setLogs] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState(null);

  const fetchLogs = useCallback(async () => {
    try {
      setLoading(true);
      const filters = {};
      if (moduleFilter) filters.module = moduleFilter;
      if (actionFilter) filters.action = actionFilter;
      if (userFilter) filters.changedById = userFilter;
      if (startDate) filters.startDate = startDate;
      if (endDate) filters.endDate = endDate;

      const [logRes, userRes] = await Promise.all([
        getAuditLogs(filters),
        getUsers().catch(() => ({ data: { data: [] } })),
      ]);
      setLogs(logRes.data?.data || logRes.data || []);
      setUsers(userRes.data?.data || []);
    } catch (error) {
      console.error('Audit logs load failed', error);
      toast.error('Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [moduleFilter, actionFilter, userFilter, startDate, endDate]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const uniqueModules = useMemo(
    () => Array.from(new Set(logs.map((l) => l.module).filter(Boolean))).sort(),
    [logs]
  );

  const uniqueActions = useMemo(
    () => Array.from(new Set(logs.map((l) => l.action).filter(Boolean))).sort(),
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        (l.module || '').toLowerCase().includes(q) ||
        (l.action || '').toLowerCase().includes(q) ||
        String(l.referenceId || '').includes(q) ||
        (l.changedBy?.name || '').toLowerCase().includes(q) ||
        JSON.stringify(l.afterData || {}).toLowerCase().includes(q)
    );
  }, [logs, search]);

  const paginatedLogs = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredLogs.slice(start, start + PAGE_SIZE);
  }, [filteredLogs, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, moduleFilter, actionFilter, userFilter, startDate, endDate]);

  const clearFilters = () => {
    setSearch('');
    setModuleFilter('');
    setActionFilter('');
    setUserFilter('');
    setStartDate('');
    setEndDate('');
  };

  const columns = [
    { header: 'Module', accessor: 'module' },
    { header: 'Action', accessor: 'action' },
    { header: 'Reference ID', accessor: (item) => (item.referenceId != null ? `#${item.referenceId}` : '-') },
    { header: 'Changed By', accessor: (item) => item.changedBy?.name || '-' },
    { header: 'Date', accessor: (item) => formatDateTime(item.createdAt) },
    {
      header: 'Details',
      accessor: (item) => (
        <button
          type="button"
          onClick={() => setSelectedLog(item)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <FiEye className="h-3.5 w-3.5" /> View Diff
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-gray-200 bg-white px-6 py-6 shadow-sm">
        <div>
          <h2 className="text-2xl font-semibold text-slate-900">Audit Logs</h2>
          <p className="text-sm text-slate-500">Searchable system activity trail with before/after data comparison.</p>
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
            placeholder="Search logs, reference #, user, or data..."
            className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
        </div>
        <select
          value={userFilter}
          onChange={(e) => setUserFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="">All Users</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="">All Modules</option>
          {uniqueModules.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="">All Actions</option>
          {uniqueActions.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            title="Start Date"
            className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-indigo-500"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            title="End Date"
            className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-indigo-500"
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
          <DataTable columns={columns} data={paginatedLogs} emptyMessage="No audit log entries found." />
          <Pagination
            currentPage={currentPage}
            totalItems={filteredLogs.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </>
      )}

      <AuditDiffModal
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        log={selectedLog}
      />
    </div>
  );
};

export default AuditLogs;
