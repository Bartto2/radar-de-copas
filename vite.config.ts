import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const huella = (x: string | Uint8Array) => createHash('sha1').update(x).digest('hex').slice(0, 8)
const DATOS = new URL('./public/datos/', import.meta.url)
const huellas = Object.fromEntries(readdirSync(DATOS).map((n) => [n.replace('.json', ''), huella(readFileSync(new URL(n, DATOS)))]))

/** sw.js con lo que hace falta para abrir sin cobertura: la app entera y Madrid. Las demás provincias, según se visitan. */
const sinCobertura: Plugin = {
  name: 'sin-cobertura', apply: 'build', enforce: 'post',
  generateBundle(_, trozos) {
    const portada = trozos['index.html']
    const ficheros = ['./', ...Object.keys(trozos).filter((n) => /\.(m?js|css)$|-latin-\d+-.*woff2$/.test(n)).map((n) => `./${n}`),
      ...['28', '28-d', '28-b', 'espana', 'cambios'].map((n) => `./datos/${n}.json?${huellas[n]}`)]
    const source = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8')
      .replace('__VERSION__', huella(JSON.stringify([ficheros, portada.type === 'asset' && portada.source])))
      .replace('__FICHEROS__', JSON.stringify(ficheros))
    this.emitFile({ type: 'asset', fileName: 'sw.js', source })
  },
}

export default defineConfig({
  base: './', // vale igual en la raíz de un dominio que en una subcarpeta
  define: { __DATOS__: JSON.stringify(huellas) },
  plugins: [
    react(),
    // Casi todo el mundo empieza por Madrid: que vaya bajando mientras llega el código
    { name: 'precarga', transformIndexHtml: () => [{ tag: 'link', injectTo: 'head', attrs: { rel: 'preload', as: 'fetch', crossorigin: '', href: `./datos/28.json?${huellas[28]}` } }] },
    sinCobertura,
  ],
  // Nada incrustado en el CSS: las letras de otros alfabetos solo se bajan si hacen falta
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, assetsInlineLimit: 0 },
  test: { include: ['src/**/*.test.ts'] },
})
