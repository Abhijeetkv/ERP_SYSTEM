import api from './axios';

const buildParams = (filters = {}) => {
  const params = new URLSearchParams();
  if (filters.startDate) params.append('startDate', filters.startDate);
  if (filters.endDate) params.append('endDate', filters.endDate);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
};

export const getSalesReport = (filters) => api.get(`/reports/sales${buildParams(filters)}`);
export const getPurchaseReport = (filters) => api.get(`/reports/purchases${buildParams(filters)}`);
export const getInventoryValuationReport = () => api.get('/reports/inventory-valuation');
export const getGstSummaryReport = (filters) => api.get(`/reports/gst-summary${buildParams(filters)}`);
export const getManufacturingReport = (filters) => api.get(`/reports/manufacturing${buildParams(filters)}`);
export const getLowStockReport = () => api.get('/reports/low-stock');
export const getPaymentsReport = (filters) => api.get(`/reports/payments${buildParams(filters)}`);

