# Sufra Home Bakery – CM62179 Cloud Computing coursework

A data-driven home-bakery website hosted on **Azure App Service** and backed by **Azure SQL Database**.

## Structure

```
sufra-bakery/
├── server.js          Node.js (Express) server: serves /public and the two API routes
├── package.json       Dependencies (express, mssql) and start script
├── database.sql       Creates the Products, Orders and OrderItems tables and inserts seed data
├── database-update.sql  One-time update of the live database (basket + payment choice)
└── public/
    ├── index.html         Home page
    ├── menu.html          Content page: menu read from Azure SQL (search + filters)
    ├── order.html         Order & contact page: basket, checkout and payment choice, written to Azure SQL
    ├── references.html    Harvard references
    ├── css/style.css      Single external stylesheet
    ├── js/script.js       Mobile menu, live menu, order total, form validation and submission
    └── images/logo.svg    Original logo
```

## Data-driven features

| Route | Method | Table | Purpose |
|---|---|---|---|
| `/api/products` | GET | `dbo.Products` | Shows the menu and fills the order page's item list (read) |
| `/api/orders` | POST | `dbo.Orders`, `dbo.OrderItems` | Saves a customer order with all basket items and the payment choice, in one transaction (write) |

All queries use parameters (`request.input(...)`), never string concatenation.
The server re-validates every order and recalculates the total from the database price.

## Configuration (no credentials in source code)

The server reads the connection string from the App Service configuration:

- **Connection strings** → name `SufraDb`, type `SQLAzure` (exposed to Node as `SQLAZURECONNSTR_SufraDb`), or
- **Application setting** → `DB_CONNECTION_STRING`

## Run locally (optional)

```bash
npm install
# Windows PowerShell:  $env:DB_CONNECTION_STRING="Server=tcp:..."
npm start
# open http://localhost:3000
```
