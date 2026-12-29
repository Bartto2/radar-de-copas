// Con mala cobertura, la app abre con lo último que se bajó. La versión y la lista las pone vite.config.ts.
const CACHE = 'radar-__VERSION__'
const FICHEROS = __FICHEROS__

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHEROS))))

// La versión nueva entra cuando ya no queda abierta ninguna pantalla de la vieja, así que nunca se mezclan
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
))

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || /^\/(api|\.well-known)\//.test(u.pathname)) return
  if (e.request.mode === 'navigate') { if (u.pathname === new URL('./', location).pathname) e.respondWith(portada(e.request)) }
  else if (/\/(assets|datos)\//.test(u.pathname)) e.respondWith(fichero(e.request)) // con huella en el nombre: no cambian
})

/** Primero la red, que trae lo último; si no contesta en tres segundos, la copia. */
async function portada(peticion) {
  const copia = caches.match('./', { ignoreVary: true })
  const red = fetch(peticion)
  const tarde = new Promise((si) => setTimeout(si, 3000)).then(() => copia).then((c) => c ?? red)
  return Promise.race([red, tarde]).catch(async () => (await copia) ?? Response.error())
}

async function fichero(peticion) {
  const hay = await caches.match(peticion, { ignoreVary: true })
  if (hay) return hay
  const r = await fetch(peticion)
  if (r.ok) (await caches.open(CACHE)).put(peticion, r.clone())
  return r
}
