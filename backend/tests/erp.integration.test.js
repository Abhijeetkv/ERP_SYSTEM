require('dotenv').config();
process.env.VERCEL = '1';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Readable, PassThrough } = require('node:stream');

const app = require('../src/server');
const prisma = require('../src/lib/prisma');
const { createRateLimiter } = require('../src/middleware/rateLimit');

const RUN_TAG = `TEST_${Date.now()}`;

/**
 * Dispatch an HTTP request directly through the Express app without opening a socket.
 */
const invokeApp = ({ method = 'GET', url, token, body, headers = {}, ip = '127.0.0.1' }) => {
  return new Promise((resolve, reject) => {
    const rawBody = body !== undefined ? JSON.stringify(body) : null;
    const req = new Readable({
      read() {
        if (rawBody !== null) this.push(rawBody);
        this.push(null);
      },
    });

    const fakeSocket = new PassThrough();
    fakeSocket.remoteAddress = ip;
    fakeSocket.setTimeout = () => {};

    req.method = method;
    req.url = url;
    req.ip = ip;
    req.connection = fakeSocket;
    req.socket = fakeSocket;
    req.headers = {
      ...(rawBody !== null
        ? {
            'content-type': 'application/json',
            'content-length': String(Buffer.byteLength(rawBody)),
          }
        : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    };

    const resHeaders = {};
    const chunks = [];
    const res = Object.assign(new EventEmitter(), {
      statusCode: 200,
      setHeader(k, v) {
        resHeaders[k.toLowerCase()] = v;
      },
      getHeader(k) {
        return resHeaders[k.toLowerCase()];
      },
      removeHeader(k) {
        delete resHeaders[k.toLowerCase()];
      },
      writeHead(code, hdrs = {}) {
        res.statusCode = code;
        for (const [k, v] of Object.entries(hdrs)) {
          resHeaders[k.toLowerCase()] = v;
        }
      },
      write(chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        return true;
      },
      end(chunk) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = text;
        }
        resolve({ status: res.statusCode, headers: resHeaders, body: json });
      },
    });

    app.handle(req, res, reject);
  });
};

describe('ERP Integration Tests', () => {
  let adminToken;
  let salesToken;
  let purchaseToken;
  let mfgToken;
  let invToken;

  const createdIds = {
    vendorIds: [],
    productIds: [],
    bomIds: [],
    moIds: [],
    poIds: [],
    soIds: [],
    customerIds: [],
    userIds: [],
    auditIds: [],
  };

  before(async () => {
    const adminRes = await invokeApp({
      method: 'POST',
      url: '/api/auth/login',
      body: { email: 'admin@shiverp.com', password: 'admin123' },
    });
    assert.equal(adminRes.status, 200);
    adminToken = adminRes.body.data.token;

    const salesRes = await invokeApp({
      method: 'POST',
      url: '/api/auth/login',
      body: { email: 'sales@shiverp.com', password: 'sales123' },
    });
    salesToken = salesRes.body.data.token;

    const poRes = await invokeApp({
      method: 'POST',
      url: '/api/auth/login',
      body: { email: 'purchase@shiverp.com', password: 'purchase123' },
    });
    purchaseToken = poRes.body.data.token;

    const mfgRes = await invokeApp({
      method: 'POST',
      url: '/api/auth/login',
      body: { email: 'mfg@shiverp.com', password: 'mfg123' },
    });
    mfgToken = mfgRes.body.data.token;

    // Create a temporary INVENTORY_MANAGER user for stock adjustment tests
    const invUserRes = await invokeApp({
      method: 'POST',
      url: '/api/users',
      token: adminToken,
      body: {
        name: `${RUN_TAG} Inventory Mgr`,
        email: `${RUN_TAG.toLowerCase()}_inv@test.local`,
        password: 'password123',
        role: 'INVENTORY_MANAGER',
      },
    });
    assert.equal(invUserRes.status, 201);
    createdIds.userIds.push(invUserRes.body.data.id);

    const invLoginRes = await invokeApp({
      method: 'POST',
      url: '/api/auth/login',
      body: { email: `${RUN_TAG.toLowerCase()}_inv@test.local`, password: 'password123' },
    });
    invToken = invLoginRes.body.data.token;
  });

  after(async () => {
    // Clean up in reverse FK dependency order
    if (createdIds.soIds.length) {
      await prisma.payment.deleteMany({ where: { salesOrderId: { in: createdIds.soIds } } });
      await prisma.salesOrder.deleteMany({ where: { id: { in: createdIds.soIds } } });
    }
    if (createdIds.poIds.length) {
      await prisma.purchaseOrder.deleteMany({ where: { id: { in: createdIds.poIds } } });
    }
    if (createdIds.moIds.length) {
      await prisma.manufacturingOrder.deleteMany({ where: { id: { in: createdIds.moIds } } });
    }
    if (createdIds.bomIds.length) {
      await prisma.bom.deleteMany({ where: { id: { in: createdIds.bomIds } } });
    }
    if (createdIds.productIds.length) {
      await prisma.stockLedger.deleteMany({ where: { productId: { in: createdIds.productIds } } });
      await prisma.product.deleteMany({ where: { id: { in: createdIds.productIds } } });
    }
    if (createdIds.vendorIds.length) {
      await prisma.vendor.deleteMany({ where: { id: { in: createdIds.vendorIds } } });
    }
    if (createdIds.customerIds.length) {
      await prisma.customer.deleteMany({ where: { id: { in: createdIds.customerIds } } });
    }
    if (createdIds.userIds.length) {
      await prisma.auditLog.deleteMany({ where: { changedById: { in: createdIds.userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdIds.userIds } } });
    }
    await prisma.$disconnect();
  });

  it('1. Authentication, RBAC authorization, deactivated account & rate limiter', async () => {
    // Case-insensitive login
    const ok = await invokeApp({
      method: 'POST',
      url: '/api/auth/login',
      body: { email: '  ADMIN@shiverp.com ', password: 'admin123' },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers['x-content-type-options'], 'nosniff');
    assert.equal(ok.headers['x-frame-options'], 'DENY');

    // Invalid password -> 401
    const badPw = await invokeApp({
      method: 'POST',
      url: '/api/auth/login',
      body: { email: 'admin@shiverp.com', password: 'wrong-password' },
    });
    assert.equal(badPw.status, 401);

    // Missing token -> 401
    const noAuth = await invokeApp({ method: 'GET', url: '/api/users' });
    assert.equal(noAuth.status, 401);

    // Non-admin accessing admin route -> 403
    const forbidden = await invokeApp({
      method: 'GET',
      url: '/api/audit-logs',
      token: salesToken,
    });
    assert.equal(forbidden.status, 403);

    // Deactivated user blocked -> 403
    const tempUser = await invokeApp({
      method: 'POST',
      url: '/api/users',
      token: adminToken,
      body: {
        name: `${RUN_TAG} Temp`,
        email: `${RUN_TAG.toLowerCase()}_deact@test.local`,
        password: 'password123',
        role: 'SALES_USER',
        isActive: false,
      },
    });
    assert.equal(tempUser.status, 201);
    createdIds.userIds.push(tempUser.body.data.id);

    const deactLogin = await invokeApp({
      method: 'POST',
      url: '/api/auth/login',
      body: { email: `${RUN_TAG.toLowerCase()}_deact@test.local`, password: 'password123' },
    });
    assert.equal(deactLogin.status, 403);

    // Rate limiter blocks after max hits
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2 });
    const req = { ip: '10.0.0.1', headers: {}, body: { email: 'a@b.com' } };
    const mkRes = () => ({
      statusCode: 200,
      hdrs: {},
      setHeader(k, v) { this.hdrs[k] = v; },
      status(c) { this.statusCode = c; return this; },
      json(b) { this.body = b; return this; },
    });
    let called = 0;
    limiter(req, mkRes(), () => { called++; });
    limiter(req, mkRes(), () => { called++; });
    const thirdRes = mkRes();
    limiter(req, thirdRes, () => { called++; });
    assert.equal(called, 2);
    assert.equal(thirdRes.statusCode, 429);
  });

  it('2 & 3. Sales order lifecycle, stock reservation, MTS insufficient error & cancel release', async () => {
    // Create MTS product with 10 on hand
    const prodRes = await invokeApp({
      method: 'POST',
      url: '/api/products',
      token: adminToken,
      body: {
        name: `${RUN_TAG} Chair`,
        sku: `${RUN_TAG}-CHR`,
        category: 'Furniture',
        salesPrice: 1000,
        costPrice: 500,
        onHandQty: 10,
        procurementStrategy: 'MTS',
        procurementType: 'PURCHASE',
        reorderPoint: 2,
      },
    });
    assert.equal(prodRes.status, 201);
    const prod = prodRes.body.data;
    createdIds.productIds.push(prod.id);

    // Draft SO requesting 15 (> 10 onHand for MTS)
    const soFailDraft = await invokeApp({
      method: 'POST',
      url: '/api/sales-orders',
      token: salesToken,
      body: {
        customerName: `${RUN_TAG} Customer`,
        lines: [{ productId: prod.id, qty: 15, unitPrice: 1000, gstPercent: 18, discount: 0 }],
      },
    });
    assert.equal(soFailDraft.status, 201);
    createdIds.soIds.push(soFailDraft.body.data.id);

    // Confirm fails due to insufficient MTS stock
    const failConfirm = await invokeApp({
      method: 'POST',
      url: `/api/sales-orders/${soFailDraft.body.data.id}/confirm`,
      token: salesToken,
    });
    assert.equal(failConfirm.status, 400);

    // Cancel DRAFT SO -> reservedQty must stay 0 (never negative)
    const cancelDraft = await invokeApp({
      method: 'POST',
      url: `/api/sales-orders/${soFailDraft.body.data.id}/cancel`,
      token: salesToken,
    });
    assert.equal(cancelDraft.status, 200);
    const afterDraftCancel = await prisma.product.findUnique({ where: { id: prod.id } });
    assert.equal(afterDraftCancel.reservedQty, 0);

    // Create SO for 4 units -> confirm -> reserves 4
    const soOk = await invokeApp({
      method: 'POST',
      url: '/api/sales-orders',
      token: salesToken,
      body: {
        customerName: `${RUN_TAG} Customer 2`,
        lines: [{ productId: prod.id, qty: 4, unitPrice: 1000, gstPercent: 18, discount: 100 }],
      },
    });
    assert.equal(soOk.status, 201);
    createdIds.soIds.push(soOk.body.data.id);
    assert.equal(soOk.body.data.totals.grandTotal, 4602); // (4000 - 100) * 1.18 = 4602

    const confirmOk = await invokeApp({
      method: 'POST',
      url: `/api/sales-orders/${soOk.body.data.id}/confirm`,
      token: salesToken,
    });
    assert.equal(confirmOk.status, 200);
    const reservedProd = await prisma.product.findUnique({ where: { id: prod.id } });
    assert.equal(reservedProd.reservedQty, 4);

    // Cancel CONFIRMED SO -> releases 4
    const cancelConfirmed = await invokeApp({
      method: 'POST',
      url: `/api/sales-orders/${soOk.body.data.id}/cancel`,
      token: salesToken,
    });
    assert.equal(cancelConfirmed.status, 200);
    const releasedProd = await prisma.product.findUnique({ where: { id: prod.id } });
    assert.equal(releasedProd.reservedQty, 0);
  });

  it('4, 5 & 6. MTO auto-procurement, PO confirmation, partial & full goods receipt, and SO delivery', async () => {
    const vRes = await invokeApp({
      method: 'POST',
      url: '/api/vendors',
      token: adminToken,
      body: { name: `${RUN_TAG} Vendor`, phone: '9999999999', gstNumber: '24AAAAA0000A1Z5' },
    });
    assert.equal(vRes.status, 201);
    const vendor = vRes.body.data;
    createdIds.vendorIds.push(vendor.id);

    // MTO PURCHASE product with 2 on hand
    const mtoProdRes = await invokeApp({
      method: 'POST',
      url: '/api/products',
      token: adminToken,
      body: {
        name: `${RUN_TAG} MTO Sofa`,
        sku: `${RUN_TAG}-SOFA`,
        category: 'Furniture',
        salesPrice: 5000,
        costPrice: 3000,
        onHandQty: 2,
        procurementStrategy: 'MTO',
        procurementType: 'PURCHASE',
        vendorId: vendor.id,
      },
    });
    assert.equal(mtoProdRes.status, 201);
    const mtoProd = mtoProdRes.body.data;
    createdIds.productIds.push(mtoProd.id);

    // Sales order for 5 units -> confirm reserves 2 and auto-creates CONFIRMED PO for 3
    const soRes = await invokeApp({
      method: 'POST',
      url: '/api/sales-orders',
      token: salesToken,
      body: {
        customerName: `${RUN_TAG} MTO Buyer`,
        lines: [{ productId: mtoProd.id, qty: 5, unitPrice: 5000, gstPercent: 18, discount: 0 }],
      },
    });
    assert.equal(soRes.status, 201);
    const so = soRes.body.data;
    createdIds.soIds.push(so.id);

    const confirmSo = await invokeApp({
      method: 'POST',
      url: `/api/sales-orders/${so.id}/confirm`,
      token: salesToken,
    });
    assert.equal(confirmSo.status, 200);
    const notifs = confirmSo.body.data.procurementNotifications;
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].type, 'PURCHASE');
    const autoPoId = notifs[0].orderId;
    createdIds.poIds.push(autoPoId);

    // Fetch auto-created PO
    const autoPoRes = await invokeApp({
      method: 'GET',
      url: `/api/purchase-orders/${autoPoId}`,
      token: purchaseToken,
    });
    assert.equal(autoPoRes.status, 200);
    assert.equal(autoPoRes.body.data.status, 'CONFIRMED');
    const poLine = autoPoRes.body.data.lines[0];
    assert.equal(poLine.qty, 3);

    // Over-receive fails -> 400
    const overReceive = await invokeApp({
      method: 'POST',
      url: `/api/purchase-orders/${autoPoId}/receive`,
      token: purchaseToken,
      body: { lines: [{ lineId: poLine.id, receiveQty: 10 }] },
    });
    assert.equal(overReceive.status, 400);

    // Partial receive 2 of 3 -> PARTIALLY_RECEIVED
    const partialReceive = await invokeApp({
      method: 'POST',
      url: `/api/purchase-orders/${autoPoId}/receive`,
      token: purchaseToken,
      body: { lines: [{ lineId: poLine.id, receiveQty: 2 }] },
    });
    assert.equal(partialReceive.status, 200);
    assert.equal(partialReceive.body.data.status, 'PARTIALLY_RECEIVED');

    // Remaining receive 1 of 3 -> FULLY_RECEIVED (total onHand = 2 + 3 = 5)
    const fullReceive = await invokeApp({
      method: 'POST',
      url: `/api/purchase-orders/${autoPoId}/receive`,
      token: purchaseToken,
      body: { lines: [{ lineId: poLine.id, receiveQty: 1 }] },
    });
    assert.equal(fullReceive.status, 200);
    assert.equal(fullReceive.body.data.status, 'FULLY_RECEIVED');

    // Deliver all 5 units of SO -> reservedQty must remain >= 0 (never negative!)
    const soLine = so.lines[0];
    const deliverRes = await invokeApp({
      method: 'POST',
      url: `/api/sales-orders/${so.id}/deliver`,
      token: salesToken,
      body: { lines: [{ lineId: soLine.id, deliverQty: 5 }] },
    });
    assert.equal(deliverRes.status, 200);
    assert.equal(deliverRes.body.data.status, 'FULLY_DELIVERED');

    const finalProd = await prisma.product.findUnique({ where: { id: mtoProd.id } });
    assert.equal(finalProd.onHandQty, 0);
    assert.equal(finalProd.reservedQty, 0);

    // Also test manual PO draft creation & confirmation
    const draftPo = await invokeApp({
      method: 'POST',
      url: '/api/purchase-orders',
      token: purchaseToken,
      body: {
        vendorId: vendor.id,
        lines: [{ productId: mtoProd.id, qty: 2, unitCost: 3000 }],
      },
    });
    assert.equal(draftPo.status, 201);
    createdIds.poIds.push(draftPo.body.data.id);

    const confirmPo = await invokeApp({
      method: 'POST',
      url: `/api/purchase-orders/${draftPo.body.data.id}/confirm`,
      token: purchaseToken,
    });
    assert.equal(confirmPo.status, 200);
    assert.equal(confirmPo.body.data.status, 'CONFIRMED');
  });

  it('7 & 8. Manufacturing component consumption, work orders & finished goods production', async () => {
    const rawRes = await invokeApp({
      method: 'POST',
      url: '/api/products',
      token: adminToken,
      body: {
        name: `${RUN_TAG} Plank`,
        sku: `${RUN_TAG}-PLK`,
        category: 'Components',
        salesPrice: 200,
        costPrice: 100,
        onHandQty: 20,
        procurementStrategy: 'MTS',
        procurementType: 'PURCHASE',
      },
    });
    const raw = rawRes.body.data;
    createdIds.productIds.push(raw.id);

    const fgRes = await invokeApp({
      method: 'POST',
      url: '/api/products',
      token: adminToken,
      body: {
        name: `${RUN_TAG} Desk`,
        sku: `${RUN_TAG}-DSK`,
        category: 'Furniture',
        salesPrice: 3000,
        costPrice: 1500,
        onHandQty: 0,
        procurementStrategy: 'MTO',
        procurementType: 'MANUFACTURING',
      },
    });
    const fg = fgRes.body.data;
    createdIds.productIds.push(fg.id);

    const bomRes = await invokeApp({
      method: 'POST',
      url: '/api/boms',
      token: mfgToken,
      body: {
        productId: fg.id,
        notes: `${RUN_TAG} Desk BoM`,
        components: [{ componentProductId: raw.id, qty: 4 }],
        operations: [{ sequence: 1, name: 'Assemble', workCenter: 'Bay 1', durationMins: 30 }],
      },
    });
    assert.equal(bomRes.status, 201);
    const bom = bomRes.body.data;
    createdIds.bomIds.push(bom.id);

    // Create MO for 3 desks (consumes 12 planks)
    const moRes = await invokeApp({
      method: 'POST',
      url: '/api/manufacturing-orders',
      token: mfgToken,
      body: { productId: fg.id, bomId: bom.id, qty: 3 },
    });
    assert.equal(moRes.status, 201);
    const mo = moRes.body.data;
    createdIds.moIds.push(mo.id);
    assert.equal(mo.workOrders.length, 1);

    // Cannot start before confirming -> 400
    const badStart = await invokeApp({
      method: 'POST',
      url: `/api/manufacturing-orders/${mo.id}/start`,
      token: mfgToken,
    });
    assert.equal(badStart.status, 400);

    // Confirm -> reserves 12 planks
    const confirmRes = await invokeApp({
      method: 'POST',
      url: `/api/manufacturing-orders/${mo.id}/confirm`,
      token: mfgToken,
    });
    assert.equal(confirmRes.status, 200);
    const reservedRaw = await prisma.product.findUnique({ where: { id: raw.id } });
    assert.equal(reservedRaw.reservedQty, 12);

    // Start -> IN_PROGRESS
    const startRes = await invokeApp({
      method: 'POST',
      url: `/api/manufacturing-orders/${mo.id}/start`,
      token: mfgToken,
    });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.body.data.status, 'IN_PROGRESS');

    // Update Work Order -> DONE
    const woRes = await invokeApp({
      method: 'PUT',
      url: `/api/manufacturing-orders/work-orders/${mo.workOrders[0].id}`,
      token: mfgToken,
      body: { status: 'DONE' },
    });
    assert.equal(woRes.status, 200);
    assert.equal(woRes.body.data.status, 'DONE');

    // Complete -> consumes 12 planks (onHand 20 -> 8, reserved 12 -> 0) and produces 3 desks
    const completeRes = await invokeApp({
      method: 'POST',
      url: `/api/manufacturing-orders/${mo.id}/complete`,
      token: mfgToken,
    });
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.body.data.status, 'DONE');

    const finalRaw = await prisma.product.findUnique({ where: { id: raw.id } });
    const finalFg = await prisma.product.findUnique({ where: { id: fg.id } });
    assert.equal(finalRaw.onHandQty, 8);
    assert.equal(finalRaw.reservedQty, 0);
    assert.equal(finalFg.onHandQty, 3);
  });

  it('9. Stock adjustments (positive, negative & preventing negative inventory)', async () => {
    const prodRes = await invokeApp({
      method: 'POST',
      url: '/api/products',
      token: adminToken,
      body: {
        name: `${RUN_TAG} Screws`,
        sku: `${RUN_TAG}-SCR`,
        category: 'Components',
        salesPrice: 50,
        costPrice: 20,
        onHandQty: 5,
      },
    });
    const prod = prodRes.body.data;
    createdIds.productIds.push(prod.id);

    // +10 adjustment -> 15
    const incRes = await invokeApp({
      method: 'POST',
      url: '/api/stock-ledger/adjust',
      token: invToken,
      body: { productId: prod.id, qtyChange: 10, reason: 'Found stock' },
    });
    assert.equal(incRes.status, 201);

    // -20 adjustment -> rejected (would go negative)
    const negRes = await invokeApp({
      method: 'POST',
      url: '/api/stock-ledger/adjust',
      token: invToken,
      body: { productId: prod.id, qtyChange: -20, reason: 'Invalid write-off' },
    });
    assert.equal(negRes.status, 400);

    // 0 adjustment -> rejected
    const zeroRes = await invokeApp({
      method: 'POST',
      url: '/api/stock-ledger/adjust',
      token: invToken,
      body: { productId: prod.id, qtyChange: 0, reason: 'Zero' },
    });
    assert.equal(zeroRes.status, 400);

    const finalProd = await prisma.product.findUnique({ where: { id: prod.id } });
    assert.equal(finalProd.onHandQty, 15);
  });

  it('10. Customer creation & partial payments with overpayment protection', async () => {
    const custRes = await invokeApp({
      method: 'POST',
      url: '/api/customers',
      token: salesToken,
      body: { name: `${RUN_TAG} Acme Corp`, phone: '9876543210', gstNumber: '24BBBBB1111B1Z2' },
    });
    assert.equal(custRes.status, 201);
    const cust = custRes.body.data;
    createdIds.customerIds.push(cust.id);

    const prodRes = await invokeApp({
      method: 'POST',
      url: '/api/products',
      token: adminToken,
      body: {
        name: `${RUN_TAG} Stool`,
        sku: `${RUN_TAG}-STL`,
        category: 'Furniture',
        salesPrice: 1000,
        costPrice: 400,
        onHandQty: 10,
      },
    });
    const prod = prodRes.body.data;
    createdIds.productIds.push(prod.id);

    // Create SO: 1 * 1000 + 18% GST = 1180 total, 200 initial paid -> 980 balance
    const soRes = await invokeApp({
      method: 'POST',
      url: '/api/sales-orders',
      token: salesToken,
      body: {
        customerId: cust.id,
        paidAmount: 200,
        paymentMethod: 'Cash',
        lines: [{ productId: prod.id, qty: 1, unitPrice: 1000, gstPercent: 18, discount: 0 }],
      },
    });
    assert.equal(soRes.status, 201);
    const so = soRes.body.data;
    createdIds.soIds.push(so.id);
    assert.equal(so.totals.grandTotal, 1180);
    assert.equal(so.totals.balance, 980);

    // Partial payment 500 -> balance 480
    const pay1 = await invokeApp({
      method: 'POST',
      url: `/api/sales-orders/${so.id}/payments`,
      token: salesToken,
      body: { amount: 500, paymentMethod: 'UPI', reference: 'UPI-123' },
    });
    assert.equal(pay1.status, 201);
    assert.equal(pay1.body.data.order.totals.paidAmount, 700);
    assert.equal(pay1.body.data.order.totals.balance, 480);

    // Overpayment 600 (> 480 balance) -> rejected 400
    const overPay = await invokeApp({
      method: 'POST',
      url: `/api/sales-orders/${so.id}/payments`,
      token: salesToken,
      body: { amount: 600, paymentMethod: 'UPI' },
    });
    assert.equal(overPay.status, 400);

    // Final payment 480 -> balance 0
    const pay2 = await invokeApp({
      method: 'POST',
      url: `/api/sales-orders/${so.id}/payments`,
      token: salesToken,
      body: { amount: 480, paymentMethod: 'Bank Transfer', reference: 'NEFT-999' },
    });
    assert.equal(pay2.status, 201);
    assert.equal(pay2.body.data.order.totals.balance, 0);
  });
});
