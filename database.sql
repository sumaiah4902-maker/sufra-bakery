/* =============================================================
   Sufra Home Bakery - Azure SQL Database script
   Module: CM62179 Cloud Computing
   Creates the tables used by the website and inserts seed data.
   Run in: Azure portal > SQL database > Query editor (preview),
           Azure Data Studio or SSMS
   ============================================================= */

/* ---- Drop tables if re-running the script (children first) ---- */
IF OBJECT_ID('dbo.OrderItems', 'U') IS NOT NULL DROP TABLE dbo.OrderItems;
IF OBJECT_ID('dbo.Orders', 'U') IS NOT NULL DROP TABLE dbo.Orders;
IF OBJECT_ID('dbo.Products', 'U') IS NOT NULL DROP TABLE dbo.Products;

/* ---- Table 1: Products (READ by menu.html and the order page) ---- */
CREATE TABLE dbo.Products (
    ProductId    INT IDENTITY(1,1) PRIMARY KEY,
    Name         NVARCHAR(100) NOT NULL,
    Category     NVARCHAR(50)  NOT NULL,
    Description  NVARCHAR(300) NOT NULL,
    PriceLYD     DECIMAL(8,2)  NOT NULL CONSTRAINT CK_Products_Price CHECK (PriceLYD > 0),
    Unit         NVARCHAR(30)  NOT NULL,
    IsAvailable  BIT           NOT NULL CONSTRAINT DF_Products_IsAvailable DEFAULT 1
);

/* ---- Table 2: Orders (WRITTEN by order.html at checkout: one row per order) ---- */
CREATE TABLE dbo.Orders (
    OrderId        INT IDENTITY(1,1) PRIMARY KEY,
    CustomerName   NVARCHAR(100) NOT NULL,
    Phone          NVARCHAR(20)  NOT NULL,
    Email          NVARCHAR(150) NULL,
    TotalLYD       DECIMAL(8,2)  NOT NULL,
    Fulfilment     NVARCHAR(10)  NOT NULL CONSTRAINT CK_Orders_Fulfilment CHECK (Fulfilment IN ('Pickup', 'Delivery')),
    Area           NVARCHAR(50)  NULL,
    RequestedDate  DATE          NOT NULL,
    PaymentTiming  NVARCHAR(10)  NOT NULL CONSTRAINT DF_Orders_PaymentTiming DEFAULT 'On receipt'
        CONSTRAINT CK_Orders_PaymentTiming CHECK (PaymentTiming IN ('On receipt', 'In advance')),
    PaymentMethod  NVARCHAR(20)  NOT NULL CONSTRAINT DF_Orders_PaymentMethod DEFAULT 'Cash'
        CONSTRAINT CK_Orders_PaymentMethod CHECK (PaymentMethod IN ('Cash', 'Bank card', 'Edfali', 'MobiCash', 'Sadad')),
    Notes          NVARCHAR(500) NULL,
    Status         NVARCHAR(20)  NOT NULL CONSTRAINT DF_Orders_Status DEFAULT 'New',
    CreatedAt      DATETIME2     NOT NULL CONSTRAINT DF_Orders_CreatedAt DEFAULT SYSUTCDATETIME()
);

/* ---- Table 3: OrderItems (WRITTEN at checkout: one row per item in the basket) ---- */
CREATE TABLE dbo.OrderItems (
    OrderItemId    INT IDENTITY(1,1) PRIMARY KEY,
    OrderId        INT           NOT NULL CONSTRAINT FK_OrderItems_Orders REFERENCES dbo.Orders(OrderId) ON DELETE CASCADE,
    ProductId      INT           NOT NULL CONSTRAINT FK_OrderItems_Products REFERENCES dbo.Products(ProductId),
    Quantity       INT           NOT NULL CONSTRAINT CK_OrderItems_Quantity CHECK (Quantity BETWEEN 1 AND 20),
    LineTotalLYD   DECIMAL(8,2)  NOT NULL,
    CONSTRAINT UQ_OrderItems_Product UNIQUE (OrderId, ProductId)
);

/* ---- Seed data: Products ---- */
INSERT INTO dbo.Products (Name, Category, Description, PriceLYD, Unit, IsAvailable) VALUES
('Date Maamoul',          'Traditional sweets', 'Semolina cookies filled with soft date paste and a hint of orange blossom.',        45.00, 'per kg',          1),
('Ghraiba',               'Traditional sweets', 'Melt-in-the-mouth butter cookies, each topped with a single almond.',               40.00, 'per kg',          1),
('Maqrouth',              'Traditional sweets', 'Diamond-shaped semolina pastries filled with dates, fried and dipped in honey syrup.', 50.00, 'per kg',        1),
('Ka''ak with Sesame',    'Traditional sweets', 'Crunchy ring biscuits with sesame and aniseed, perfect with tea.',                  35.00, 'per kg',          1),
('Basbousa',              'Cakes',              'Soft semolina cake soaked in light syrup, topped with coconut.',                    60.00, 'per tray',        1),
('Chocolate Fudge Cake',  'Cakes',              'Three layers of moist chocolate sponge with rich ganache. Serves 10 to 12.',        120.00, 'whole cake',     1),
('Date and Walnut Cake',  'Cakes',              'Loaf cake made with local dates, walnuts and cinnamon.',                            45.00, 'per loaf',        1),
('Pistachio Cheesecake',  'Cakes',              'Baked cheesecake on a biscuit base with pistachio cream. Serves 8.',                140.00, 'whole cake',     0),
('Cinnamon Rolls',        'Pastries & bread',   'Soft rolls swirled with cinnamon sugar and finished with cream-cheese glaze.',      30.00, 'box of 6',        1),
('Cheese Fatayer',        'Pastries & bread',   'Baked pastry triangles filled with white cheese and black seed.',                   25.00, 'box of 12',       1),
('Zaatar Mana''eesh',     'Pastries & bread',   'Flatbreads topped with thyme, sesame and olive oil.',                               20.00, 'box of 6',        1),
('Milk Bread Buns',       'Pastries & bread',   'Fluffy milk buns for breakfast or school lunches.',                                 15.00, 'bag of 10',       1);

/* ---- Seed data: sample orders for testing ---- */
INSERT INTO dbo.Orders (CustomerName, Phone, Email, TotalLYD, Fulfilment, Area, RequestedDate, PaymentTiming, PaymentMethod, Notes, Status) VALUES
('Huda Salem',   '0912345678', 'huda.salem@example.com', 150.00, 'Delivery', 'Al-Fuwayhat', DATEADD(day, 3, CAST(SYSUTCDATETIME() AS DATE)), 'In advance', 'Edfali', 'Please write "Happy Birthday Lina" on the cake.', 'Confirmed'),
('Ali Mansour',  '0925554411', NULL,                      90.00, 'Pickup',   NULL,          DATEADD(day, 5, CAST(SYSUTCDATETIME() AS DATE)), 'On receipt', 'Cash',   NULL,                                              'New'),
('Mona Fathi',   '0941237788', 'mona.f@example.com',     115.00, 'Delivery', 'Al-Hadaiq',   DATEADD(day, 1, CAST(SYSUTCDATETIME() AS DATE)), 'On receipt', 'MobiCash', 'Less glaze if possible.',                       'New');

INSERT INTO dbo.OrderItems (OrderId, ProductId, Quantity, LineTotalLYD) VALUES
(1, 6, 1, 120.00), (1, 9, 1, 30.00),   -- Huda: chocolate cake + cinnamon rolls
(2, 1, 2,  90.00),                     -- Ali: 2 kg date maamoul
(3, 9, 3,  90.00), (3, 10, 1, 25.00);  -- Mona: cinnamon rolls + cheese fatayer

/* ---- Quick checks ---- */
SELECT * FROM dbo.Products;
SELECT o.OrderId, o.CustomerName, p.Name AS Item, i.Quantity, i.LineTotalLYD, o.TotalLYD,
       o.Fulfilment, o.PaymentTiming, o.PaymentMethod, o.RequestedDate, o.Status
FROM dbo.Orders o
JOIN dbo.OrderItems i ON i.OrderId = o.OrderId
JOIN dbo.Products p ON p.ProductId = i.ProductId
ORDER BY o.CreatedAt DESC, o.OrderId, p.Name;
