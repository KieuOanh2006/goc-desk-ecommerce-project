ALTER TABLE user_addresses
  MODIFY COLUMN district VARCHAR(100) NULL;

ALTER TABLE orders
  MODIFY COLUMN shipping_district VARCHAR(100) NULL;
