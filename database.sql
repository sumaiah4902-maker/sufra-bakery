/* =============================================================
   Sufra Home Bakery - Azure SQL Database script
   Module: CM62179 Cloud Computing
   Creates the tables used by the website and inserts seed data.
   Run in: Azure portal > SQL database > Query editor (preview),
           Azure Data Studio or SSMS
   ============================================================= */

/* ---- Drop tables if re-running the script (Orders first: it references Products) ---- */
IF OBJECT_ID('dbo.Orders', 'U') IS NOT NULL DROP TABLE dbo.Orders;
IF OBJECT_ID('dbo.Products', 'U') IS NOT NULL DROP TABLE dbo.Products;

/* ---- Table 1: Products (READ by menu.html and the order form) ---- */
CREATE TABLE dbo.Products (
    ProductId    INT IDENTITY(1,1) PRIMARY KEY,
    Name         NVARCHAR(100) NOT NULL,
    Category     NVARCHAR(50)  NOT NULL,
    Description  NVARCHAR(300) NOT NULL,
    PriceLYD     DECIMAL(8,2)  NOT NULL CONSTRAINT CK_Products_Price CHECK (PriceLYD > 0),
    Unit         NVARCHAR(30)  NOT NULL,
    IsAvailable  BIT           NOT NULL CONSTRAINT DF_Products_IsAvailable DEFAULT 1
);

/* ---- Table 2: Orders (WRITTEN by order.html) ---- */
CREATE TABLE dbo.Orders (
    OrderId        INT IDENTITY(1,1) PRIMARY KEY,
    CustomerName   NVARCHAR(100) NOT NULL,
    Phone          NVARCHAR(20)  NOT NULL,
    Email          NVARCHAR(150) NULL,
    ProductId      INT           NOT NULL
        CONSTRAINT FK_Orders_Products REFERENCES dbo.Products(ProductId),
    Quantity       INT           NOT NULL CONSTRAINT CK_Orders_Quantity CHECK (Quantity BETWEEN 1 AND 20),
    TotalLYD       DECIMAL(8,2)  NOT NULL,
    Fulfilment     NVARCHAR(10)  NOT NULL CONSTRAINT CK_Orders_Fulfilment CHECK (Fulfilment IN ('Pickup', 'Delivery')),
    Area           NVARCHAR(50)  NULL,
    RequestedDate  DATE          NOT NULL,
    Notes          NVARCHAR(500) NULL,
    Status         NVARCHAR(20)  NOT NULL CONSTRAINT DF_Orders_Status DEFAULT 'New',
    CreatedAt      DATETIME2     NOT NULL CONSTRAINT DF_Orders_CreatedAt DEFAULT SYSUTCDATETIME()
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

/* ---- Seed data: Orders (sample submissions for testing) ---- */
INSERT INTO dbo.Orders (CustomerName, Phone, Email, ProductId, Quantity, TotalLYD, Fulfilment, Area, RequestedDate, Notes, Status) VALUES
('Huda Salem',   '0912345678', 'huda.salem@example.com', 6, 1, 120.00, 'Delivery', 'Al-Fuwayhat', DATEADD(day, 3, CAST(SYSUTCDATETIME() AS DATE)), 'Please write "Happy Birthday Lina" on the cake.', 'Confirmed'),
('Ali Mansour',  '0925554411', NULL,                     1, 2,  90.00, 'Pickup',   NULL,          DATEADD(day, 5, CAST(SYSUTCDATETIME() AS DATE)), NULL,                                              'New'),
('Mona Fathi',   '0941237788', 'mona.f@example.com',     9, 3,  90.00, 'Delivery', 'Al-Hadaiq',   DATEADD(day, 1, CAST(SYSUTCDATETIME() AS DATE)), 'Less glaze if possible.',                         'New');

/* ---- Quick checks ---- */
SELECT * FROM dbo.Products;
SELECT o.OrderId, o.CustomerName, p.Name AS Item, o.Quantity, o.TotalLYD, o.Fulfilment, o.RequestedDate, o.Status
FROM dbo.Orders o JOIN dbo.Products p ON p.ProductId = o.ProductId
ORDER BY o.CreatedAt DESC;
