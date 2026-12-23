-- Carrito de cada usuario, para verlo en cualquier dispositivo (CU-012).
ALTER TABLE usuarios
    ADD COLUMN IF NOT EXISTS carrito JSONB NOT NULL DEFAULT '[]';
