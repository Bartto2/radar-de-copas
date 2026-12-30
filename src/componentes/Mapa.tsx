import 'maplibre-gl/dist/maplibre-gl.css'
import { AttributionControl, Map as MapaGL, setWorkerUrl } from 'maplibre-gl'
import type { CameraOptions, ExpressionSpecification, GeoJSONSource, LayerSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import type { Ref } from 'react'
import { C, COLOR_NIVEL } from '../lib/colores'
import type { Lugares } from '../lib/datos'
import { estilo } from '../lib/estilo'
import { clavePlaca, leePlaca, pintaParada, pintaPlaca } from '../lib/placa'
import { bebida, corto, nivel } from '../lib/precio'
import type { Local, Punto } from '../lib/tipos'
import { CENTRO, ZOOM } from '../lib/vista'
import type { Hueco, Vista } from '../lib/vista'

setWorkerUrl(new URL(workerUrl, document.baseURI).href)

export interface MandoMapa {
  /** Vuelve a contar qué trozo de mapa se ve. */
  mira(): void
  /** Se acerca a un local. Si es «de visita», no cambia la vista y `vuelve` lo deja como estaba. */
  ve(l: Local, deVisita: boolean): void
  vuelve(): void
  /** `aire` es el margen a los lados, para que quepan los nombres. */
  encuadra(puntos: Punto[], zoomMax?: number, aire?: number): void
}

interface Props {
  mando: Ref<MandoMapa>
  locales: Local[]
  abiertos: Set<string>
  /** Cuántos locales se anuncian en cada zona. */
  recuento: Map<number, number>
  lugares: Lugares
  barrios: GeoJSON.Feature[]
  elegido: Local | null
  zonas: number[]
  ruta: Local[] | null
  yo: Punto | null
  hueco: () => Hueco
  alLocal: (id: string) => void
  alZona: (i: number) => void
  alCiudad: (i: number) => void
  alMover: (v: Vista) => void
}

const PARADA = 'parada|'

const punto = (coordinates: Punto, properties: GeoJSON.GeoJsonProperties): GeoJSON.Feature => ({
  type: 'Feature', geometry: { type: 'Point', coordinates }, properties,
})
const coleccion = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features })
const garitos = (n: number) => ({ n, cuantos: n === 1 ? '1 garito' : `${n.toLocaleString('es-ES')} garitos` })
const elegida = (si: unknown, no: unknown) => ['case', ['boolean', ['feature-state', 'elegida'], false], si, no] as ExpressionSpecification
const porZoom = (...pasos: unknown[]) => ['interpolate', ['linear'], ['zoom'], ...pasos] as ExpressionSpecification

const rotulo = (id: string, minzoom: number, maxzoom: number, tamano: ExpressionSpecification, minimo: ExpressionSpecification | number = 1): LayerSpecification => ({
  id, type: 'symbol', source: id, minzoom, maxzoom, filter: ['>=', ['get', 'n'], minimo],
  layout: {
    'text-field': ['format', ['get', 'nombre'], {}, '\n', {}, ['get', 'cuantos'],
      { 'font-scale': 0.68, 'text-font': ['literal', ['Chakra']], 'text-color': '#ffb8d6' }],
    'text-font': ['Neon'], 'text-size': tamano, 'text-line-height': 1.15, 'text-max-width': 9, 'text-padding': 4,
    'symbol-sort-key': ['-', ['get', 'n']],
  },
  paint: { 'text-color': '#ffe3f0', 'text-halo-color': 'rgba(255, 46, 136, .85)', 'text-halo-width': 1.6, 'text-halo-blur': 1.6 },
})

const CAPAS: LayerSpecification[] = [
  { id: 'barrio', type: 'fill', source: 'barrios', minzoom: 9, paint: { 'fill-color': elegida(C.magenta, '#7a3bff'), 'fill-opacity': porZoom(13, elegida(0.13, 0.05), 16, elegida(0.04, 0.02)) } },
  { id: 'barrio-borde', type: 'line', source: 'barrios', minzoom: 9, paint: { 'line-color': elegida(C.magenta, '#6d47ad'), 'line-width': elegida(2.5, 1), 'line-opacity': elegida(1, 0.55) } },
  // Nombres de barrio pintados en el suelo cuando ya se ven los locales
  {
    id: 'suelo', type: 'symbol', source: 'zonas', minzoom: 13, maxzoom: 15.8,
    layout: {
      'text-field': ['get', 'nombre'], 'text-font': ['Neon'], 'text-size': porZoom(13, 17, 16, 32), 'text-max-width': 8,
      // Se aparta de las placas si puede, pero sale siempre
      'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.8, 'text-allow-overlap': true,
    },
    paint: { 'text-color': C.magenta, 'text-opacity': porZoom(13, 0.8, 15.5, 0.5) },
  },
  {
    id: 'ruta', type: 'line', source: 'ruta', layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': C.acido, 'line-width': 3, 'line-dasharray': [0.2, 2] },
  },
  {
    id: 'punto', type: 'circle', source: 'locales', minzoom: 9.5,
    paint: {
      'circle-radius': porZoom(9.5, 0.9, 13, 2.6, 15, 4), 'circle-color': ['get', 'color'],
      'circle-opacity': ['case', ['get', 'precio'], 1, 0.75], 'circle-blur': 0.15,
    },
  },
  {
    id: 'apagado', type: 'symbol', source: 'locales', minzoom: 14.6, filter: ['!', ['get', 'precio']],
    layout: {
      'icon-image': ['get', 'placa'], 'icon-padding': 1, 'symbol-sort-key': ['get', 'orden'],
      'text-field': ['step', ['zoom'], '', 16, ['get', 'nombre']], 'text-font': ['Chakra'], 'text-size': 11, 'text-anchor': 'top',
      'text-offset': [0, 1.7], 'text-optional': true, 'text-max-width': 8,
    },
    paint: { 'text-color': '#c9b8ea', 'text-halo-color': C.fondo, 'text-halo-width': 1.5 },
  },
  {
    id: 'placa', type: 'symbol', source: 'locales', minzoom: 11.8, filter: ['get', 'precio'],
    layout: {
      'icon-image': ['get', 'placa'], 'icon-padding': 0, 'symbol-sort-key': ['get', 'orden'], 'icon-size': porZoom(11.8, 0.8, 14, 1),
      'text-field': ['step', ['zoom'], '', 14.6, ['get', 'nombre']], 'text-font': ['Chakra'], 'text-size': 12, 'text-anchor': 'top',
      'text-offset': [0, 1.9], 'text-optional': true, 'text-max-width': 9,
    },
    paint: { 'text-color': C.texto, 'text-halo-color': C.fondo, 'text-halo-width': 1.6 },
  },
  rotulo('zonas', 9.5, 13, porZoom(9.5, 12, 13, 19)),
  rotulo('ciudades', 3, 9.5, porZoom(4, 12, 9.5, 20), ['step', ['zoom'], 60, 6, 30, 7, 12, 8, 1]),
  { id: 'yo-halo', type: 'circle', source: 'yo', paint: { 'circle-radius': 18, 'circle-color': C.cian, 'circle-opacity': 0.2 } },
  { id: 'yo', type: 'circle', source: 'yo', paint: { 'circle-radius': 6, 'circle-color': C.cian, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } },
  {
    id: 'parada', type: 'symbol', source: 'paradas',
    layout: {
      'icon-image': ['get', 'numero'], 'icon-allow-overlap': true, 'symbol-sort-key': ['-', ['get', 'n']], // la primera, encima
      'text-field': ['get', 'nombre'], 'text-font': ['Chakra'], 'text-size': 13, 'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
      'text-radial-offset': 1.4, 'text-max-width': 9, 'text-optional': true,
    },
    paint: { 'text-color': C.texto, 'text-halo-color': C.fondo, 'text-halo-width': 1.8 },
  },
  {
    id: 'ping', type: 'circle', source: 'elegido',
    paint: { 'circle-radius': 0, 'circle-opacity': 0, 'circle-stroke-color': C.magenta, 'circle-stroke-width': 2, 'circle-stroke-opacity': 0 },
  },
  {
    id: 'elegido', type: 'symbol', source: 'elegido',
    layout: {
      'icon-image': ['get', 'placa'], 'icon-size': 1.3, 'icon-allow-overlap': true,
      'text-field': ['get', 'nombre'], 'text-font': ['Neon'], 'text-size': 15, 'text-anchor': 'top', 'text-offset': [0, 2.1],
      'text-allow-overlap': true, 'text-max-width': 9,
    },
    paint: { 'text-color': '#ffe3f0', 'text-halo-color': 'rgba(255, 46, 136, .9)', 'text-halo-width': 1.6, 'text-halo-blur': 1.4 },
  },
]

function rasgo(l: Local, i: number, abierto: boolean): GeoJSON.Feature {
  const n = nivel(l)
  const entrada = l.precios.entrada ? corto(l.precios.entrada.rango) : ''
  const copa = bebida(l)
  const precio = Boolean(entrada || copa)
  return punto([l.lon, l.lat], {
    id: l.id, nombre: l.nombre, precio, color: n ? COLOR_NIVEL[n] : precio ? C.acido : C.lila,
    placa: clavePlaca({ tipo: l.tipo, nivel: n, entrada, copa: copa ? corto(copa.precio.rango) : '', abierto }),
    // Primero los abiertos y luego los que se saben mejor
    orden: i - (abierto ? 1e5 : 0),
  })
}

export default function Mapa(p: Props) {
  const caja = useRef<HTMLDivElement>(null)
  const mapa = useRef<MapaGL | null>(null)
  const [listo, setListo] = useState(false)
  const props = useRef(p)
  props.current = p
  const antes = useRef<CameraOptions | null>(null)

  const mira = () => {
    const m = mapa.current
    if (!m || antes.current) return
    const { arriba, abajo, izquierda } = props.current.hueco()
    const { clientWidth: w, clientHeight: h } = caja.current!
    const so = m.unproject([izquierda, Math.max(h - abajo, arriba + 40)])
    const ne = m.unproject([w, arriba])
    props.current.alMover([so.lng, so.lat, ne.lng, ne.lat, m.getZoom()])
  }

  // De los que van antes de pintar: si no, a `mando` le podía llegar una orden sin haber aún mapa, y se perdía
  useLayoutEffect(() => {
    const m = new MapaGL({
      container: caja.current!, style: estilo, center: CENTRO, zoom: ZOOM, minZoom: 4, maxZoom: 18.5,
      zoomLevelsToOverscale: 0, // sin esto, de cerca solo salen los nombres de calle que cabían a zoom 15
      maxBounds: [[-24, 24], [11, 47]], dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false, fadeDuration: 150,
    })
    mapa.current = m
    m.touchZoomRotate.disableRotation()
    m.addControl(new AttributionControl({ compact: true, customAttribution: '© OpenStreetMap, Overture Maps' }), 'top-right')
    // Los créditos se recogen solos en la «i» para no tapar el mapa
    const recoge = setTimeout(() => {
      const creditos = caja.current?.querySelector('.maplibregl-ctrl-attrib')
      creditos?.classList.remove('maplibregl-compact-show')
      creditos?.removeAttribute('open')
    }, 6000)

    const escala = Math.min(3, Math.max(2, Math.ceil(devicePixelRatio)))
    const letra = document.fonts.load('700 12px "Chakra Petch"', '0€')
    m.setMissingStyleImageResolver(async (id) => {
      await letra
      const placa = leePlaca(id)
      const imagen = placa ? pintaPlaca(placa, escala) : id.startsWith(PARADA) ? pintaParada(id.slice(PARADA.length), escala) : null
      if (imagen && !m.hasImage(id)) m.addImage(id, imagen, { pixelRatio: escala })
    })

    m.on('style.load', () => {
      for (const id of ['barrios', 'zonas', 'ciudades', 'locales', 'ruta', 'paradas', 'yo', 'elegido']) {
        m.addSource(id, { type: 'geojson', data: coleccion([]) })
      }
      for (const capa of CAPAS) m.addLayer(capa)
      setListo(true)
    })

    // Si lo mueve el dedo, ya no hay que volver a ningún sitio
    m.on('movestart', (e) => { if (e.originalEvent) antes.current = null })
    m.on('moveend', mira)
    m.on('resize', mira)

    const tocables = ['elegido', 'placa', 'apagado', 'parada']
    m.on('click', ({ point }) => {
      const cerca: [[number, number], [number, number]] = [[point.x - 9, point.y - 9], [point.x + 9, point.y + 9]]
      const toca = (...layers: string[]) => m.queryRenderedFeatures(cerca, { layers })
      const icono = m.queryRenderedFeatures(point, { layers: tocables })[0] ?? toca(...tocables)[0]
      if (icono) return props.current.alLocal(icono.properties.id)
      const zona = toca('zonas')[0]
      if (zona) return props.current.alZona(zona.properties.i)
      const ciudad = toca('ciudades')[0]
      if (ciudad) return props.current.alCiudad(ciudad.properties.i)
      if (m.getZoom() >= 13) {
        const lejos = (f: GeoJSON.Feature) => {
          const q = m.project((f.geometry as GeoJSON.Point).coordinates as Punto)
          return Math.hypot(q.x - point.x, q.y - point.y)
        }
        const suelto = toca('punto').sort((a, b) => lejos(a) - lejos(b))[0]
        if (suelto) return props.current.alLocal(suelto.properties.id)
      } else {
        const barrio = m.queryRenderedFeatures(point, { layers: ['barrio'] })[0]
        if (barrio) props.current.alZona(barrio.id as number)
      }
    })
    for (const capa of [...tocables, 'zonas', 'ciudades']) {
      m.on('mouseenter', capa, () => { m.getCanvas().style.cursor = 'pointer' })
      m.on('mouseleave', capa, () => { m.getCanvas().style.cursor = '' })
    }
    return () => {
      clearTimeout(recoge)
      mapa.current = null
      m.remove()
    }
  }, [])

  const pon = (id: string, rasgos: GeoJSON.Feature[]) => mapa.current?.getSource<GeoJSONSource>(id)?.setData(coleccion(rasgos))

  useEffect(() => {
    if (listo) pon('barrios', p.barrios)
  }, [listo, p.barrios])

  useEffect(() => {
    if (!listo) return
    const { zonas, ciudades } = p.lugares
    const deCiudad = new Map<number, number>()
    for (const [i, n] of p.recuento) deCiudad.set(zonas[i].ciudad, (deCiudad.get(zonas[i].ciudad) ?? 0) + n)
    pon('zonas', [...p.recuento].map(([i, n]) => punto(zonas[i].punto, { i, nombre: zonas[i].nombre, ...garitos(n) })))
    pon('ciudades', [...deCiudad].map(([i, n]) => punto(ciudades[i].punto, { i, nombre: ciudades[i].nombre, ...garitos(n) })))
  }, [listo, p.recuento, p.lugares])

  useEffect(() => {
    if (listo) pon('locales', p.locales.map((l, i) => rasgo(l, i, p.abiertos.has(l.id))))
  }, [listo, p.locales, p.abiertos])

  useEffect(() => {
    if (listo) pon('elegido', p.elegido ? [rasgo(p.elegido, 0, p.abiertos.has(p.elegido.id))] : [])
  }, [listo, p.elegido, p.abiertos])

  // Un barrido de radar al elegir un local
  const elegido = p.elegido?.id
  useEffect(() => {
    const m = mapa.current
    if (!listo || !elegido || !m || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const onda = (radio: number, opacidad: number, duration: number) => {
      m.setPaintProperty('ping', 'circle-radius-transition', { duration, delay: 0 })
      m.setPaintProperty('ping', 'circle-stroke-opacity-transition', { duration, delay: 0 })
      m.setPaintProperty('ping', 'circle-radius', radio)
      m.setPaintProperty('ping', 'circle-stroke-opacity', opacidad)
    }
    onda(20, 1, 0)
    const t = setTimeout(() => onda(130, 0, 1300), 350)
    return () => clearTimeout(t)
  }, [listo, elegido])

  useEffect(() => {
    if (!listo) return
    for (const id of p.zonas) mapa.current!.setFeatureState({ source: 'barrios', id }, { elegida: true })
    return () => { for (const id of p.zonas) mapa.current?.removeFeatureState({ source: 'barrios', id }) }
  }, [listo, p.zonas])

  useEffect(() => {
    if (!listo) return
    const paradas = p.ruta ?? []
    const coordinates = paradas.map((l): Punto => [l.lon, l.lat])
    pon('ruta', coordinates.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } }] : [])
    pon('paradas', paradas.map((l, i) => punto([l.lon, l.lat], { id: l.id, nombre: l.nombre, n: i + 1, numero: `${PARADA}${i + 1}` })))
  }, [listo, p.ruta])

  useEffect(() => {
    if (listo) pon('yo', p.yo ? [punto(p.yo, {})] : [])
  }, [listo, p.yo])

  useImperativeHandle(p.mando, () => ({
    mira,
    ve(l, deVisita) {
      const m = mapa.current
      if (!m) return
      const a = deVisita ? antes.current ?? { center: m.getCenter(), zoom: m.getZoom() } : null
      m.stop() // lo que estuviera a medias acaba aquí, antes de apuntar nada
      antes.current = a
      const { arriba, abajo, izquierda } = props.current.hueco()
      m.easeTo({ center: [l.lon, l.lat], zoom: Math.max(m.getZoom(), 15.3), offset: [izquierda / 2, (arriba - abajo) / 2], duration: 700 })
    },
    vuelve() {
      const m = mapa.current
      if (!m || !antes.current) return
      m.stop()
      // Se olvida al llegar, después de `mira`: es la vista de antes y no hay nada que contar
      m.once('moveend', () => { antes.current = null })
      m.easeTo({ ...antes.current, duration: 500 })
    },
    encuadra(puntos, zoomMax = 16, aire = 34) {
      if (!puntos.length) return
      antes.current = null
      const { arriba, abajo, izquierda } = props.current.hueco()
      const lon = puntos.map((q) => q[0])
      const lat = puntos.map((q) => q[1])
      mapa.current?.fitBounds([Math.min(...lon), Math.min(...lat), Math.max(...lon), Math.max(...lat)], {
        padding: { top: arriba + 40, bottom: abajo + 30, left: izquierda + aire, right: aire }, maxZoom: zoomMax, duration: 800,
      })
    },
  }), [])

  return <div ref={caja} className="mapa" role="region" aria-label="Mapa de locales" />
}
