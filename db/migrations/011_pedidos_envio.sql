-- Envío del pedido (CU-032, CU-038): NULL = sin definir, 0 = bonificado,
-- mayor a 0 = lo paga el cliente (va sumado en pedidos.total).
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS envio NUMERIC(10,2) CHECK (envio >= 0);
