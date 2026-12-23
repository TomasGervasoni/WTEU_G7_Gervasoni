-- Lo que ya está listo de cada pedido: ropa_base, dtf, disenos (CU-014).
ALTER TABLE pedidos
    ADD COLUMN IF NOT EXISTS preparacion TEXT[] NOT NULL DEFAULT '{}';
