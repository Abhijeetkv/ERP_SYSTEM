const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/authMiddleware');
const userController = require('../controllers/userController');

router.use(authenticate);

// Assignee dropdown list for manufacturing / admin / owner
router.get('/assignees', authorize('ADMIN', 'MANUFACTURING_USER', 'BUSINESS_OWNER'), userController.getAssignees);

// Admin-only user management
router.get('/', authorize('ADMIN'), userController.getAll);
router.post('/', authorize('ADMIN'), userController.create);
router.put('/:id', authorize('ADMIN'), userController.update);
router.patch('/:id/status', authorize('ADMIN'), userController.updateStatus);
router.post('/:id/reset-password', authorize('ADMIN'), userController.resetPassword);

module.exports = router;

