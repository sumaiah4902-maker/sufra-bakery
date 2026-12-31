/*
 * Sufra Home Bakery - lightweight server-side component
 * -----------------------------------------------------
 * - Serves the static website from /public
 * - GET  /api/products -> reads the menu from the Products table (Azure SQL)
 * - POST /api/orders   -> writes a customer order (basket of items) into the
 *                         Orders and OrderItems tables in one transaction
 *
 * Security notes
 * - The connection string is NEVER stored in this file. It is read from the
 *   App Service configuration:
 *     * Connection strings (type SQLAzure, name "SufraDb") -> env SQLAZURECONNSTR_SufraDb
 *     * or an Application setting named DB_CONNECTION_STRING
 * - Every query uses parameters (request.input) - no string concatenation.
 */

const path = require('path');
const express = require('express');
const sql = require('mssql');

const app = express();
const PORT = process.env.PORT || 3000;

const connectionString =
  process.env.SQLAZURECONNSTR_SufraDb ||
  process.env.DB_CONNECTION_STRING ||
  '';

/* ---------- Database connection (single shared pool) ---------- */
let poolPromise = null;

function getPool() {
  if (!connectionString) {
    return Promise.reject(new Error('Database connection string is not configured.'));
  }
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(connectionString)
      .connect()
      .catch((err) => {
        poolPromise = null; // allow a retry on the next request
        throw err;
      });
  }
  return poolPromise;
}

/* ---------- Middleware ---------- */
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

/* ---------- Validation (mirrors the client-side rules) ---------- */
const AREAS = ['Benghazi Centre', 'Al-Fuwayhat', 'Al-Hadaiq', 'Al-Kish', 'Al-Sabri', 'Garyounis', 'Al-Hawari', 'Other'];
const FULFILMENT = ['Pickup', 'Delivery'];
const PAYMENT_TIMING = ['On receipt', 'In advance'];
const PAYMENT_METHODS = {
  'On receipt': ['Cash', 'Bank card', 'Edfali', 'MobiCash', 'Sadad'],
  'In advance': ['Edfali', 'MobiCash', 'Sadad'] // cash and card can only be paid on pickup or delivery
};

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function dateOnly(d) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function validateOrder(body) {
  const rawItems = Array.isArray(body.items) ? body.items.slice(0, 11) : [];
  const items = rawItems.map((line) => ({
    productId: Number.parseInt(line && line.productId, 10),
    quantity: Number.parseInt(line && line.quantity, 10)
  }));
  const data = {
    customerName: clean(body.customerName, 100),
    phone: clean(body.phone, 20),
    email: clean(body.email, 150),
    items,
    fulfilment: clean(body.fulfilment, 10),
    area: clean(body.area, 50),
    paymentTiming: clean(body.paymentTiming, 10),
    paymentMethod: clean(body.paymentMethod, 20),
    requestedDate: clean(body.requestedDate, 10),
    notes: clean(body.notes, 500)
  };
  const errors = [];

  if (data.customerName.length < 3) errors.push('Name must be at least 3 characters.');
  if (!/^(\+?218|0)?9[1-5]\d{7}$/.test(data.phone.replace(/[\s-]/g, ''))) {
    errors.push('Phone must be a valid Libyan mobile number, e.g. 091 234 5678.');
  }
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email)) {
    errors.push('Email address is not valid.');
  }
  if (!items.length) errors.push('Your basket is empty.');
  if (items.length > 10) errors.push('Your basket can hold up to 10 different items.');
  const seen = new Set();
  for (const line of items) {
    if (!Number.isInteger(line.productId) || line.productId < 1 || seen.has(line.productId)) {
      errors.push('The basket contains an item that is not valid.');
      break;
    }
    seen.add(line.productId);
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 20) {
      errors.push('Each quantity must be between 1 and 20.');
      break;
    }
  }
  if (!FULFILMENT.includes(data.fulfilment)) errors.push('Please choose pickup or delivery.');
  if (data.fulfilment === 'Delivery' && !AREAS.includes(data.area)) errors.push('Please choose your delivery area.');
  if (!PAYMENT_TIMING.includes(data.paymentTiming)) {
    errors.push('Please choose when you would like to pay.');
  } else if (!PAYMENT_METHODS[data.paymentTiming].includes(data.paymentMethod)) {
    errors.push('Please choose a payment method that works with the payment time you chose.');
  }

  // Home bakery: orders need at least 1 day's notice and at most 30 days ahead
  const requested = /^\d{4}-\d{2}-\d{2}$/.test(data.requestedDate) ? new Date(data.requestedDate + 'T00:00:00Z') : null;
  const today = dateOnly(new Date());
  const days = requested ? Math.round((requested - today) / 86400000) : NaN;
  if (!requested || Number.isNaN(days) || days < 1 || days > 31) { // 31 allows for the UTC+2 time-zone difference
    errors.push('Please choose a date between tomorrow and 30 days from today.');
  }

  return { data, errors };
}

/* ---------- API: read the menu ---------- */
app.get('/api/products', async (req, res) => {
  try {
    const pool = await getPool();
    const category = clean(req.query.category || '', 50);

    const request = pool.request();
    let query =
      'SELECT ProductId, Name, Category, Description, PriceLYD, Unit, IsAvailable ' +
      'FROM dbo.Products';
    if (category) {
      query += ' WHERE Category = @category';
      request.input('category', sql.NVarChar(50), category);
    }
    query += ' ORDER BY Category, Name';

    const result = await request.query(query);
    res.json(result.recordset);
  } catch (err) {
    console.error('GET /api/products failed:', err.message);
    res.status(503).json({ error: 'The menu is temporarily unavailable.' });
  }
});

/* ---------- API: write an order (basket) ---------- */
app.post('/api/orders', async (req, res) => {
  const { data, errors } = validateOrder(req.body || {});
  if (errors.length) {
    return res.status(400).json({ errors });
  }

  let transaction = null;
  try {
    const pool = await getPool();

    // Look up every basket item and its current price (parameterised, never trusted from the browser)
    const lines = [];
    for (const line of data.items) {
      const product = await pool
        .request()
        .input('ProductId', sql.Int, line.productId)
        .query('SELECT Name, PriceLYD, IsAvailable FROM dbo.Products WHERE ProductId = @ProductId');
      const item = product.recordset[0];
      if (!item) return res.status(400).json({ errors: ['One of the chosen items does not exist.'] });
      if (!item.IsAvailable) return res.status(400).json({ errors: [item.Name + ' is not available at the moment.'] });
      lines.push({ ...line, name: item.Name, lineTotal: Number(item.PriceLYD) * line.quantity });
    }
    const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);

    // Save the order and its items together: either everything is saved or nothing is
    transaction = new sql.Transaction(pool);
    await transaction.begin();

    const result = await new sql.Request(transaction)
      .input('CustomerName', sql.NVarChar(100), data.customerName)
      .input('Phone', sql.NVarChar(20), data.phone)
      .input('Email', sql.NVarChar(150), data.email || null)
      .input('TotalLYD', sql.Decimal(8, 2), total)
      .input('Fulfilment', sql.NVarChar(10), data.fulfilment)
      .input('Area', sql.NVarChar(50), data.fulfilment === 'Delivery' ? data.area : null)
      .input('RequestedDate', sql.Date, new Date(data.requestedDate + 'T00:00:00Z'))
      .input('PaymentTiming', sql.NVarChar(10), data.paymentTiming)
      .input('PaymentMethod', sql.NVarChar(20), data.paymentMethod)
      .input('Notes', sql.NVarChar(500), data.notes || null)
      .query(
        'INSERT INTO dbo.Orders (CustomerName, Phone, Email, TotalLYD, Fulfilment, Area, RequestedDate, PaymentTiming, PaymentMethod, Notes) ' +
        'OUTPUT INSERTED.OrderId ' +
        'VALUES (@CustomerName, @Phone, @Email, @TotalLYD, @Fulfilment, @Area, @RequestedDate, @PaymentTiming, @PaymentMethod, @Notes)'
      );
    const orderId = result.recordset[0].OrderId;

    for (const l of lines) {
      await new sql.Request(transaction)
        .input('OrderId', sql.Int, orderId)
        .input('ProductId', sql.Int, l.productId)
        .input('Quantity', sql.Int, l.quantity)
        .input('LineTotalLYD', sql.Decimal(8, 2), l.lineTotal)
        .query('INSERT INTO dbo.OrderItems (OrderId, ProductId, Quantity, LineTotalLYD) VALUES (@OrderId, @ProductId, @Quantity, @LineTotalLYD)');
    }
    await transaction.commit();

    res.status(201).json({
      orderId,
      itemCount: lines.reduce((n, l) => n + l.quantity, 0),
      totalLYD: total,
      paymentMethod: data.paymentMethod
    });
  } catch (err) {
    if (transaction) { try { await transaction.rollback(); } catch (e) { /* already rolled back */ } }
    console.error('POST /api/orders failed:', err.message);
    res.status(503).json({ errors: ['Your order could not be saved right now. Please try again later.'] });
  }
});

/* ---------- Anything else -> home page ---------- */
app.use((req, res) => {
  res.status(404).sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Sufra Home Bakery running on port ${PORT}`);
  if (!connectionString) console.warn('Warning: no database connection string configured.');
});
