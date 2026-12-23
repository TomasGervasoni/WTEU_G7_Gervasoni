-- Límite de intentos de ingreso (CU-002) y recuperación de contraseña por mail (CU-036).
ALTER TABLE usuarios
    ADD COLUMN IF NOT EXISTS intentos_fallidos INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS intentos_desde    TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS mail_enviado_en   TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS clave_cambiada_en TIMESTAMPTZ;
