import { useEffect, useState, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import { FiDownload, FiFileText, FiRefreshCw } from 'react-icons/fi';
import {
  getSalesReport,
  getPurchaseReport,
  getInventoryValuationReport,
  getGstSummaryReport,
  getManufacturingReport,
  getLowStockReport,
  getPaymentsReport,
} from '../api/reports';
import DataTable from '../components/DataTable';
import LoadingSpinner from '../components/LoadingSpinner';
import StatusBadge from '../components/StatusBadge';
import { formatCurrency, formatDate, formatNumber } from '../utils/format';
import { exportToCsv, exportToExcel, exportToPdf } from '../utils/exportReports';

const TABS = [
  { id: 'sales', label: 'Sales' },
  { id: 'purchases', label: 'Purchases' },
  { id: 'inventory', label: 'Inventory Valuation' },
  { id: 'gst', label: 'GST Summary' },
  { id: 'manufacturing', label: 'Manufacturing' },
  { id: 'lowStock', label: 'Low Stock' },
  { id: 'payments', label: 'Payments & Outstanding' },
];

const SummaryCard = ({ label, value, tone = 'indigo' }) => {
  const tones = {
    indigo: 'border-indigo-100 bg-indigo-50/50 text-indigo-700',
    emerald: 'border-emerald-100 bg-emerald-50/50 text-emerald-700',
    amber: 'border-amber-100 bg-amber-50/50 text-amber-700',
    rose: 'border-rose-100 bg-rose-50/50 text-rose-700',
  };
  return (
    <div className={`rounded-2xl border p-4 ${tones[tone] || tones.indigo}`}>
      <p className="text-xs font-medium opacity-80">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
    </div>
  );
};

const MiniBarChart = ({ title, items }) => {
  if (!items || items.length === 0) return null;
  const maxVal = Math.max(1, ...items.map((i) => Number(i.value || 0)));

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h4 className="mb-4 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h4>
      <div className="space-y-3">
        {items.slice(0, 8).map((item) => {
          const pct = Math.max(2, Math.round((Number(item.value || 0) / maxVal) * 100));
          return (
            <div key={item.label} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="truncate font-medium text-slate-700">{item.label}</span>
                <span className="font-semibold text-slate-900">{item.display ?? item.value}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-500" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const Reports = () => {
  const [activeTab, setActiveTab] = useState('sales');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(true);

  const supportsDateRange = ['sales', 'purchases', 'gst', 'manufacturing', 'payments'].includes(activeTab);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const filters = { startDate, endDate };
      const loaders = {
        sales: () => getSalesReport(filters),
        purchases: () => getPurchaseReport(filters),
        inventory: () => getInventoryValuationReport(),
        gst: () => getGstSummaryReport(filters),
        manufacturing: () => getManufacturingReport(filters),
        lowStock: () => getLowStockReport(),
        payments: () => getPaymentsReport(filters),
      };
      const res = await loaders[activeTab]();
      setReportData(res.data?.data || null);
    } catch (err) {
      console.error('Report load failed', err);
      toast.error(err?.response?.data?.error || 'Failed to load report.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, startDate, endDate]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const exportConfig = useMemo(() => {
    if (!reportData) return null;
    const rows = reportData.rows || [];
    const s = reportData.summary || {};

    switch (activeTab) {
      case 'sales':
        return {
          title: 'Sales Report',
          filename: 'sales-report',
          summary: [
            ['Total Orders', s.totalOrders],
            ['Total Revenue', formatCurrency(s.totalRevenue)],
            ['Total GST', formatCurrency(s.totalGST)],
            ['Collected', formatCurrency(s.totalCollected)],
            ['Outstanding', formatCurrency(s.totalOutstanding)],
          ],
          headers: ['Invoice #', 'Customer', 'Date', 'Status', 'Subtotal', 'Discount', 'GST', 'Total', 'Paid', 'Balance'],
          exportRows: rows.map((r) => [
            r.invoiceNo,
            r.customerName,
            formatDate(r.orderDate),
            r.status,
            r.subTotal.toFixed(2),
            r.discount.toFixed(2),
            r.gst.toFixed(2),
            r.grandTotal.toFixed(2),
            r.paidAmount.toFixed(2),
            r.balance.toFixed(2),
          ]),
        };
      case 'purchases':
        return {
          title: 'Purchase Report',
          filename: 'purchase-report',
          summary: [
            ['Total POs', s.totalOrders],
            ['Total Spend', formatCurrency(s.totalSpend)],
            ['Ordered Qty', s.totalOrderedQty],
            ['Received Qty', s.totalReceivedQty],
          ],
          headers: ['PO #', 'Vendor', 'Date', 'Status', 'Lines', 'Ordered', 'Received', 'Total Cost'],
          exportRows: rows.map((r) => [
            `#${r.id}`,
            r.vendorName,
            formatDate(r.orderDate),
            r.status,
            r.lineCount,
            r.orderedQty,
            r.receivedQty,
            r.totalCost.toFixed(2),
          ]),
        };
      case 'inventory':
        return {
          title: 'Inventory Valuation Report',
          filename: 'inventory-valuation-report',
          summary: [
            ['Total SKUs', s.totalSkus],
            ['Total Units', s.totalUnits],
            ['Total Cost Value', formatCurrency(s.totalCostValue)],
            ['Total Retail Value', formatCurrency(s.totalRetailValue)],
          ],
          headers: ['SKU', 'Product', 'Category', 'On Hand', 'Reserved', 'Free', 'Cost Price', 'Cost Value', 'Retail Value'],
          exportRows: rows.map((r) => [
            r.sku,
            r.name,
            r.category,
            r.onHandQty,
            r.reservedQty,
            r.freeToUseQty,
            r.costPrice.toFixed(2),
            r.costValue.toFixed(2),
            r.retailValue.toFixed(2),
          ]),
        };
      case 'gst':
        return {
          title: 'GST Summary Report',
          filename: 'gst-summary-report',
          summary: [
            ['Invoices', s.invoiceCount],
            ['Taxable Value', formatCurrency(s.totalTaxableValue)],
            ['Total GST', formatCurrency(s.totalGSTAmount)],
            ['Total Value', formatCurrency(s.totalInvoiceValue)],
          ],
          headers: ['GST Rate %', 'Order Lines', 'Taxable Value', 'GST Amount'],
          exportRows: rows.map((r) => [
            `${r.gstRate}%`,
            r.lineCount,
            r.taxableValue.toFixed(2),
            r.gstAmount.toFixed(2),
          ]),
        };
      case 'manufacturing':
        return {
          title: 'Manufacturing Report',
          filename: 'manufacturing-report',
          summary: [
            ['Total MOs', s.totalOrders],
            ['Completed MOs', s.completedOrders],
            ['Active MOs', s.activeOrders],
            ['Units Completed', s.totalUnitsCompleted],
          ],
          headers: ['MO #', 'Product', 'SKU', 'Qty', 'Status', 'Assigned To', 'WOs Done', 'Est Mins'],
          exportRows: rows.map((r) => [
            `#${r.id}`,
            r.productName,
            r.sku,
            r.qty,
            r.status,
            r.assignedTo,
            r.workOrdersDone,
            r.estimatedMins,
          ]),
        };
      case 'lowStock':
        return {
          title: 'Low Stock Report',
          filename: 'low-stock-report',
          summary: [
            ['Low Stock Items', s.lowStockCount],
            ['Out of Stock', s.outOfStockCount],
            ['Total Deficit', s.totalDeficitUnits],
          ],
          headers: ['SKU', 'Product', 'On Hand', 'Reorder Point', 'Deficit', 'Strategy', 'Vendor'],
          exportRows: rows.map((r) => [
            r.sku,
            r.name,
            r.onHandQty,
            r.reorderPoint,
            r.shortfall,
            r.strategy,
            r.vendorName,
          ]),
        };
      case 'payments':
        return {
          title: 'Payments & Outstanding Report',
          filename: 'payments-report',
          summary: [
            ['Payments Count', s.paymentsCount],
            ['Total Received', formatCurrency(s.totalReceived)],
            ['Outstanding Invoices', s.outstandingInvoices],
            ['Total Outstanding', formatCurrency(s.totalOutstanding)],
          ],
          headers: ['Invoice #', 'Customer', 'Date', 'Method', 'Reference', 'Amount', 'Recorded By'],
          exportRows: rows.map((r) => [
            r.invoiceNo,
            r.customerName,
            formatDate(r.paymentDate),
            r.paymentMethod,
            r.reference,
            r.amount.toFixed(2),
            r.recordedBy,
          ]),
        };
      default:
        return null;
    }
  }, [activeTab, reportData]);

  const renderBody = () => {
    if (loading) return <LoadingSpinner fullPage={false} />;
    if (!reportData) return null;

    const { summary = {}, rows = [], outstandingRows = [] } = reportData;

    if (activeTab === 'sales') {
      const statusTotals = Object.entries(
        rows.reduce((acc, r) => {
          acc[r.status] = (acc[r.status] || 0) + r.grandTotal;
          return acc;
        }, {})
      ).map(([status, val]) => ({ label: status.replace(/_/g, ' '), value: val, display: formatCurrency(val) }));

      return (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard label="Total Orders" value={formatNumber(summary.totalOrders)} />
            <SummaryCard label="Total Sales Revenue" value={formatCurrency(summary.totalRevenue)} tone="emerald" />
            <SummaryCard label="Total GST Collected" value={formatCurrency(summary.totalGST)} tone="amber" />
            <SummaryCard label="Outstanding Balance" value={formatCurrency(summary.totalOutstanding)} tone="rose" />
          </div>
          <MiniBarChart title="Sales Value by Status" items={statusTotals} />
          <DataTable
            columns={[
              { header: 'Invoice #', accessor: 'invoiceNo' },
              { header: 'Customer', accessor: 'customerName' },
              { header: 'Date', accessor: (r) => formatDate(r.orderDate) },
              { header: 'Status', accessor: (r) => <StatusBadge status={r.status} /> },
              { header: 'GST', accessor: (r) => formatCurrency(r.gst) },
              { header: 'Total', accessor: (r) => formatCurrency(r.grandTotal) },
              { header: 'Paid', accessor: (r) => formatCurrency(r.paidAmount) },
              { header: 'Balance', accessor: (r) => formatCurrency(r.balance) },
            ]}
            data={rows}
            emptyMessage="No sales orders found for this period."
          />
        </div>
      );
    }

    if (activeTab === 'purchases') {
      const vendorTotals = Object.entries(
        rows.reduce((acc, r) => {
          acc[r.vendorName] = (acc[r.vendorName] || 0) + r.totalCost;
          return acc;
        }, {})
      ).map(([vendor, val]) => ({ label: vendor, value: val, display: formatCurrency(val) }));

      return (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard label="Total Purchase Orders" value={formatNumber(summary.totalOrders)} />
            <SummaryCard label="Total Spend" value={formatCurrency(summary.totalSpend)} tone="indigo" />
            <SummaryCard label="Ordered Units" value={formatNumber(summary.totalOrderedQty)} tone="amber" />
            <SummaryCard label="Received Units" value={formatNumber(summary.totalReceivedQty)} tone="emerald" />
          </div>
          <MiniBarChart title="Spend by Vendor" items={vendorTotals} />
          <DataTable
            columns={[
              { header: 'PO #', accessor: (r) => `#${r.id}` },
              { header: 'Vendor', accessor: 'vendorName' },
              { header: 'Date', accessor: (r) => formatDate(r.orderDate) },
              { header: 'Status', accessor: (r) => <StatusBadge status={r.status} /> },
              { header: 'Ordered', accessor: 'orderedQty' },
              { header: 'Received', accessor: 'receivedQty' },
              { header: 'Total Cost', accessor: (r) => formatCurrency(r.totalCost) },
            ]}
            data={rows}
            emptyMessage="No purchase orders found."
          />
        </div>
      );
    }

    if (activeTab === 'inventory') {
      const topProducts = [...rows]
        .sort((a, b) => b.costValue - a.costValue)
        .slice(0, 6)
        .map((r) => ({ label: r.name, value: r.costValue, display: formatCurrency(r.costValue) }));

      return (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard label="Total SKUs" value={formatNumber(summary.totalSkus)} />
            <SummaryCard label="Total Units On Hand" value={formatNumber(summary.totalUnits)} tone="amber" />
            <SummaryCard label="Inventory Cost Value" value={formatCurrency(summary.totalCostValue)} tone="indigo" />
            <SummaryCard label="Potential Retail Value" value={formatCurrency(summary.totalRetailValue)} tone="emerald" />
          </div>
          <MiniBarChart title="Top Products by Cost Value" items={topProducts} />
          <DataTable
            columns={[
              { header: 'SKU', accessor: 'sku' },
              { header: 'Product', accessor: 'name' },
              { header: 'Category', accessor: 'category' },
              { header: 'On Hand', accessor: 'onHandQty' },
              { header: 'Reserved', accessor: 'reservedQty' },
              { header: 'Free', accessor: 'freeToUseQty' },
              { header: 'Cost Price', accessor: (r) => formatCurrency(r.costPrice) },
              { header: 'Cost Value', accessor: (r) => formatCurrency(r.costValue) },
              { header: 'Retail Value', accessor: (r) => formatCurrency(r.retailValue) },
            ]}
            data={rows}
          />
        </div>
      );
    }

    if (activeTab === 'gst') {
      return (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard label="Active Invoices" value={formatNumber(summary.invoiceCount)} />
            <SummaryCard label="Total Taxable Value" value={formatCurrency(summary.totalTaxableValue)} tone="indigo" />
            <SummaryCard label="Total GST Amount" value={formatCurrency(summary.totalGSTAmount)} tone="amber" />
            <SummaryCard label="Total Invoice Value" value={formatCurrency(summary.totalInvoiceValue)} tone="emerald" />
          </div>
          <DataTable
            columns={[
              { header: 'GST Rate', accessor: (r) => `${r.gstRate}%` },
              { header: 'Line Items', accessor: 'lineCount' },
              { header: 'Taxable Value', accessor: (r) => formatCurrency(r.taxableValue) },
              { header: 'GST Amount', accessor: (r) => formatCurrency(r.gstAmount) },
            ]}
            data={rows}
            emptyMessage="No GST transactions found."
          />
        </div>
      );
    }

    if (activeTab === 'manufacturing') {
      return (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard label="Total MOs" value={formatNumber(summary.totalOrders)} />
            <SummaryCard label="Active MOs" value={formatNumber(summary.activeOrders)} tone="amber" />
            <SummaryCard label="Completed MOs" value={formatNumber(summary.completedOrders)} tone="emerald" />
            <SummaryCard label="Units Produced" value={formatNumber(summary.totalUnitsCompleted)} tone="indigo" />
          </div>
          <DataTable
            columns={[
              { header: 'MO #', accessor: (r) => `#${r.id}` },
              { header: 'Product', accessor: 'productName' },
              { header: 'Qty', accessor: 'qty' },
              { header: 'Status', accessor: (r) => <StatusBadge status={r.status} /> },
              { header: 'Assigned To', accessor: 'assignedTo' },
              { header: 'Work Orders', accessor: 'workOrdersDone' },
              { header: 'Est. Mins', accessor: 'estimatedMins' },
            ]}
            data={rows}
            emptyMessage="No manufacturing orders found."
          />
        </div>
      );
    }

    if (activeTab === 'lowStock') {
      return (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <SummaryCard label="Low Stock Products" value={formatNumber(summary.lowStockCount)} tone="amber" />
            <SummaryCard label="Out of Stock" value={formatNumber(summary.outOfStockCount)} tone="rose" />
            <SummaryCard label="Total Deficit Units" value={formatNumber(summary.totalDeficitUnits)} tone="indigo" />
          </div>
          <DataTable
            columns={[
              { header: 'SKU', accessor: 'sku' },
              { header: 'Product', accessor: 'name' },
              { header: 'On Hand', accessor: 'onHandQty' },
              { header: 'Reorder Point', accessor: 'reorderPoint' },
              { header: 'Shortfall', accessor: 'shortfall' },
              { header: 'Strategy', accessor: 'strategy' },
              { header: 'Vendor', accessor: 'vendorName' },
            ]}
            data={rows}
            emptyMessage="All products are above reorder points."
          />
        </div>
      );
    }

    // payments
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SummaryCard label="Payments Recorded" value={formatNumber(summary.paymentsCount)} />
          <SummaryCard label="Total Collected" value={formatCurrency(summary.totalReceived)} tone="emerald" />
          <SummaryCard label="Outstanding Invoices" value={formatNumber(summary.outstandingInvoices)} tone="amber" />
          <SummaryCard label="Total Receivable" value={formatCurrency(summary.totalOutstanding)} tone="rose" />
        </div>

        <div>
          <h3 className="mb-3 text-sm font-semibold text-slate-800">Payments Received</h3>
          <DataTable
            columns={[
              { header: 'Invoice #', accessor: 'invoiceNo' },
              { header: 'Customer', accessor: 'customerName' },
              { header: 'Date', accessor: (r) => formatDate(r.paymentDate) },
              { header: 'Method', accessor: 'paymentMethod' },
              { header: 'Reference', accessor: 'reference' },
              { header: 'Recorded By', accessor: 'recordedBy' },
              { header: 'Amount', accessor: (r) => formatCurrency(r.amount) },
            ]}
            data={rows}
            emptyMessage="No payments found in this date range."
          />
        </div>

        <div>
          <h3 className="mb-3 text-sm font-semibold text-slate-800">Outstanding Receivables</h3>
          <DataTable
            columns={[
              { header: 'Invoice #', accessor: 'invoiceNo' },
              { header: 'Customer', accessor: 'customerName' },
              { header: 'Order Date', accessor: (r) => formatDate(r.orderDate) },
              { header: 'Status', accessor: (r) => <StatusBadge status={r.status} /> },
              { header: 'Grand Total', accessor: (r) => formatCurrency(r.grandTotal) },
              { header: 'Paid', accessor: (r) => formatCurrency(r.paidAmount) },
              { header: 'Balance Due', accessor: (r) => formatCurrency(r.balance) },
            ]}
            data={outstandingRows}
            emptyMessage="No outstanding receivables."
          />
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-gray-200 bg-white px-6 py-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-slate-900">Reports & Exports</h2>
            <p className="text-sm text-slate-500">Authoritative operational and financial reports with CSV, Excel, and PDF export.</p>
          </div>
          {exportConfig && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportToCsv(exportConfig.headers, exportConfig.exportRows, exportConfig.filename)
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FiDownload className="h-3.5 w-3.5" /> CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToExcel(
                    exportConfig.headers,
                    exportConfig.exportRows,
                    exportConfig.filename,
                    exportConfig.title
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <FiFileText className="h-3.5 w-3.5" /> Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToPdf(
                    exportConfig.title,
                    exportConfig.headers,
                    exportConfig.exportRows,
                    exportConfig.filename,
                    exportConfig.summary
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <FiDownload className="h-3.5 w-3.5" /> PDF
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tabs + Date Filters */}
      <div className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === t.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {supportsDateRange && (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs">
            <span className="font-semibold text-slate-500">Date Range:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
            />
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-600 hover:bg-slate-50"
              >
                <FiRefreshCw className="h-3 w-3" /> Reset
              </button>
            )}
          </div>
        )}
      </div>

      {renderBody()}
    </div>
  );
};

export default Reports;

