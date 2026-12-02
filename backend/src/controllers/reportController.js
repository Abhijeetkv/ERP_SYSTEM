const reportService = require('../services/reportService');
const { getErrorStatus } = require('../lib/validation');

const getReport = (fetcher) => async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const data = await fetcher({ startDate, endDate });
    return res.json({ success: true, data });
  } catch (error) {
    console.error('Report error:', error);
    return res
      .status(getErrorStatus(error, 500))
      .json({ success: false, error: error.message || 'Failed to generate report.' });
  }
};

module.exports = {
  sales: getReport(reportService.getSalesReport),
  purchases: getReport(reportService.getPurchaseReport),
  inventoryValuation: getReport(reportService.getInventoryValuationReport),
  gstSummary: getReport(reportService.getGstSummaryReport),
  manufacturing: getReport(reportService.getManufacturingReport),
  lowStock: getReport(reportService.getLowStockReport),
  payments: getReport(reportService.getPaymentsReport),
};

