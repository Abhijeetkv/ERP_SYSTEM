require('dotenv').config();

const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const salesRoutes = require('./routes/salesRoutes');
const purchaseRoutes = require('./routes/purchaseRoutes');
const bomRoutes = require('./routes/bomRoutes');
const manufacturingRoutes = require('./routes/manufacturingRoutes');
const inventoryRoutes = require('./routes/inventoryRoutes');
const auditRoutes = require('./routes/auditRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const vendorRoutes = require('./routes/vendorRoutes');

const app = express();

// ─── MIDDLEWARE ───
const parseAllowedOrigins = () => {
  const raw = process.env.CORS_ORIGIN || process.env.FRONTEND_URL || '';
  const origins = raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (origins.length === 0 && process.env.NODE_ENV !== 'production') {
    return ['http://localhost:5173'];
  }

  return origins;
};

const allowedOrigins = new Set(parseAllowedOrigins());

const corsOptions = {
  origin: (origin, callback) => {
    const normalizedOrigin = origin ? origin.replace(/\/+$/, '') : '';
    if (!origin || allowedOrigins.has(normalizedOrigin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json());

// ─── ROUTES ───
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/sales-orders', salesRoutes);
app.use('/api/purchase-orders', purchaseRoutes);
app.use('/api/boms', bomRoutes);
app.use('/api/manufacturing-orders', manufacturingRoutes);
app.use('/api/stock-ledger', inventoryRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/vendors', vendorRoutes);

// ─── HEALTH CHECK ───
app.get('/api/health', (req, res) => {
  res.json({ success: true, data: { status: 'OK', timestamp: new Date().toISOString() } });
});

// ─── GLOBAL ERROR HANDLER ───
app.use((err, req, res, next) => {
  console.error('Unhandled Error:', err);
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal Server Error',
  });
});

// ─── START SERVER ───
if (!process.env.VERCEL) {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`Shiv Furniture ERP Backend running on port ${PORT}`);
  });
}

module.exports = app;
