// The one Lua VM and WebGL context of a page
import { VM } from './vm.js'
import { Assets } from './assets.js'
import { Renderer } from './gl.js'
import { Sounds } from './sound.js'
import { readPack } from './pack.js'

const WIDTH = 1920, HEIGHT = 1080, BUTTONS = [107, 109, 108]

// Asks if a file changed, or browsers mix old and new ones for a while after an update. Those in files/ are named after their contents
async function bytes(url) {
  const r = await fetch(url, { cache: url.includes('/files/') ? 'default' : 'no-cache' }); if (!r.ok) throw new Error(`${url}: ${r.status}`)
  const b = new Uint8Array(await r.arrayBuffer())
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b // Some servers unzip it themselves
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}

export class Runtime {
  constructor(base) { this.base = base; this.files = new Map(); this.images = new Map(); this.packs = new Map(); this.active = null; this.scripts = {}; this.ready = new Set() }
  url(p) { return new URL(p, this.base).href }

  pack(path, progress = () => {}) {
    if (!this.packs.has(path)) this.packs.set(path, (async () => {
      const head = readPack(await bytes(this.url(path)), this.files), fresh = head.files.map(f => f[0]); let done = 0
      progress(0.1); await Promise.all(head.big.map(async ([name, hash]) => { if (!this.files.has(name)) { this.files.set(name, await bytes(this.url('files/' + hash))); fresh.push(name) } progress(0.1 + 0.9 * ++done / head.big.length) }))
      const lower = k => { const l = k.toLowerCase(); if (l !== k) this.files.set(l, this.files.get(k)) }; fresh.forEach(lower)
      await Promise.all(fresh.filter(k => /\.(png|jpe?g)$/i.test(k)).map(async k => { try { this.images.set(k.toLowerCase(), await createImageBitmap(new Blob([this.files.get(k)]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })) } catch { /* not a picture */ } }))
      head.sounds = fresh.filter(k => k.toLowerCase().startsWith('sound/')).map(k => k.toLowerCase()); return head
    })())
    return this.packs.get(path)
  }

  start(progress) { return this.started ||= this.boot(progress) }
  async boot(progress) {
    const faces = [['Roboto-Regular', '400', 'normal'], ['Roboto-Bold', '700', 'normal'], ['Roboto-Black', '900', 'normal'], ['Roboto-Italic', '400', 'italic']].map(([f, weight, style]) => new FontFace('Roboto', `url("${this.url(`fonts/${f}.ttf`)}")`, { weight, style }).load().then(x => document.fonts.add(x)).catch(() => {}))
    const core = await this.pack('core.pack', progress), known = new Set(core.exists); await Promise.all(faces)
    this.canvas = document.createElement('canvas'); this.assets = new Assets(p => this.files.get(p) || this.files.get(p.toLowerCase()) || null, p => this.images.get(p))
    this.renderer = new Renderer(this.canvas, this.assets, WIDTH, HEIGHT); this.sounds = new Sounds(this.assets, this.scripts)
    const names = [...core.files.map(f => f[0]), ...core.big.map(f => f[0]), ...core.exists].map(n => [n.toLowerCase(), n])
    this.vm = await VM.create({ files: { translated: true, names: () => names, has: p => this.files.has(p) || known.has(p), read: p => this.files.get(p) }, phrases: core.phrases, engine: core.engine, assets: this.assets, renderer: this.renderer, sound: this.sounds, wasm: this.url('lua.wasm') })
    this.vm.def('__haspack', 's', id => this.ready.has(id)); this.vm.def('__needpack', 's', id => { setTimeout(() => this.need(id)) }); this.vm.def('__closed', '', () => { const h = this.active; this.active = null; this.sounds.stopAll(); setTimeout(() => h && h.released()) })
    await this.vm.run(`LoadAddons() HookPonder({${core.addons.map(a => `["${a}"] = true`).join(', ')}})`)
    const c = this.vm.ctx; this.step = c.StepFrame; this.move = c.MouseMove; this.button = c.MouseButton; this.wheel = c.MouseWheel; this.cursor = c.CursorName
    this.input(); return this
  }

  async board(id, progress) {
    const head = await this.pack(`boards/${id}.pack`, progress); if (this.ready.has(id)) return
    Object.assign(this.scripts, head.scripts); await this.sounds.load([...(await this.pack('core.pack')).sounds, ...head.sounds])
    this.vm.ctx.ForgetAssets(); this.vm.forgetModels(); this.assets.forgetMissing(); this.renderer.forgetMissing(); this.ready.add(id)
  }
  // Ponder wants to show something that isn't here yet
  async need(id) { const h = this.active; try { await this.board(id, p => h && h.progress(p)); this.vm.ctx.PackReady() } catch (e) { console.error(e) } finally { if (h) h.progress(1) } }

  // Shows a storyboard in an element, taking the canvas from whichever had it
  async open(id, host) {
    const turn = this.turn = (this.turn || 0) + 1; await this.start(p => host.progress(p * 0.6)); await this.board(id, p => host.progress(0.6 + p * 0.4))
    if (turn !== this.turn) return false
    const old = this.active; this.active = null; this.vm.ctx.CloseStoryboard(); this.sounds.stopAll(); if (old && old !== host) old.released()
    host.stage.append(this.canvas); const o = host.options; this.vm.ctx.EmbedStoryboard(id, o.loop, o.noUi, o.noControls, o.back, o.addon); this.active = host; this.last = performance.now(); this.visible = true; this.loop(); return true
  }
  close() { this.vm.ctx.CloseStoryboard(); const h = this.active; this.active = null; this.sounds.stopAll(); if (h) h.released() }

  loop() {
    if (this.looping) return
    this.looping = true; const frame = now => {
      if (!this.active) { this.looping = false; return }
      const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; if (this.visible && dt > 0) this.step(dt); requestAnimationFrame(frame)
    }; requestAnimationFrame(frame)
  }

  input() {
    const c = this.canvas, at = e => { const r = c.getBoundingClientRect(), s = Math.min(r.width / WIDTH, r.height / HEIGHT); return [(e.clientX - r.left - (r.width - WIDTH * s) / 2) / s, (e.clientY - r.top - (r.height - HEIGHT * s) / 2) / s] }
    const move = e => { this.move(...at(e)); c.style.cursor = this.cursor() }
    c.addEventListener('pointermove', move); c.addEventListener('pointerdown', e => { this.sounds.wake(); if (e.button > 2) return; move(e); c.setPointerCapture(e.pointerId); this.button(BUTTONS[e.button], true); e.preventDefault() })
    c.addEventListener('pointerup', e => { this.sounds.wake(); if (e.button > 2) return; move(e); this.button(BUTTONS[e.button], false); if (e.pointerType === 'touch') this.move(-1, -1) }); c.addEventListener('pointerleave', () => this.move(-1, -1)); c.addEventListener('contextmenu', e => e.preventDefault())
    c.addEventListener('wheel', e => { if (this.wheel(e.deltaY < 0 ? 1 : -1)) e.preventDefault() }, { passive: false })
  }
}
