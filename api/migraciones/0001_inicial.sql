-- Radar de Copas: cuentas, sesiones, pecados (favoritos), rutas y chivatazos. Solo entra aquí la API (api/adaptadores/d1.ts).
-- No se guarda ningún nombre, correo ni dirección IP: solo huellas que no se pueden deshacer. Las fechas, en milisegundos.

CREATE TABLE usuarios (
  id TEXT PRIMARY KEY,
  alias TEXT NOT NULL CHECK (length(alias) BETWEEN 1 AND 30),
  rol TEXT NOT NULL DEFAULT 'usuario' CHECK (rol IN ('usuario', 'admin')),
  creado INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- Con qué entra cada uno. El sujeto es el número que le da Google o Apple, o la huella de su correo
CREATE TABLE identidades (
  proveedor TEXT NOT NULL CHECK (proveedor IN ('google', 'apple', 'correo')),
  sujeto TEXT NOT NULL,
  usuario TEXT NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  PRIMARY KEY (proveedor, sujeto)
) STRICT, WITHOUT ROWID;
CREATE INDEX identidades_de ON identidades (usuario);

CREATE TABLE sesiones (
  huella TEXT PRIMARY KEY,
  usuario TEXT NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  vence INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX sesiones_de ON sesiones (usuario);

CREATE TABLE codigos (
  huella TEXT PRIMARY KEY,
  sujeto TEXT NOT NULL,
  codigo TEXT NOT NULL,
  vence INTEGER NOT NULL,
  intentos INTEGER NOT NULL DEFAULT 0
) STRICT, WITHOUT ROWID;

CREATE TABLE frenos (
  clave TEXT PRIMARY KEY,
  veces INTEGER NOT NULL,
  vence INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE favoritos (
  usuario TEXT NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  local_id TEXT NOT NULL CHECK (length(local_id) = 12),
  creado INTEGER NOT NULL,
  PRIMARY KEY (usuario, local_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE rutas (
  usuario TEXT NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (length(id) = 36),
  nombre TEXT NOT NULL CHECK (length(nombre) BETWEEN 1 AND 60),
  paradas TEXT NOT NULL CHECK (json_valid(paradas)),
  creado INTEGER NOT NULL,
  PRIMARY KEY (usuario, id)
) STRICT, WITHOUT ROWID;

CREATE TABLE aportes (
  usuario TEXT NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
  local_id TEXT NOT NULL CHECK (length(local_id) = 12),
  precios TEXT NOT NULL CHECK (json_valid(precios)),
  musica TEXT NOT NULL CHECK (json_valid(musica)),
  ofrece TEXT NOT NULL CHECK (json_valid(ofrece)),
  horario TEXT,
  cambiado INTEGER NOT NULL,
  PRIMARY KEY (usuario, local_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX aportes_local ON aportes (local_id, cambiado);
CREATE INDEX aportes_cambiado ON aportes (cambiado);
