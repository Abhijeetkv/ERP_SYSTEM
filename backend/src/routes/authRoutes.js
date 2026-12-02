const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/authMiddleware');
const { createRateLimiter } = require('../middleware/rateLimit');
const authController = require('../controllers/authController');

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Too many login attempts. Please try again in 15 minutes.',
});

// POST /api/auth/login
router.post('/login', loginRateLimiter, authController.login);

// GET /api/auth/me
router.get('/me', authenticate, authController.getMe);

module.exports = router;
