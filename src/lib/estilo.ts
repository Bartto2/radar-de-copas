import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl'
import chakra from '@fontsource/chakra-petch/files/chakra-petch-latin-600-normal.woff2?url'
import neon from '@fontsource/tilt-neon/files/tilt-neon-latin-400-normal.woff2?url'

const absoluta = (u: string) => new URL(u, document.baseURI).href
const zoom = (...pasos: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...pasos] as ExpressionSpecification
const clase = (...clases: string[]) => ['match', ['get', 'class'], clases, true, false] as ExpressionSpecification
const n = ['var', 'n'] as ExpressionSpecification
const abrevia = (largo: string, abreviado: string) => [['==', ['slice', n, 0, largo.length], largo], ['concat', abreviado, ['slice', n, largo.length]]]
// "Calle del Pez" -> "C/ del Pez": más corto, caben más
const nombreCalle = ['let', 'n', ['coalesce', ['get', 'name:es'], ['get', 'name'], ''],
  ['case', ...abrevia('Calle ', 'C/ '), ...abrevia('Carrer ', 'C/ '), ...abrevia('Avenida ', 'Av. '), ...abrevia('Avinguda ', 'Av. '), n],
] as unknown as ExpressionSpecification

/** Las calles de noche, en neón, sobre las teselas de OpenFreeMap (esquema de OpenMapTiles). Si se cambia de servidor, también en public/_headers. */
export const estilo: StyleSpecification = {
  version: 8,
  'font-faces': { Neon: absoluta(neon), Chakra: absoluta(chakra) },
  sources: {
    base: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
  },
  layers: [
    { id: 'fondo', type: 'background', paint: { 'background-color': '#0b0714' } },
    { id: 'verde', type: 'fill', source: 'base', 'source-layer': 'landcover', filter: clase('wood', 'grass'), paint: { 'fill-color': '#0d1420' } },
    { id: 'parque', type: 'fill', source: 'base', 'source-layer': 'park', paint: { 'fill-color': '#0c1a22', 'fill-opacity': 0.8 } },
    { id: 'agua', type: 'fill', source: 'base', 'source-layer': 'water', paint: { 'fill-color': '#072338' } },
    { id: 'rio', type: 'line', source: 'base', 'source-layer': 'waterway', paint: { 'line-color': '#0a3550', 'line-width': zoom(10, 0.5, 16, 3) } },
    {
      id: 'frontera', type: 'line', source: 'base', 'source-layer': 'boundary', maxzoom: 10,
      filter: ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': '#4a2f70', 'line-width': 1, 'line-dasharray': [3, 2] },
    },
    { id: 'edificio', type: 'fill', source: 'base', 'source-layer': 'building', minzoom: 13.5, paint: { 'fill-color': '#1a1030', 'fill-opacity': zoom(13.5, 0, 14.5, 1), 'fill-outline-color': '#2a1b47' } },
    {
      id: 'tren', type: 'line', source: 'base', 'source-layer': 'transportation', minzoom: 11, filter: clase('rail'),
      paint: { 'line-color': '#34264f', 'line-width': zoom(11, 0.5, 16, 2), 'line-dasharray': [3, 3] },
    },
    {
      id: 'calle', type: 'line', source: 'base', 'source-layer': 'transportation', minzoom: 12,
      filter: clase('minor', 'service', 'path', 'busway'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#2b1c49', 'line-width': zoom(12, 0.3, 14, 1.2, 17, 7) },
    },
    {
      id: 'calle-media', type: 'line', source: 'base', 'source-layer': 'transportation', minzoom: 9,
      filter: clase('secondary', 'tertiary'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#46297a', 'line-width': zoom(9, 0.3, 14, 2, 17, 10) },
    },
    {
      id: 'avenida-halo', type: 'line', source: 'base', 'source-layer': 'transportation', filter: clase('motorway', 'trunk', 'primary'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['match', ['get', 'class'], 'motorway', '#ff2e88', '#7a3bff'], 'line-width': zoom(6, 1.5, 12, 7, 16, 26), 'line-blur': zoom(6, 1.5, 12, 7, 16, 22), 'line-opacity': 0.3 },
    },
    {
      id: 'avenida', type: 'line', source: 'base', 'source-layer': 'transportation', filter: clase('motorway', 'trunk', 'primary'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['match', ['get', 'class'], 'motorway', '#c22a72', '#6a35d6'], 'line-width': zoom(5, 0.4, 10, 1, 14, 2.6, 17, 12), 'line-opacity': 0.85 },
    },
    {
      id: 'nombre-calle', type: 'symbol', source: 'base', 'source-layer': 'transportation_name', minzoom: 14.5,
      layout: {
        'symbol-placement': 'line', 'text-field': nombreCalle, 'text-font': ['Chakra'],
        'text-size': 11, 'symbol-spacing': 170, 'text-padding': 1,
      },
      paint: { 'text-color': '#a791dd', 'text-halo-color': '#120a22', 'text-halo-width': 1.5 },
    },
    {
      id: 'metro', type: 'symbol', source: 'base', 'source-layer': 'poi', minzoom: 14,
      filter: ['all', clase('railway'), ['match', ['get', 'subclass'], ['subway', 'station', 'light_rail'], true, false]],
      layout: { 'text-field': ['concat', '◆ ', ['get', 'name']], 'text-font': ['Chakra'], 'text-size': 10.5, 'text-optional': true },
      paint: { 'text-color': '#5fb7d6', 'text-halo-color': '#0b0714', 'text-halo-width': 1.4 },
    },
  ],
}
