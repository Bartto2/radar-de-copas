-- Quien miente sin parar: un admin lo veta y lo suyo deja de contar, sin borrar nada.
ALTER TABLE usuarios ADD COLUMN vetado INTEGER NOT NULL DEFAULT 0 CHECK (vetado IN (0, 1));

-- Desde cuándo está en ese local, aunque luego se retoque, y si un admin lo ha dado por bueno tal como está.
ALTER TABLE aportes ADD COLUMN creado INTEGER NOT NULL DEFAULT 0;
ALTER TABLE aportes ADD COLUMN revisado INTEGER NOT NULL DEFAULT 0 CHECK (revisado IN (0, 1));

-- «Esto no es verdad». Cuenta contra lo de quien ya había contado algo antes de avisar.
CREATE TABLE avisos (
  usuario TEXT NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  local_id TEXT NOT NULL CHECK (length(local_id) = 12),
  creado INTEGER NOT NULL,
  PRIMARY KEY (usuario, local_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX avisos_local ON avisos (local_id);
