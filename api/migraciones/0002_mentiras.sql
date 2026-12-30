-- Quien miente sin parar: un admin lo veta y lo suyo deja de contar, sin borrar nada.
ALTER TABLE usuarios ADD COLUMN vetado INTEGER NOT NULL DEFAULT 0 CHECK (vetado IN (0, 1));

-- «Esto no es verdad». Cuenta contra lo que se dijo antes de avisar; visto, si un admin ya lo ha dado por bueno.
CREATE TABLE avisos (
  usuario TEXT NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  local_id TEXT NOT NULL CHECK (length(local_id) = 12),
  creado INTEGER NOT NULL,
  visto INTEGER NOT NULL DEFAULT 0 CHECK (visto IN (0, 1)),
  PRIMARY KEY (usuario, local_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX avisos_local ON avisos (local_id);
