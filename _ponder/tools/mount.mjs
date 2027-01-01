// The game's file system on disk: loose folders first, then VPKs
import fs from 'fs'
import path from 'path'
import { parseVpkDir } from '../src/formats.js'

export class Mount {
  constructor() { this.files = new Map(); this.used = new Set() }
  folder(real, virt = '') {
    if (!fs.existsSync(real)) return
    for (const e of fs.readdirSync(real, { withFileTypes: true })) {
      if (e.name.startsWith('.git')) continue
      const r = real + '/' + e.name, v = (virt ? virt + '/' : '') + e.name
      if (e.isDirectory() || (e.isSymbolicLink() && fs.statSync(r).isDirectory())) this.folder(r, v)
      else if (!this.files.has(v.toLowerCase())) this.files.set(v.toLowerCase(), { name: v, real: r })
    }
  }
  vpk(dir) {
    for (const [k, f] of parseVpkDir(fs.readFileSync(dir))) if (!this.files.has(k)) this.files.set(k, { name: k, vpk: dir, f })
  }
  read = p => {
    p = p.toLowerCase(); const e = this.files.get(p); if (!e) return null
    this.used.add(p)
    if (e.data) return e.data
    if (e.real) return new Uint8Array(fs.readFileSync(e.real))
    const out = new Uint8Array(e.f.preload.length + e.f.length); out.set(e.f.preload)
    if (e.f.length) { const fd = fs.openSync(e.f.archive === 0x7fff ? e.vpk : e.vpk.replace(/_dir\.vpk$/, '_' + String(e.f.archive).padStart(3, '0') + '.vpk'), 'r'); fs.readSync(fd, out, e.f.preload.length, e.f.length, e.f.offset); fs.closeSync(fd) }
    return out
  }
}
