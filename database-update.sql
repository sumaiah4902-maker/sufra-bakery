/* =============================================================
   Sufra Home Bakery - one-time update of the LIVE database
   (basket with several items + payment choice)
   Run ONCE in: Azure portal > sqldb > Query editor. Existing orders are kept.
   ============================================================= */

/* 1. New table: one row per item in an order */
CREATE TABLE dbo.OrderItems (
    OrderItemId    INT IDENTITY(1,1) PRIMARY KEY,
    OrderId        INT           NOT NULL CONSTRAINT FK_OrderItems_Orders REFERENCES dbo.Orders(OrderId) ON DELETE CASCADE,
    ProductId      INT           NOT NULL CONSTRAINT FK_OrderItems_Products REFERENCES dbo.Products(ProductId),
    Quantity       INT           NOT NULL CONSTRAINT CK_OrderItems_Quantity CHECK (Quantity BETWEEN 1 AND 20),
    LineTotalLYD   DECIMAL(8,2)  NOT NULL,
    CONSTRAINT UQ_OrderItems_Product UNIQUE (OrderId, ProductId)
);

/* 2. Copy the item of every existing order into the new table */
INSERT INTO dbo.OrderItems (OrderId, ProductId, Quantity, LineTotalLYD)
SELECT OrderId, ProductId, Quantity, TotalLYD FROM dbo.Orders;

/* 3. Items now live in OrderItems, so remove the old single-item columns from Orders */
ALTER TABLE dbo.Orders DROP CONSTRAINT FK_Orders_Products;
ALTER TABLE dbo.Orders DROP CONSTRAINT CK_Orders_Quantity;
ALTER TABLE dbo.Orders DROP COLUMN ProductId, Quantity;

/* 4. Payment choice (existing orders become "On receipt / Cash") */
ALTER TABLE dbo.Orders ADD
    PaymentTiming NVARCHAR(10) NOT NULL CONSTRAINT DF_Orders_PaymentTiming DEFAULT 'On receipt'
        CONSTRAINT CK_Orders_PaymentTiming CHECK (PaymentTiming IN ('On receipt', 'In advance')),
    PaymentMethod NVARCHAR(20) NOT NULL CONSTRAINT DF_Orders_PaymentMethod DEFAULT 'Cash'
        CONSTRAINT CK_Orders_PaymentMethod CHECK (PaymentMethod IN ('Cash', 'Bank card', 'Edfali', 'MobiCash', 'Sadad'));
