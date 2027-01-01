// Serves this folder the way GitHub Pages does
import http from 'http'
import fs from 'fs'
const ROOT = new URL('..', import.meta.url), TYPES = { html: 'text/html; charset=utf-8', js: 'application/javascript; charset=utf-8', wasm: 'application/wasm', json: 'application/json', webp: 'image/webp', png: 'image/png' }
export function serve(port = 8123) {
  const s = http.createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.includes('..')) { r.writeHead(400).end(); return } fs.readFile(new URL('.' + p, ROOT), (e, b) => { if (e) { r.writeHead(404).end(); return } r.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': TYPES[p.split('.').pop()] || 'application/octet-stream' }).end(b) }) })
  return new Promise(done => s.listen(port, '127.0.0.1', () => done(s)))
}
if (process.argv[1].endsWith('serve.mjs')) serve().then(() => console.log('http://127.0.0.1:8123/dist/embed.html'))
