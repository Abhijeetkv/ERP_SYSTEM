const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/authMiddleware');
const reportController = require('../controllers/reportController');

router.use(authenticate);
router.use(authorize('ADMIN', 'BUSINESS_OWNER'));

router.get('/sales', reportController.sales);
router.get('/purchases', reportController.purchases);
router.get('/inventory-valuation', reportController.inventoryValuation);
router.get('/gst-summary', reportController.gstSummary);
router.get('/manufacturing', reportController.manufacturing);
router.get('/low-stock', reportController.lowStock);
router.get('/payments', reportController.payments);

module.exports = router;

