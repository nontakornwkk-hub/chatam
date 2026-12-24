-- เมนูตัวอย่างสำหรับใช้ในเครื่องเท่านั้น ห้ามใช้กับฐานข้อมูลจริง
INSERT INTO categories (id, name, sort) VALUES ('tea', 'ชา', 0), ('coffee', 'กาแฟ', 1), ('milk', 'นม', 2);
INSERT INTO products (id, category_id, name, price, sort) VALUES
  ('thai-tea', 'tea', 'ชาไทย', 4500, 0), ('green-tea', 'tea', 'ชาเขียวนม', 4500, 1), ('lemon-tea', 'tea', 'ชามะนาว', 4000, 2),
  ('americano', 'coffee', 'อเมริกาโน่', 5000, 0), ('latte', 'coffee', 'ลาเต้', 5500, 1), ('mocha', 'coffee', 'มอคค่า', 6000, 2),
  ('cocoa', 'milk', 'โกโก้', 5000, 0), ('pink-milk', 'milk', 'นมชมพู', 4000, 1);
INSERT INTO option_groups (id, name, required, max_select, default_option_ids, sort) VALUES
  ('sweet', 'ความหวาน', 1, 1, '["sweet-100"]', 0), ('ice', 'น้ำแข็ง', 1, 1, '["ice-normal"]', 1), ('topping', 'ท็อปปิ้ง', 0, 3, '[]', 2);
INSERT INTO options (id, group_id, name, price_delta, sort) VALUES
  ('sweet-0', 'sweet', 'หวาน 0%', 0, 0), ('sweet-25', 'sweet', 'หวาน 25%', 0, 1), ('sweet-50', 'sweet', 'หวาน 50%', 0, 2), ('sweet-100', 'sweet', 'หวาน 100%', 0, 3),
  ('ice-none', 'ice', 'ไม่ใส่น้ำแข็ง', 0, 0), ('ice-less', 'ice', 'น้ำแข็งน้อย', 0, 1), ('ice-normal', 'ice', 'น้ำแข็งปกติ', 0, 2),
  ('pearl', 'topping', 'ไข่มุก', 1000, 0), ('jelly', 'topping', 'เยลลี่', 1000, 1), ('pudding', 'topping', 'พุดดิ้ง', 1500, 2), ('cream', 'topping', 'ครีมชีส', 2000, 3);
INSERT INTO product_option_groups (product_id, group_id, position)
  SELECT p.id, g.id, g.sort FROM products p CROSS JOIN option_groups g;
UPDATE settings SET promptpay_id = '0000000000', catalog_version = catalog_version + 1 WHERE id = 1;
