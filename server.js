/*
 * Sufra Home Bakery - lightweight server-side component
 * -----------------------------------------------------
 * - Serves the static website from /public
 * - GET  /api/products -> reads the menu from the Products table (Azure SQL)
 * - POST /api/orders   -> writes a customer order into the Orders table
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

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function dateOnly(d) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function validateOrder(body) {
  const data = {
    customerName: clean(body.customerName, 100),
    phone: clean(body.phone, 20),
    email: clean(body.email, 150),
    productId: Number.parseInt(body.productId, 10),
    quantity: Number.parseInt(body.quantity, 10),
    fulfilment: clean(body.fulfilment, 10),
    area: clean(body.area, 50),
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
  if (!Number.isInteger(data.productId) || data.productId < 1) errors.push('Please choose an item from the menu.');
  if (!Number.isInteger(data.quantity) || data.quantity < 1 || data.quantity > 20) {
    errors.push('Quantity must be between 1 and 20.');
  }
  if (!FULFILMENT.includes(data.fulfilment)) errors.push('Please choose pickup or delivery.');
  if (data.fulfilment === 'Delivery' && !AREAS.includes(data.area)) errors.push('Please choose your delivery area.');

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

/* ---------- API: write an order ---------- */
app.post('/api/orders', async (req, res) => {
  const { data, errors } = validateOrder(req.body || {});
  if (errors.length) {
    return res.status(400).json({ errors });
  }

  try {
    const pool = await getPool();

    // Make sure the product exists and is available (parameterised)
    const product = await pool
      .request()
      .input('ProductId', sql.Int, data.productId)
      .query('SELECT Name, PriceLYD, IsAvailable FROM dbo.Products WHERE ProductId = @ProductId');

    const item = product.recordset[0];
    if (!item) return res.status(400).json({ errors: ['The chosen item does not exist.'] });
    if (!item.IsAvailable) return res.status(400).json({ errors: [item.Name + ' is not available at the moment.'] });

    const total = Number(item.PriceLYD) * data.quantity;

    const result = await pool
      .request()
      .input('CustomerName', sql.NVarChar(100), data.customerName)
      .input('Phone', sql.NVarChar(20), data.phone)
      .input('Email', sql.NVarChar(150), data.email || null)
      .input('ProductId', sql.Int, data.productId)
      .input('Quantity', sql.Int, data.quantity)
      .input('TotalLYD', sql.Decimal(8, 2), total)
      .input('Fulfilment', sql.NVarChar(10), data.fulfilment)
      .input('Area', sql.NVarChar(50), data.fulfilment === 'Delivery' ? data.area : null)
      .input('RequestedDate', sql.Date, new Date(data.requestedDate + 'T00:00:00Z'))
      .input('Notes', sql.NVarChar(500), data.notes || null)
      .query(
        'INSERT INTO dbo.Orders (CustomerName, Phone, Email, ProductId, Quantity, TotalLYD, Fulfilment, Area, RequestedDate, Notes) ' +
        'OUTPUT INSERTED.OrderId ' +
        'VALUES (@CustomerName, @Phone, @Email, @ProductId, @Quantity, @TotalLYD, @Fulfilment, @Area, @RequestedDate, @Notes)'
      );

    res.status(201).json({ orderId: result.recordset[0].OrderId, item: item.Name, totalLYD: total });
  } catch (err) {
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
