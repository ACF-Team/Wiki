// Materials, textures and models by name, from any file system with read(path)
import { parseVmt, parseVtf, vtfSize, StudioModel, parsePhy } from './formats.js'

const utf8 = new TextDecoder()
const clean = n => n.replace(/\\/g, '/').replace(/\/+/g, '/').toLowerCase().replace(/^materials\//, '')

export class Assets {
  constructor(read, image) { this.read = read; this.image = image; this.vmts = new Map(); this.models = new Map(); this.missing = new Set() }

  // After more files have arrived
  forgetMissing() { for (const [k, v] of this.vmts) if (!v) this.vmts.delete(k); for (const [k, v] of this.models) if (!v || v.name !== k) this.models.delete(k) }

  vmt(name) {
    name = clean(name).replace(/\.vmt$/, '')
    if (!this.vmts.has(name)) { const b = this.read(`materials/${name}.vmt`); this.vmts.set(name, b ? parseVmt(utf8.decode(b), n => { const i = this.read('materials/' + clean(n).replace(/\.vmt$/, '') + '.vmt'); return i && utf8.decode(i) }) : null) }
    return this.vmts.get(name)
  }

  texturePath(name) { name = clean(name); return /\.(png|jpe?g)$/.test(name) ? `materials/${name}` : `materials/${name.replace(/\.vtf$/, '')}.vtf` }
  textureSize(name) {
    const p = this.texturePath(name), b = this.read(p); if (!b) { this.missing.add(p); return null }
    if (p.endsWith('.png')) { const v = new DataView(b.buffer, b.byteOffset); return [v.getUint32(16), v.getUint32(20)] }
    if (!p.endsWith('.vtf')) { const i = this.image && this.image(p); return i ? [i.width, i.height] : [64, 64] }
    return vtfSize(b)
  }
  texture(name) {
    const p = this.texturePath(name), b = this.read(p); if (!b) return null
    return p.endsWith('.vtf') ? parseVtf(b) : { image: this.image && this.image(p) }
  }

  model(name) {
    name = clean(name)
    if (!this.models.has(name)) {
      let m = null; try { m = new StudioModel(name, this.read) } catch { this.missing.add(name) }
      if (!m && name !== 'models/error.mdl') m = this.model('models/error.mdl')
      if (m && !m.hulls) { m.hulls = m.phy ? parsePhy(m.phy) : []; m.meshMaterials = new Map() }
      this.models.set(name, m)
    }
    return this.models.get(name)
  }
  exists(name) { return !!this.read(clean(name)) }
  materialOf(model, mesh, skin) {
    const key = mesh.material + ':' + skin; let n = model.meshMaterials.get(key)
    if (n === undefined) { const all = model.materialNames(mesh, skin); n = all.find(c => this.vmt(c)) || all[0] || 'debug/debugempty'; model.meshMaterials.set(key, n) }
    return n
  }
}
