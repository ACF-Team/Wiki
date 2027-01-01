// A renderer that draws nothing and loads what the real one would
const TEXTURES = ['$basetexture', '$bumpmap', '$envmapmask', '$phongexponenttexture', '$detail', '$selfillummask', '$lightwarptexture', '$phongwarptexture']

export class NullRenderer {
  constructor(assets) {
    this.assets = assets; this.mats = [null]; this.byName = new Map(); this.textures = new Set(); this.drawn = { models: 0, text: 0, rect: 0 }; this.meshes = 0
    this.fonts = { define() {}, size: (f, s) => [s.length * 7, 14] }
    for (const k of ['begin', 'finish', 'camera', 'camera2d', 'modelMatrix', 'clip', 'noclip', 'scissor', 'line2d', 'vert', 'setState', 'stencil', 'clear', 'setTarget', 'copyTarget', 'pushClip', 'popClip', 'meshVert', 'freeMesh']) this[k] = () => {}
  }
  forget() { this.byName.clear(); this.textures.clear(); for (const m of this.mats) if (m) m.dirty = true }
  loadTexture(n) { if (!this.textures.has(n)) { this.textures.add(n); if (!n.startsWith('_rt_') && !this.assets.read(this.assets.texturePath(n))) this.assets.missing.add(this.assets.texturePath(n)) } return 1 }
  renderTarget() { return 1 }
  pixel() { return [128, 128, 128, 255] }
  newMaterial(shader, kv = {}) { return this.mats.push({ kv: { ...kv }, dirty: true }) - 1 }
  named(n) { n = n.toLowerCase(); if (!this.byName.has(n)) { const v = this.assets.vmt(n); if (!v) this.assets.missing.add(`materials/${n}.vmt`); this.byName.set(n, this.newMaterial('', v ? v.kv : {})) } return this.byName.get(n) }
  set(i, k, v) { const m = this.mats[i]; if (m) { m.kv[k] = v; m.dirty = true } }
  setTexture(i, k) { this.set(i, k, undefined) }
  touch(i) { const m = this.mats[i]; if (!m || !m.dirty) return; m.dirty = false; for (const k of TEXTURES) if (typeof m.kv[k] === 'string' && m.kv[k]) this.loadTexture(m.kv[k]) }
  rect() { this.drawn.rect++ }
  text() { this.drawn.text++ }
  texRect(i) { this.touch(i) } prims(i) { this.touch(i) } strip(i) { this.touch(i) } screenQuad(i) { this.touch(i) } drawMesh(i) { this.touch(i) }
  newMesh() { return ++this.meshes }
  drawModel(model, m, tint, over, skin, seq, cycle, body, subs) {
    if (!model) return; this.drawn.models++
    if (over) return this.touch(over)
    if (subs) for (const k in subs) this.touch(subs[k])
    for (const p of model.parts) for (const ms of p.models[Math.floor(body / (p.base || 1)) % (p.models.length || 1)] || []) this.touch(this.named(this.assets.materialOf(model, ms, skin)))
  }
  icon(model) { this.drawModel(model, null, null, 0, 0, 0, 0, 0) }
}
