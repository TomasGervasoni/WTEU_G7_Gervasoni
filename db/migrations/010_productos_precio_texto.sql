-- Precio escrito con palabras o rango (CU-015, CU-016). Esos productos quedan con
-- precio 0 y se venden por WhatsApp.
ALTER TABLE productos ADD COLUMN IF NOT EXISTS precio_texto VARCHAR(60);

UPDATE productos SET precio_texto = '$29.000 a $60.000'
WHERE precio = 0 AND precio_texto IS NULL;
