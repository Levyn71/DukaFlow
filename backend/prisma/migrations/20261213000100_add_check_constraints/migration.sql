-- Integrity rules Prisma cannot express in schema.prisma.
--
-- These are the last line of defence: even a future bug, an ad-hoc SQL script or a
-- manual psql session cannot push stock below zero or record an impossible movement.

ALTER TABLE "products"
  ADD CONSTRAINT "products_quantity_non_negative" CHECK ("quantity" >= 0),
  ADD CONSTRAINT "products_reorder_level_non_negative" CHECK ("reorder_level" >= 0),
  ADD CONSTRAINT "products_purchase_price_non_negative" CHECK ("purchase_price" >= 0),
  ADD CONSTRAINT "products_selling_price_non_negative" CHECK ("selling_price" >= 0);

ALTER TABLE "stock_movements"
  ADD CONSTRAINT "stock_movements_quantity_non_zero" CHECK ("quantity" <> 0),
  -- STOCK_IN / STOCK_OUT quantities are magnitudes; ADJUSTMENT stores the signed delta.
  ADD CONSTRAINT "stock_movements_direction" CHECK (
    "movement_type" = 'ADJUSTMENT' OR "quantity" > 0
  ),
  ADD CONSTRAINT "stock_movements_previous_non_negative" CHECK ("previous_quantity" >= 0),
  ADD CONSTRAINT "stock_movements_new_non_negative" CHECK ("new_quantity" >= 0),
  ADD CONSTRAINT "stock_movements_quantity_changed" CHECK ("new_quantity" <> "previous_quantity");
