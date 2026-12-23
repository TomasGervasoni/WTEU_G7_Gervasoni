-- Dispositivos de administradores que reciben un aviso cuando entra un pago (CU-023).
CREATE TABLE IF NOT EXISTS avisos_suscripciones (
    endpoint    TEXT        PRIMARY KEY,
    usuario_id  INT         NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    creado_en   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
