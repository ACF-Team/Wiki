// Draws what the emulated surface, render, cam and mesh libraries ask for
import { BASIC_VS, BASIC_FS, BLUR_FS, MODEL_VS, modelFs } from './shaders.js'
import { decodeDxt } from './formats.js'
import { Fonts } from './fonts.js'

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
const MAX = 6 * 4096, STRIDE = 24
const num = (v, d) => { const n = parseFloat(v); return Number.isNaN(n) ? d : n }
const vec3 = (v, d) => {
  if (v === undefined) return d
  if (typeof v !== 'string') return v.length ? v : d
  const n = (v.match(/-?[\d.]+(e-?\d+)?/gi) || []).map(Number); if (!n.length) return d
  const s = v.includes('{') ? 1 / 255 : 1
  return n.length < 3 ? [n[0] * s, n[0] * s, n[0] * s] : n.slice(0, 3).map(x => x * s)
}
// 3x4 row major to what GL wants
const expand = (m, o = 0) => new Float32Array([m[o], m[o + 4], m[o + 8], 0, m[o + 1], m[o + 5], m[o + 9], 0, m[o + 2], m[o + 6], m[o + 10], 0, m[o + 3], m[o + 7], m[o + 11], 1])

export class Renderer {
  constructor(canvas, assets, width = 1920, height = 1080) {
    this.assets = assets; this.canvas = canvas; this.W = width; this.H = height; canvas.width = width; canvas.height = height
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
    if (!gl) throw new Error('WebGL2 is not available')
    this.s3tc = gl.getExtension('WEBGL_compressed_texture_s3tc'); this.aniso = gl.getExtension('EXT_texture_filter_anisotropic')
    this.fonts = new Fonts(); this.textures = [null]; this.byName = new Map(); this.mats = [null]; this.matByName = new Map(); this.meshes = [null]; this.modelCache = new Map()
    this.programs = new Map(); this.stats = {}; this.errors = []

    this.data = new ArrayBuffer(MAX * STRIDE); this.f32 = new Float32Array(this.data); this.u8 = new Uint8Array(this.data); this.n = 0
    this.vao = gl.createVertexArray(); this.vbo = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferData(gl.ARRAY_BUFFER, MAX * STRIDE, gl.STREAM_DRAW)
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, STRIDE, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, STRIDE, 20)
    this.white = this.newTexture({ width: 1, height: 1, format: 'rgba', mips: [new Uint8Array([255, 255, 255, 255])] })
    this.checker = this.newTexture({ width: 2, height: 2, format: 'rgba', point: true, mips: [new Uint8Array([255, 0, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 0, 255, 255])] })
    this.atlas = { tex: gl.createTexture(), w: Fonts.SIZE, h: Fonts.SIZE }; gl.bindTexture(gl.TEXTURE_2D, this.atlas.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, Fonts.SIZE, Fonts.SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); this.params(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE)

    // The screen is multisampled, everything else isn't
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), color = gl.createRenderbuffer(), depth = this.depth = gl.createRenderbuffer()
    this.screen = { fbo: gl.createFramebuffer(), w: width, h: height }; gl.bindFramebuffer(gl.FRAMEBUFFER, this.screen.fbo)
    gl.bindRenderbuffer(gl.RENDERBUFFER, color); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, width, height); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color)
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH24_STENCIL8, width, height); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth)
    this.resolve = this.textures[this.renderTarget('_resolve', width, height)]

    this.sun = { dir: [0.40, -0.55, 0.73], color: [1.15, 1.08, 0.94] }; this.ambient = [[.40, .42, .45], [.34, .36, .39], [.40, .42, .45], [.34, .36, .39], [.56, .61, .68], [.20, .20, .17]]
    this.backdrop = [0.125, 0.141, 0.173]; this.begin()
  }

  forgetMissing() { for (const [k, v] of this.byName) if (!v) this.byName.delete(k); for (const [k, v] of this.matByName) { const m = this.mats[v]; if (m.missing) this.matByName.delete(k); m.dirty = true } }

  // ---- Textures
  params(min, mag, wrapS, wrapT = wrapS) { const gl = this.gl; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT) }
  newTexture(t, mipmap) {
    const gl = this.gl, tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    let w = t.width, h = t.height, mips = 1
    if (t.image) {
      w = t.image.width; h = t.image.height; gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, t.image)
      if (mipmap) { gl.generateMipmap(gl.TEXTURE_2D); mips = 2 }
    } else {
      const s = this.s3tc, code = s && { dxt1: s.COMPRESSED_RGBA_S3TC_DXT1_EXT, dxt3: s.COMPRESSED_RGBA_S3TC_DXT3_EXT, dxt5: s.COMPRESSED_RGBA_S3TC_DXT5_EXT }[t.format]
      t.mips.forEach((d, i) => {
        const mw = Math.max(1, w >> i), mh = Math.max(1, h >> i)
        if (code && !(w & 3) && !(h & 3)) gl.compressedTexImage2D(gl.TEXTURE_2D, i, code, mw, mh, 0, d)
        else gl.texImage2D(gl.TEXTURE_2D, i, gl.RGBA, mw, mh, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.format === 'rgba' ? d : decodeDxt(d, mw, mh, t.format))
      })
      mips = t.mips.length; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, mips - 1)
    }
    this.params(t.point ? gl.NEAREST : mips > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, t.point ? gl.NEAREST : gl.LINEAR, t.clampS ? gl.CLAMP_TO_EDGE : gl.REPEAT, t.clampT ? gl.CLAMP_TO_EDGE : gl.REPEAT)
    if (this.aniso && mips > 1 && !t.point) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8)
    this.bound = null
    return { tex, w, h }
  }
  loadTexture(name, flags = 0) {
    const p = this.assets.texturePath(name); let id = this.byName.get(p)
    if (id === undefined) {
      const t = this.assets.texture(name); id = 0
      if (t && (t.mips || t.image)) { if (t.image) { t.point = !(flags & 2); t.clampS = t.clampT = !(flags & 4) } this.flush(); id = this.textures.push(this.newTexture(t, flags & 1)) - 1; this.textures[id].name = p } else this.assets.missing.add(p)
      this.byName.set(p, id)
    }
    return id
  }
  renderTarget(name, w, h) {
    let id = this.byName.get(name); if (id) return id
    const gl = this.gl, t = { tex: gl.createTexture(), fbo: gl.createFramebuffer(), w, h, name }; gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); this.params(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0)
    if (this.target) gl.bindFramebuffer(gl.FRAMEBUFFER, this.target.fbo)
    this.bound = null; id = this.textures.push(t) - 1; this.byName.set(name, id); return id
  }
  pixel(id, x, y) {
    const t = this.textures[id]; if (!t) return [255, 255, 255, 255]
    if (!t.pixels) { const gl = this.gl, f = gl.createFramebuffer(); this.flush(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0); t.pixels = new Uint8Array(t.w * t.h * 4); gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.UNSIGNED_BYTE, t.pixels); gl.bindFramebuffer(gl.FRAMEBUFFER, this.target.fbo); gl.deleteFramebuffer(f) }
    const o = (Math.min(t.h - 1, Math.max(0, y | 0)) * t.w + Math.min(t.w - 1, Math.max(0, x | 0))) * 4; return [...t.pixels.subarray(o, o + 4)]
  }

  // ---- Materials
  newMaterial(shader, kv = {}) { return this.mats.push({ shader: shader.toLowerCase(), kv: { ...kv }, dirty: true }) - 1 }
  named(name) {
    name = name.toLowerCase(); let id = this.matByName.get(name)
    if (!id) { const v = this.assets.vmt(name); id = this.newMaterial(v ? v.shader : 'unlitgeneric', v ? v.kv : {}); this.mats[id].missing = !v; this.mats[id].name = name; this.matByName.set(name, id) }
    return id
  }
  set(id, k, v) { const m = this.mats[id]; if (!m) return; if (this.cur === m) this.flush(); m.kv[k] = v; m.dirty = true }
  setTexture(id, k, t) { this.set(id, k, { tex: t }) }
  tex(v) { if (v === undefined || v === '') return 0; if (typeof v === 'object') return v.tex; v = String(v).toLowerCase(); return v.startsWith('_rt_') ? this.renderTarget(v, this.W, this.H) : this.loadTexture(v) }
  compile(m) {
    const k = m.kv, on = n => num(k[n], 0) !== 0; m.dirty = false
    m.base = this.tex(k.$basetexture); m.rt = this.textures[m.base]?.fbo
    m.color = vec3(k.$color, [1, 1, 1]).map((c, i) => c * vec3(k.$color2, [1, 1, 1])[i]); m.alpha = num(k.$alpha, 1)
    m.additive = on('$additive'); m.translucent = on('$translucent') || m.additive; m.vertexAlpha = on('$vertexalpha'); m.vertexColor = on('$vertexcolor'); m.alphaTest = on('$alphatest'); m.alphaRef = m.alphaTest ? num(k.$alphatestreference, 0.5) : 0
    m.noCull = on('$nocull'); m.ignoreZ = on('$ignorez'); m.wire = m.shader === 'wireframe' || on('$wireframe'); m.blur = m.shader === 'g_blurx' ? 1 : m.shader === 'g_blury' ? 2 : 0; m.size = num(k.$size, 1)
    m.screen = m.shader === 'gmodscreenspace' || m.shader === 'screenspace_general'; m.modulate = m.shader === 'modulate'
    if (m.shader.startsWith('vertexlit') || m.shader === 'eyes' || m.shader === 'teeth' || m.shader === 'eyerefract' || m.shader === 'eyes_dx8') {
      const phong = on('$phong'), bump = this.tex(k.$bumpmap), env = k.$envmap !== undefined && k.$envmap !== '', detail = this.tex(k.$detail), fr = vec3(k.$phongfresnelranges, [0, 0.5, 1]), t = {}
      const d = { LIT: true, HALFLAMBERT: phong ? !on('$phongdisablehalflambert') : on('$halflambert'), ALPHATEST: m.alphaTest, VERTEXCOLOR: m.vertexColor, VERTEXALPHA: m.vertexAlpha, BLENDTINT: on('$blendtintbybasealpha'), SELFILLUM: on('$selfillum') }
      if (bump) { d.BUMP = true; t.uBump = bump }
      if (detail) { d.DETAIL = true; d.DETAIL_MODE = String(num(k.$detailblendmode, 0)); t.uDetail = detail }
      if (d.SELFILLUM && this.tex(k.$selfillummask)) { d.SELFILLUMMASK = true; t.uSelfIllum = this.tex(k.$selfillummask) }
      if (this.tex(k.$lightwarptexture)) { d.LIGHTWARP = true; t.uLightWarp = this.tex(k.$lightwarptexture) }
      if (phong) {
        d.PHONG = true; d.BASEALPHAPHONG = on('$basemapalphaphongmask') || !bump; d.INVERTPHONG = on('$invertphongmask')
        const e = this.tex(k.$phongexponenttexture); if (e) { d.EXPONENTMAP = true; d.ALBEDOTINT = on('$phongalbedotint'); d.RIMMASK = on('$rimmask'); t.uExponent = e }
        if (this.tex(k.$phongwarptexture)) { d.PHONGWARP = true; t.uPhongWarp = this.tex(k.$phongwarptexture) }
        d.RIM = on('$rimlight')
      }
      if (env) { d.ENVMAP = true; d.BASEALPHAENV = on('$basealphaenvmapmask'); d.BUMPALPHAENV = on('$normalmapalphaenvmapmask') && !!bump; if (this.tex(k.$envmapmask)) { d.ENVMASK = true; t.uEnvMask = this.tex(k.$envmapmask) } }
      m.lit = { d, t, u: { uEnvTint: vec3(k.$envmaptint, [1, 1, 1]), uEnvContrast: vec3(k.$envmapcontrast, [0, 0, 0]), uEnvSaturation: vec3(k.$envmapsaturation, [1, 1, 1]), uSelfIllumTint: vec3(k.$selfillumtint, [1, 1, 1]), uPhongTint: vec3(k.$phongtint, [1, 1, 1]), uFresnel: fr },
        f: { uTintReplace: num(k.$blendtintcoloroverbase, 0), uPhongExp: k.$phongexponent === undefined ? (d.EXPONENTMAP ? -1 : 5) : num(k.$phongexponent, 5), uPhongBoost: num(k.$phongboost, 1), uRimExp: num(k.$rimlightexponent, 4), uRimBoost: num(k.$rimlightboost, 1), uEnvFresnel: num(k.$envmapfresnel, 0), uDetailScale: num(k.$detailscale, 4), uDetailBlend: num(k.$detailblendfactor, 1), uAlphaRef: m.alphaRef } }
    } else m.lit = { d: { ALPHATEST: m.alphaTest, VERTEXCOLOR: m.vertexColor, VERTEXALPHA: m.vertexAlpha }, t: {}, u: {}, f: { uAlphaRef: m.alphaRef } }
    return m
  }
  mat(id) { const m = this.mats[id]; if (!m) return null; if (m.dirty) this.compile(m); return m }

  // ---- State
  program(key, vs, fs) {
    let p = this.programs.get(key); if (p) return p
    const gl = this.gl, sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s }, prog = gl.createProgram(), a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs)
    gl.attachShader(prog, a); gl.attachShader(prog, b); gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) this.errors.push(key + ': ' + gl.getShaderInfoLog(a) + gl.getShaderInfoLog(b) + gl.getProgramInfoLog(prog))
    p = { prog, u: {} }; for (let i = 0, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i < n; i++) { const name = gl.getActiveUniform(prog, i).name; p.u[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(prog, name) }
    this.programs.set(key, p); return p
  }
  use(p) { if (this.prog !== p) { this.gl.useProgram(p.prog); this.prog = p } return p.u }
  bind(unit, tex) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex.tex) }
  begin() {
    const gl = this.gl; this.n = 0; this.stats = { draws: 0, prims: 0, models: 0 }; this.target = this.screen; gl.bindFramebuffer(gl.FRAMEBUFFER, this.screen.fbo)
    this.is3D = false; this.modelM = IDENTITY; this.clipRect = [0, 0, this.W, this.H]; this.scissorRect = null; this.fullbright = false; this.forceZ = false; this.noWrite = false; this.depthWrite = null; this.clips = []; this.clipOn = false
    this.st = { enable: false, wmask: 255, tmask: 255, ref: 0, func: 8, pass: 1, fail: 1, zfail: 1 }; gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.depthMask(true); gl.stencilMask(255); gl.clearColor(...this.backdrop, 1); gl.clearDepth(1); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); this.camera2d()
  }
  finish() {
    this.flush(); const gl = this.gl, q = this.resolve; gl.disable(gl.SCISSOR_TEST)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.screen.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, q.fbo); gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.W, this.H, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, q.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, this.W, this.H, 0, this.H, this.W, 0, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    const e = gl.getError(); if (e && this.errors.length < 20) this.errors.push('GL error ' + e)
  }
  camera2d() { this.flush(); const t = this.target; this.is3D = false; this.viewProj = new Float32Array([2 / t.w, 0, 0, 0, 0, 2 / t.h, 0, 0, 0, 0, 0, 0, -1, -1, 0, 1]); this.viewport = [0, 0, t.w, t.h] }
  camera(...a) {
    this.flush(); this.is3D = true; const m = a.slice(0, 12), [tx, ty, x, y, w, h, n, f] = a.slice(12), A = (f + n) / (f - n), B = -2 * f * n / (f - n)
    const row = (r, s) => [0, 1, 2, 3].map(c => m[r * 4 + c] * s), cx = row(1, -1 / tx), cy = row(2, -1 / ty), fw = row(0, 1), cz = fw.map((v, i) => v * A + (i === 3 ? B : 0))
    this.viewProj = new Float32Array([0, 1, 2, 3].flatMap(c => [cx[c], cy[c], cz[c], fw[c]])); this.viewport = [x, y, w, h]
    this.eye = [0, 1, 2].map(c => -(m[c] * m[3] + m[4 + c] * m[7] + m[8 + c] * m[11]))
  }
  modelMatrix(...m) { this.flush(); this.modelM = m.length ? expand(m) : IDENTITY }
  clip(l, t, r, b) { const c = this.clipRect; if (c[0] === l && c[1] === t && c[2] === r && c[3] === b) return; this.flush(); this.clipRect = [l, t, r, b] }
  noclip(b) { if (this.clipOff !== b) { this.flush(); this.clipOff = b } }
  scissor(x, y, r, b, on) { this.flush(); this.scissorRect = on ? [x, y, r, b] : null }
  setState(k, v) { this.flush(); this[k] = v }
  stencil(k, v) { this.flush(); this.st[k] = typeof v === 'boolean' ? v : v | 0 }
  pushClip(x, y, z, d) { this.flush(); this.clips.push([x, y, z, d]) }
  popClip() { this.flush(); this.clips.pop() }

  apply(m, alpha) {
    const gl = this.gl, s = this.st, off = { 1: gl.KEEP, 2: gl.ZERO, 3: gl.REPLACE, 4: gl.INCR, 5: gl.DECR, 6: gl.INVERT, 7: gl.INCR_WRAP, 8: gl.DECR_WRAP }
    gl.viewport(...this.viewport); let c = this.clipOff ? [0, 0, this.target.w, this.target.h] : this.clipRect; if (this.target !== this.screen) c = [0, 0, this.target.w, this.target.h]
    if (this.scissorRect) { const q = this.scissorRect; c = [Math.max(c[0], q[0]), Math.max(c[1], q[1]), Math.min(c[2], q[2]), Math.min(c[3], q[3])] }
    gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.floor(c[0]), Math.floor(c[1]), Math.max(0, Math.ceil(c[2] - c[0])), Math.max(0, Math.ceil(c[3] - c[1])))
    if (s.enable && this.target === this.screen) { gl.enable(gl.STENCIL_TEST); gl.stencilFunc([gl.ALWAYS, gl.NEVER, gl.LESS, gl.EQUAL, gl.LEQUAL, gl.GREATER, gl.NOTEQUAL, gl.GEQUAL, gl.ALWAYS][s.func] ?? gl.ALWAYS, s.ref, s.tmask); gl.stencilOp(off[s.fail] || gl.KEEP, off[s.zfail] || gl.KEEP, off[s.pass] || gl.KEEP); gl.stencilMask(s.wmask) } else gl.disable(gl.STENCIL_TEST)
    const blend = m.additive || m.translucent || m.vertexAlpha || m.modulate || alpha < 1
    if (!blend || m.blur || m.opaque) gl.disable(gl.BLEND)
    else { gl.enable(gl.BLEND); if (m.modulate) gl.blendFunc(gl.DST_COLOR, gl.ZERO); else gl.blendFuncSeparate(m.additive && !m.src1 ? (m.kv.$translucent ? gl.SRC_ALPHA : gl.ONE) : gl.SRC_ALPHA, m.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA) }
    const z = this.is3D && !this.forceZ && !m.ignoreZ && this.target === this.screen; z || this.is3D && this.target === this.screen && this.depthWrite ? gl.enable(gl.DEPTH_TEST) : gl.disable(gl.DEPTH_TEST); gl.depthFunc(z ? gl.LEQUAL : gl.ALWAYS); gl.depthMask(this.depthWrite ?? (!blend || this.noWrite))
    gl.colorMask(!this.noWrite, !this.noWrite, !this.noWrite, !this.noWrite)
    if (this.is3D && !m.noCull) { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW) } else gl.disable(gl.CULL_FACE)
  }
  clipUniforms(u) { const gl = this.gl, n = this.clipOn && this.is3D ? Math.min(6, this.clips.length) : 0; if (u.uClips !== undefined) gl.uniform1i(u.uClips, n); if (n) gl.uniform4fv(u.uClip, this.clips.slice(0, n).flat()) }

  // ---- Batched triangles and lines
  batch(m, tex, mode, tint, room) { if (this.cur !== m || this.curTex !== tex || this.mode !== mode || this.tint !== tint || this.n + room > MAX) { this.flush(); this.cur = m; this.curTex = tex; this.mode = mode; this.tint = tint } }
  v(x, y, z, u, v, r, g, b, a) { const i = this.n++ * 6, f = this.f32, c = this.u8, o = i * 4 + 20; f[i] = x; f[i + 1] = y; f[i + 2] = z; f[i + 3] = u; f[i + 4] = v; c[o] = r < 0 ? 0 : r > 255 ? 255 : r; c[o + 1] = g < 0 ? 0 : g > 255 ? 255 : g; c[o + 2] = b < 0 ? 0 : b > 255 ? 255 : b; c[o + 3] = a < 0 ? 0 : a > 255 ? 255 : a }
  flush() {
    const n = this.n; if (!n) return
    this.n = 0; const gl = this.gl, m = this.cur, a = this.tint ? this.tint[3] : 1; this.stats.draws++; this.stats.prims += n
    const u = this.use(m.blur ? this.program('blur', BASIC_VS, BLUR_FS) : this.program('basic', BASIC_VS, BASIC_FS)); this.apply(m, a)
    gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj); gl.uniformMatrix4fv(u.uModel, false, this.modelM); gl.uniform1i(u.uBase, 0); this.bind(0, this.curTex)
    if (m.blur) gl.uniform2f(u.uStep, m.blur === 1 ? m.size / this.curTex.w : 0, m.blur === 2 ? m.size / this.curTex.h : 0)
    else { gl.uniform4f(u.uTint, ...(this.tint || [1, 1, 1, 1])); gl.uniform1f(u.uAlphaRef, m.alphaRef || 0); gl.uniform1i(u.uNoTexAlpha, m.screen || m.rt || m.opaqueTex ? 1 : 0); this.clipUniforms(u) }
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.f32, 0, n * 6); gl.drawArrays(this.mode, 0, n)
  }
  tintOf(m) { if (m.tintKey !== m.color) { m.tintKey = m.color; m.tintV = [...m.color, m.alpha] } if (m.tintV[3] !== m.alpha) m.tintV = [...m.color, m.alpha]; return m.tintV }
  plain(z) { return z ? (this.plainZ ||= { vertexAlpha: true, kv: {}, noCull: true }) : (this.plainNoZ ||= { vertexAlpha: true, kv: {}, noCull: true, ignoreZ: true }) }

  rect(x, y, w, h, r, g, b, a) { this.batch(this.plain(false), this.white, 4, null, 6); const X = x + w, Y = y + h; this.v(x, y, 0, 0, 0, r, g, b, a); this.v(X, y, 0, 1, 0, r, g, b, a); this.v(X, Y, 0, 1, 1, r, g, b, a); this.v(x, y, 0, 0, 0, r, g, b, a); this.v(X, Y, 0, 1, 1, r, g, b, a); this.v(x, Y, 0, 0, 1, r, g, b, a) }
  texRect(id, x, y, w, h, u0, v0, u1, v1, rot, r, g, b, a) {
    const m = this.mat(id) || this.plain(false), t = this.textures[m.base] || (m.missing ? this.checker : this.white); this.batch(m, t, 4, m.color ? this.tintOf(m) : null, 6)
    if (!m.vertexColor && m.color && !m.screen) r = g = b = 255; if (!m.vertexAlpha && m.color && !m.screen) a = 255
    let p = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; const uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]
    if (rot) { const c = Math.cos(rot * Math.PI / 180), s = Math.sin(rot * Math.PI / 180), X = x + w / 2, Y = y + h / 2; p = p.map(([i, j]) => [X + (i - X) * c + (j - Y) * s, Y - (i - X) * s + (j - Y) * c]) }
    for (const i of [0, 1, 2, 0, 2, 3]) this.v(p[i][0], p[i][1], 0, uv[i][0], uv[i][1], r, g, b, a)
  }
  line2d(x0, y0, x1, y1, r, g, b, a) { // A quad, GL lines miss their last pixel
    if (x0 === x1 || y0 === y1) return this.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) || 1, Math.abs(y1 - y0) || 1, r, g, b, a)
    this.batch(this.plain(false), this.white, 4, null, 6); const l = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / l / 2, ny = (x1 - x0) / l / 2, q = [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]
    for (const i of [0, 1, 2, 0, 2, 3]) this.v(q[i][0] + .5, q[i][1] + .5, 0, 0, 0, r, g, b, a)
  }
  text(name, str, x, y, r, g, b, a) {
    const F = this.fonts, f = F.font(name); let resets = F.reset; for (const ch of str) F.glyph(f, ch); if (resets !== F.reset) { this.flush(); for (const ch of str) F.glyph(f, ch) }
    if (F.fresh.length) {
      this.flush(); const gl = this.gl; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.atlas.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      for (const q of F.fresh) { const d = F.ctx.getImageData(q.x, q.y, q.w, q.h); gl.texSubImage2D(gl.TEXTURE_2D, 0, q.x, q.y, gl.RGBA, gl.UNSIGNED_BYTE, d) } F.fresh.length = 0
    }
    x = Math.round(x); y = Math.round(y); const S = Fonts.SIZE
    for (const shadow of f.shadow ? [1, 0] : [0]) { let X = x + f.pad; const [R, G, B] = shadow ? [0, 0, 0] : [r, g, b]
      for (const ch of str) { const q = F.glyph(f, ch); if (q.w) { this.batch(this.plain(false), this.atlas, 4, null, 6); const l = X - q.left + shadow, t = y - 2 + shadow, u0 = q.x / S, v0 = q.y / S, u1 = (q.x + q.w) / S, v1 = (q.y + q.h) / S, rr = l + q.w, bb = t + q.h; this.v(l, t, 0, u0, v0, R, G, B, a); this.v(rr, t, 0, u1, v0, R, G, B, a); this.v(rr, bb, 0, u1, v1, R, G, B, a); this.v(l, t, 0, u0, v0, R, G, B, a); this.v(rr, bb, 0, u1, v1, R, G, B, a); this.v(l, bb, 0, u0, v1, R, G, B, a) } X += q.advance } }
  }
  // Loose vertices from Lua, then what to make of them
  vert(x, y, z, u, v, r, g, b, a) { (this.loose ||= []).push([x, y, z, u, v, r, g, b, a]) }
  prims(id, kind, z) {
    const q = this.loose || []; this.loose = []; if (!q.length) return
    const gl = this.gl, m = id ? this.mat(id) : this.plain(z), t = id ? this.textures[m.base] || (m.base === undefined || !m.kv.$basetexture ? this.white : this.checker) : this.white, mode = kind === 1 ? gl.LINES : gl.TRIANGLES, at = m.color ? this.tintOf(m) : null
    const put = i => { const p = q[i]; this.v(...p) }
    if (kind === 3) for (let i = 2; i < q.length; i++) { this.batch(m, t, mode, at, 3); put(0); put(i - 1); put(i) }
    else { const step = kind === 1 ? 2 : 3; for (let i = 0; i + step <= q.length; i += step) { this.batch(m, t, mode, at, step); for (let k = 0; k < step; k++) put(i + k) } }
  }
  // Camera facing
  strip(id, a, b, w0, w1, u0, u1, c0, c1) {
    const e = this.eye, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [e[0] - a[0], e[1] - a[1], e[2] - a[2]]; let n = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]]; const l = Math.hypot(...n) || 1; n = n.map(x => x / l / 2)
    const p = (q, w, s) => q.map((x, i) => x + n[i] * w * s), A = p(a, w0, 1), B = p(a, w0, -1), C = p(b, w1, -1), D = p(b, w1, 1)
    for (const [q, u, v, c] of [[A, 0, u0, c0], [B, 1, u0, c0], [C, 1, u1, c1], [A, 0, u0, c0], [C, 1, u1, c1], [D, 0, u1, c1]]) this.vert(...q, u, v, ...c)
    const m = this.mat(id); if (m) m.noCull = true; this.prims(id, 0, true)
  }
  screenQuad(id) { const m = this.mat(id); if (!m) return; const t = this.target, was = [this.viewProj, this.is3D, this.viewport, this.modelM]; this.flush(); this.camera2d(); this.modelM = IDENTITY; if (!m.additive && !m.modulate) m.opaque = m.rt; this.batch(m, this.textures[m.base] || this.white, 4, this.tintOf(m), 6); for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) this.v(x * t.w, y * t.h, 0, x, y, 255, 255, 255, 255); this.flush(); m.opaque = false; [this.viewProj, this.is3D, this.viewport, this.modelM] = was }

  // ---- Targets
  setTarget(id) { this.flush(); const t = id < 0 ? this.screen : this.textures[id]; if (!t || !t.fbo) return; this.target = t; this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, t.fbo); this.viewport = [0, 0, t.w, t.h]; if (!this.is3D) this.camera2d() }
  copyTarget(id) { this.flush(); const gl = this.gl, t = this.textures[id], s = this.target; if (!t || !t.fbo || t === s) return; gl.disable(gl.SCISSOR_TEST); const go = (from, to, f) => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fbo); gl.blitFramebuffer(0, 0, from.w, from.h, 0, 0, to.w, to.h, gl.COLOR_BUFFER_BIT, f) }; if (s === this.screen && (t.w !== s.w || t.h !== s.h)) { go(s, this.resolve, gl.NEAREST); go(this.resolve, t, gl.LINEAR) } else go(s, t, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo) }
  clear(r, g, b, a, depth, stencil) { this.flush(); const gl = this.gl; gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.depthMask(true); gl.stencilMask(255); gl.clearColor(r / 255, g / 255, b / 255, a / 255); gl.clear((r >= 0 ? gl.COLOR_BUFFER_BIT : 0) | (depth ? gl.DEPTH_BUFFER_BIT : 0) | (stencil ? gl.STENCIL_BUFFER_BIT : 0)) }

  // ---- Models and meshes
  buffers(verts, idx) { // verts: pos 3, uv 2, color 4, normal 3, tangent 4
    const gl = this.gl, o = { vao: gl.createVertexArray(), vbo: gl.createBuffer(), ibo: gl.createBuffer(), n: idx.length }; gl.bindVertexArray(o.vao); gl.bindBuffer(gl.ARRAY_BUFFER, o.vbo); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW)
    let at = 0; for (const [i, k] of [[0, 3], [1, 2], [2, 4], [3, 3], [4, 4]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, gl.FLOAT, false, 64, at); at += k * 4 } return o
  }
  lines(o, idx) { if (o.lines) return; const gl = this.gl, out = []; for (let i = 0; i < idx.length; i += 3) out.push(idx[i], idx[i + 1], idx[i + 1], idx[i + 2], idx[i + 2], idx[i]); o.lines = gl.createBuffer(); o.nl = out.length; gl.bindVertexArray(o.vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.lines); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(out), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.ibo) }
  modelMeshes(model, body, seq, cycle) {
    const key = model.name + '|' + body + '|' + seq + '|' + (model.bones.length > 1 || model.allSequences().length > 1 ? cycle.toFixed(3) : 0); let c = this.modelCache.get(model.name); if (!c) this.modelCache.set(model.name, c = new Map())
    let set = c.get(key); if (set) return set
    if (c.size > 40) { for (const s of c.values()) for (const g of s) { this.gl.deleteVertexArray(g.b.vao); this.gl.deleteBuffer(g.b.vbo); this.gl.deleteBuffer(g.b.ibo) } c.clear() }
    const pose = model.pose(seq, cycle); set = []
    model.parts.forEach((p, k) => {
      for (const ms of p.models[Math.floor(body / (p.base || 1)) % (p.models.length || 1)] || []) {
        const n = ms.pos.length / 3, out = new Float32Array(n * 16)
        for (let i = 0; i < n; i++) { const o = i * 16, a = i * 3
          for (let w = 0; w < 3; w++) { const q = ms.weight[a + w]; if (!q) continue; const M = pose[ms.bone[a + w]]; if (!M) continue
            for (let r = 0; r < 3; r++) { const R = r * 4; out[o + r] += q * (M[R] * ms.pos[a] + M[R + 1] * ms.pos[a + 1] + M[R + 2] * ms.pos[a + 2] + M[R + 3]); out[o + 9 + r] += q * (M[R] * ms.nrm[a] + M[R + 1] * ms.nrm[a + 1] + M[R + 2] * ms.nrm[a + 2]); out[o + 12 + r] += q * (M[R] * ms.tg[i * 4] + M[R + 1] * ms.tg[i * 4 + 1] + M[R + 2] * ms.tg[i * 4 + 2]) } }
          out[o + 3] = ms.uv[i * 2]; out[o + 4] = ms.uv[i * 2 + 1]; out[o + 5] = out[o + 6] = out[o + 7] = out[o + 8] = 1; out[o + 15] = ms.tg[i * 4 + 3] }
        set.push({ mesh: ms, b: this.buffers(out, ms.idx), idx: ms.idx })
      }
    })
    c.set(key, set); return set
  }
  lit(m, b, idx, world, tint) {
    const gl = this.gl, L = m.lit, d = { ...L.d }; if (m.wire) { d.LIT = d.BUMP = d.PHONG = d.ENVMAP = false }
    const u = this.use(this.program('model' + JSON.stringify(d), MODEL_VS, modelFs(d))); this.apply(m, tint[3] * m.alpha); this.stats.draws++
    gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj); gl.uniformMatrix4fv(u.uModel, false, world); gl.uniform4f(u.uTint, tint[0] * m.color[0], tint[1] * m.color[1], tint[2] * m.color[2], tint[3] * m.alpha); gl.uniform3fv(u.uEye, this.eye || [0, 0, 0])
    const full = this.fullbright || m.wire; if (u.uAmbient) gl.uniform3fv(u.uAmbient, full ? (this.modelLight || Array(18).fill(1)) : this.ambient.flat()); if (u.uSunDir) gl.uniform3fv(u.uSunDir, this.sun.dir); if (u.uSunColor) gl.uniform3fv(u.uSunColor, full ? [0, 0, 0] : this.sun.color)
    for (const k in L.u) if (u[k] !== undefined) gl.uniform3fv(u[k], L.u[k]); for (const k in L.f) if (u[k] !== undefined) gl.uniform1f(u[k], L.f[k])
    let unit = 0; const tex = (k, t) => { if (u[k] === undefined) return; gl.uniform1i(u[k], unit); this.bind(unit++, t || this.white) }; tex('uBase', this.textures[m.base] || (m.wire || !m.kv.$basetexture ? this.white : this.checker)); for (const k in L.t) tex(k, this.textures[L.t[k]])
    this.clipUniforms(u); gl.bindVertexArray(b.vao); if (m.wire) { this.lines(b, idx); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.lines); gl.drawElements(gl.LINES, b.nl, gl.UNSIGNED_SHORT, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.ibo) } else gl.drawElements(gl.TRIANGLES, b.n, gl.UNSIGNED_SHORT, 0)
  }
  drawModel(model, m, tint, over, skin, seq, cycle, body, subs) {
    if (!model) return; this.flush(); this.stats.models++; const world = expand(m)
    for (const g of this.modelMeshes(model, body, seq, cycle)) { const ref = (model.skins[skin] || model.skins[0] || [])[g.mesh.material] ?? g.mesh.material, id = (subs && subs[ref]) || over || this.named(this.assets.materialOf(model, g.mesh, skin)); this.lit(this.mat(id), g.b, g.idx, world, tint) }
  }
  newMesh() { return this.meshes.push({ v: [] }) - 1 }
  meshVert(id, ...v) { this.meshes[id].v.push(v) }
  drawMesh(mat, id, m) {
    const q = this.meshes[id]; if (!q || !this.mat(mat)) return; this.flush()
    if (q.v.length) { if (q.b) { const gl = this.gl; gl.deleteVertexArray(q.b.vao); gl.deleteBuffer(q.b.vbo) }
      const n = q.v.length, out = new Float32Array(n * 16); q.v.forEach((v, i) => { out.set([v[0], v[1], v[2], v[6], v[7], v[8] / 255, v[9] / 255, v[10] / 255, v[11] / 255, v[3], v[4], v[5]], i * 16) })
      for (let i = 0; i + 2 < n; i += 3) { const P = k => out.subarray((i + k) * 16, (i + k) * 16 + 16), a = P(0), b = P(1), c = P(2), e = [0, 1, 2].map(k => b[k] - a[k]), f = [0, 1, 2].map(k => c[k] - a[k]), fn = [f[1] * e[2] - f[2] * e[1], f[2] * e[0] - f[0] * e[2], f[0] * e[1] - f[1] * e[0]], du = b[3] - a[3], dv = b[4] - a[4], eu = c[3] - a[3], ev = c[4] - a[4], det = du * ev - eu * dv
        for (const p of [a, b, c]) { if (!p[9] && !p[10] && !p[11]) p.set(fn, 9); if (det) { p.set([0, 1, 2].map(k => (e[k] * ev - f[k] * dv) / det), 12); p[15] = det > 0 ? -1 : 1 } } }
      q.idx = new Uint16Array(n).map((_, i) => i); q.b = this.buffers(out, q.idx); q.v = [] }
    if (q.b) this.lit(this.mat(mat), q.b, q.idx, m && m.length ? expand(m) : this.modelM, [1, 1, 1, 1])
  }
  freeMesh(id) { const q = this.meshes[id], gl = this.gl; if (q && q.b) { gl.deleteVertexArray(q.b.vao); gl.deleteBuffer(q.b.vbo); gl.deleteBuffer(q.b.ibo) } this.meshes[id] = null }

  // A model in a panel, like a spawn icon
  icon(model, x, y, w, h, a) {
    if (!model) return; this.flush(); const keep = [this.viewProj, this.is3D, this.viewport, this.eye, this.forceZ, this.scissorRect, this.fullbright], lo = model.hullMin, hi = model.hullMax, c = lo.map((l, i) => (l + hi[i]) / 2), r = Math.hypot(...lo.map((l, i) => hi[i] - l)) / 2, dist = r / Math.sin(0.27)
    const d = [0.68, 0.62, 0.39], eye = c.map((v, i) => v + d[i] * dist), f = d.map(v => -v), L = Math.hypot(f[0], f[1]), l = [-f[1] / L, f[0] / L, 0], up = [f[1] * l[2] - f[2] * l[1], f[2] * l[0] - f[0] * l[2], f[0] * l[1] - f[1] * l[0]], row = v => [...v, -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2])]
    const gl = this.gl; this.camera(...row(f), ...row(l), ...row(up), 0.28, 0.28 * h / w, x, y, w, h, 1, dist * 3); gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.max(0, x), Math.max(0, y), w, h); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); this.forceZ = false; this.fullbright = false
    this.drawModel(model, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], [1, 1, 1, a], 0, 0, 0, 0, 0); [this.viewProj, this.is3D, this.viewport, this.eye, this.forceZ, this.scissorRect, this.fullbright] = keep
  }
}
