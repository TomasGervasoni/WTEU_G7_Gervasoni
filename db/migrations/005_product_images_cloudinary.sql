-- Guarda el identificador de Cloudinary para poder eliminar cada imagen remota.
ALTER TABLE producto_imagenes
    ADD COLUMN IF NOT EXISTS cloudinary_public_id TEXT;
