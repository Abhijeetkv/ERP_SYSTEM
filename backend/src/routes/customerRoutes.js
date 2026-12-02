const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/authMiddleware');
const customerController = require('../controllers/customerController');

router.use(authenticate);

router.get('/', authorize('ADMIN', 'SALES_USER', 'BUSINESS_OWNER'), customerController.getAll);
router.get('/:id', authorize('ADMIN', 'SALES_USER', 'BUSINESS_OWNER'), customerController.getById);
router.post('/', authorize('ADMIN', 'SALES_USER'), customerController.create);
router.put('/:id', authorize('ADMIN', 'SALES_USER'), customerController.update);
router.delete('/:id', authorize('ADMIN', 'SALES_USER'), customerController.delete);

module.exports = router;

