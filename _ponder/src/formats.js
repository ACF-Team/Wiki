// Source engine file readers. They all take a Uint8Array
const text = new TextDecoder()
const view = b => new DataView(b.buffer, b.byteOffset, b.byteLength)
const cstr = (b, at) => { let e = at; while (e < b.length && b[e]) e++; return text.decode(b.subarray(at, e)) }

// ---- VMT
// keepAll numbers repeated keys, a sound's waves all have the same one
export function parseKeyValues(src, keepAll) {
  const tokens = []
  const re = /\/\/[^\n]*|"([^"]*)"|([{}])|([^\s{}"]+)/g
  for (let m; (m = re.exec(src));) {
    if (m[1] !== undefined) tokens.push([m[1]])
    else if (m[2]) tokens.push(m[2])
    else if (m[3]) tokens.push([m[3]])
  }
  let i = 0
  const block = () => {
    const out = {}
    while (i < tokens.length && tokens[i] !== '}') {
      const key = tokens[i++]
      if (key === '{') continue
      if (keepAll && key[0].toLowerCase() in out) key[0] += '#' + i
      if (tokens[i] === '{') { i++; out[key[0].toLowerCase()] = block(); i++ }
      else if (i < tokens.length && tokens[i] !== '}') out[key[0].toLowerCase()] = tokens[i++][0]
    }
    return out
  }
  return block()
}

export function parseVmt(src, read) {
  const root = parseKeyValues(src)
  let shader = Object.keys(root)[0], kv = root[shader]
  if (!shader || typeof kv !== 'object') return null
  if (shader === 'patch') {
    const base = kv.include && read(kv.include)
    const parsed = base && parseVmt(base, read)
    if (!parsed) return null
    return { shader: parsed.shader, kv: { ...parsed.kv, ...kv.insert, ...kv.replace } }
  }
  for (const k of Object.keys(kv)) {
    if (typeof kv[k] !== 'object') continue
    const m = /^(>=?)dx(\d+)/.exec(k)
    if (m && (m[1] === '>' ? 95 > +m[2] : 95 >= +m[2])) for (const j in kv[k]) if (typeof kv[k][j] !== 'object') kv[j] = kv[k][j]
  }
  const flat = {}
  for (const k in kv) if (typeof kv[k] !== 'object') flat[k] = kv[k]
  return { shader, kv: flat }
}

// ---- VTF
const LAYOUTS = { 0: [4, 0, 1, 2, 3], 1: [4, 3, 2, 1, 0], 2: [3, 0, 1, 2, -1], 3: [3, 2, 1, 0, -1], 5: [1, 0, 0, 0, -1], 6: [2, 0, 0, 0, 1], 8: [1, -1, -1, -1, 0], 11: [4, 1, 2, 3, 0], 12: [4, 2, 1, 0, 3], 16: [4, 2, 1, 0, -1] }
const DXT = { 13: 'dxt1', 20: 'dxt1', 14: 'dxt3', 15: 'dxt5' }
const mipBytes = (format, w, h) => Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * (format === 'dxt1' ? 8 : 16)

export function vtfSize(b) { const v = view(b); if (b[76] === 0x50 && v.getUint32(12, true) === 80 && v.getUint32(8, true) === 2) return [v.getUint16(72, true), v.getUint16(74, true)]; return [v.getUint16(16, true), v.getUint16(18, true)] }

export function parseVtf(b) {
  if (b.length < 64 || cstr(b.subarray(0, 4), 0) !== 'VTF') return null
  const v = view(b), minor = v.getUint32(8, true), flags = v.getUint32(20, true)
  const width = v.getUint16(16, true), height = v.getUint16(18, true), frames = Math.max(1, v.getUint16(24, true))
  const code = v.getInt32(52, true), mipCount = Math.max(1, b[56]), depth = minor >= 2 ? Math.max(1, v.getUint16(63, true)) : 1
  const faces = flags & 0x4000 ? (minor < 5 ? 7 : 6) : 1
  const format = DXT[code] || 'rgba', layout = LAYOUTS[code], half = code === 24
  if (format === 'rgba' && !layout && !half) return null
  const stored = (w, h) => format !== 'rgba' ? mipBytes(format, w, h) : w * h * (half ? 8 : layout[0])

  let at = v.getUint32(12, true)
  if (minor >= 3) {
    for (let i = 0, n = v.getUint32(68, true); i < n; i++) if ((v.getUint32(80 + i * 8, true) & 0xffffff) === 0x30) at = v.getUint32(84 + i * 8, true)
  } else if (v.getInt32(57, true) === 13 && b[61] && b[62]) at += mipBytes('dxt1', b[61], b[62])

  const convert = raw => {
    if (format !== 'rgba') return raw
    if (half) {
      const d = view(raw), out = new Uint8Array(raw.length / 2)
      const f16 = h => { const e = (h >> 10) & 31, m = h & 1023; return (h & 32768 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24) }
      for (let i = 0; i < out.length; i++) out[i] = Math.min(255, Math.max(0, f16(d.getUint16(i * 2, true)) ** (i % 4 === 3 ? 1 : 1 / 2.2) * 255))
      return out
    }
    const [n, r, g, bl, a] = layout, out = new Uint8Array(raw.length / n * 4)
    for (let i = 0, j = 0; i < raw.length; i += n, j += 4) {
      out[j] = r < 0 ? 0 : raw[i + r]; out[j + 1] = g < 0 ? 0 : raw[i + g]; out[j + 2] = bl < 0 ? 0 : raw[i + bl]; out[j + 3] = a < 0 ? 255 : raw[i + a]
    }
    return out
  }
  const mips = [], cube = []
  for (let l = mipCount - 1; l >= 0; l--) {
    const size = stored(Math.max(1, width >> l), Math.max(1, height >> l))
    if (at + size > b.length) return null
    mips[l] = convert(b.subarray(at, at + size))
    if (faces > 1 && l === 0) for (let f = 0; f < 6; f++) cube[f] = convert(b.subarray(at + f * size, at + (f + 1) * size))
    at += size * frames * faces * depth
  }
  return { width, height, format, flags, mips, cube: faces > 1 ? cube : null, clampS: !!(flags & 4), clampT: !!(flags & 8), point: !!(flags & 1), noMip: !!(flags & 0x100) }
}

export function decodeDxt(data, width, height, format) {
  const out = new Uint8Array(width * height * 4), step = format === 'dxt1' ? 8 : 16, across = Math.max(1, (width + 3) >> 2)
  const c = new Uint8Array(16)
  for (let by = 0, at = 0; by < Math.max(1, (height + 3) >> 2); by++) for (let bx = 0; bx < across; bx++, at += step) {
    const o = at + step - 8, c0 = data[o] | data[o + 1] << 8, c1 = data[o + 2] | data[o + 3] << 8, four = format !== 'dxt1' || c0 > c1
    ;[c0, c1].forEach((x, i) => { c[i * 4] = (x >> 11) * 255 / 31; c[i * 4 + 1] = ((x >> 5) & 63) * 255 / 63; c[i * 4 + 2] = (x & 31) * 255 / 31; c[i * 4 + 3] = 255 })
    for (let k = 0; k < 3; k++) { c[8 + k] = four ? (2 * c[k] + c[4 + k]) / 3 : (c[k] + c[4 + k]) / 2; c[12 + k] = four ? (c[k] + 2 * c[4 + k]) / 3 : 0 }
    c[11] = 255; c[15] = four ? 255 : 0
    for (let i = 0; i < 16; i++) {
      const x = bx * 4 + (i & 3), y = by * 4 + (i >> 2); if (x >= width || y >= height) continue
      const code = (data[o + 4 + (i >> 2)] >> ((i & 3) * 2)) & 3, p = (y * width + x) * 4
      out[p] = c[code * 4]; out[p + 1] = c[code * 4 + 1]; out[p + 2] = c[code * 4 + 2]; out[p + 3] = c[code * 4 + 3]
      if (format === 'dxt3') out[p + 3] = ((data[at + (i >> 1)] >> ((i & 1) * 4)) & 15) * 17
      else if (format === 'dxt5') {
        const bit = i * 3, byte = at + 2 + (bit >> 3), a = data[at], b = data[at + 1]
        const k = ((data[byte] | (bit >> 3 < 5 ? data[byte + 1] << 8 : 0)) >> (bit & 7)) & 7
        out[p + 3] = k === 0 ? a : k === 1 ? b : a > b ? ((8 - k) * a + (k - 1) * b) / 7 : k === 6 ? 0 : k === 7 ? 255 : ((6 - k) * a + (k - 1) * b) / 5
      }
    }
  }
  return out
}

// ---- MDL, VVD, VTX. Matrices are 3x4, row major
const mul = (a, b) => {
  const o = new Float32Array(12)
  for (let r = 0; r < 12; r += 4) for (let c = 0; c < 4; c++) o[r + c] = a[r] * b[c] + a[r + 1] * b[4 + c] + a[r + 2] * b[8 + c] + (c === 3 ? a[r + 3] : 0)
  return o
}
const fromQuat = (q, p) => {
  const [x, y, z, w] = q
  return new Float32Array([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), p[0], 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), p[1], 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y), p[2]])
}
const eulerQuat = (x, y, z) => {
  const sr = Math.sin(x / 2), cr = Math.cos(x / 2), sp = Math.sin(y / 2), cp = Math.cos(y / 2), sy = Math.sin(z / 2), cy = Math.cos(z / 2)
  return [sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy, cr * cp * cy + sr * sp * sy]
}

export class StudioModel {
  constructor(name, read) {
    const mdl = read(name), stem = name.replace(/\.mdl$/i, '')
    const vvd = read(stem + '.vvd'), vtx = read(stem + '.dx90.vtx') || read(stem + '.dx80.vtx') || read(stem + '.sw.vtx')
    if (!mdl || cstr(mdl.subarray(0, 4), 0) !== 'IDST') throw new Error('not a model: ' + name)
    this.name = name; this.b = mdl; const v = this.v = view(mdl), i32 = o => v.getInt32(o, true), vec = o => [0, 4, 8].map(k => v.getFloat32(o + k, true))
    this.version = i32(4)
    this.hullMin = vec(104); this.hullMax = vec(116); this.viewMin = vec(128); this.viewMax = vec(140)
    this.materials = Array.from({ length: i32(204) }, (_, i) => { const o = i32(208) + i * 64; return cstr(mdl, o + i32(o)).replace(/\\/g, '/').toLowerCase() })
    this.folders = Array.from({ length: i32(212) }, (_, i) => cstr(mdl, i32(i32(216) + i * 4)).replace(/\\/g, '/').toLowerCase().replace(/([^/])$/, '$1/'))
    const refs = i32(220)
    this.skins = Array.from({ length: i32(224) }, (_, f) => Array.from({ length: refs }, (_, r) => v.getInt16(i32(228) + (f * refs + r) * 2, true)))
    this.bones = Array.from({ length: i32(156) }, (_, i) => {
      const o = i32(160) + i * 216
      return { name: cstr(mdl, o + i32(o)).toLowerCase(), parent: i32(o + 4), pos: vec(o + 32), quat: [44, 48, 52, 56].map(k => v.getFloat32(o + k, true)), rot: vec(o + 60), posScale: vec(o + 72), rotScale: vec(o + 84), toBone: new Float32Array(Array.from({ length: 12 }, (_, k) => v.getFloat32(o + 96 + k * 4, true))), flags: i32(o + 160) }
    })
    this.anims = Array.from({ length: i32(180) }, (_, i) => i32(184) + i * 100)
    this.sequences = Array.from({ length: i32(188) }, (_, i) => this.sequence(i32(192) + i * 212))
    this.includes = Array.from({ length: i32(336) }, (_, i) => { const o = i32(340) + i * 8; return cstr(mdl, o + i32(o + 4)).replace(/\\/g, '/').toLowerCase() })
    this.included = []
    for (const inc of this.includes) { try { this.included.push(new StudioModel(inc, read)) } catch { /* animations only */ } }
    this.aniBlocks = { count: i32(352), index: i32(356), name: cstr(mdl, i32(348)).replace(/\\/g, '/').toLowerCase() }
    this.ani = this.aniBlocks.count > 1 ? read(this.aniBlocks.name) : null
    this.phy = read(stem + '.phy')
    this.parts = []
    if (vvd && vtx) this.geometry(vvd, vtx)
  }

  sequence(o) {
    const v = this.v, i32 = k => v.getInt32(o + k, true), nx = i32(68), ny = i32(72)
    return { name: cstr(this.b, o + i32(4)).toLowerCase(), flags: i32(12), anim: v.getInt16(o + i32(60), true), blends: nx * ny }
  }

  geometry(vvd, vtx) {
    const d = view(vvd), x = view(vtx), v = this.v, i32 = o => v.getInt32(o, true), order = [], at = d.getInt32(56, true), tan = d.getInt32(60, true)
    const fixups = d.getInt32(48, true)
    if (!fixups) for (let i = 0, n = d.getInt32(16, true); i < n; i++) order.push(i)
    for (let f = 0; f < fixups; f++) { const o = d.getInt32(52, true) + f * 12, from = d.getInt32(o + 4, true); for (let i = 0, n = d.getInt32(o + 8, true); i < n; i++) order.push(from + i) }
    const groupSize = this.version >= 49 ? 33 : 25
    for (let p = 0; p < i32(232); p++) {
      const part = i32(236) + p * 16, xpart = x.getInt32(32, true) + p * 8, models = []
      for (let m = 0; m < i32(part + 4); m++) {
        const model = part + i32(part + 12) + m * 148, xmodel = xpart + x.getInt32(xpart + 4, true) + m * 8, xlod = xmodel + x.getInt32(xmodel + 4, true), meshes = []
        const first = i32(model + 84) / 48
        for (let s = 0; s < i32(model + 72); s++) {
          const mesh = model + i32(model + 76) + s * 116, xmesh = xlod + x.getInt32(xlod + 4, true) + s * 9, verts = [], idx = []
          for (let g = 0; g < x.getInt32(xmesh, true); g++) {
            const group = xmesh + x.getInt32(xmesh + 4, true) + g * groupSize, base = verts.length, xv = group + x.getInt32(group + 4, true), xi = group + x.getInt32(group + 12, true)
            for (let i = 0; i < x.getInt32(group, true); i++) verts.push(order[first + i32(mesh + 12) + x.getUint16(xv + i * 9 + 4, true)])
            for (let t = 0; t < x.getInt32(group + 16, true); t++) {
              const strip = group + x.getInt32(group + 20, true) + t * 27, n = x.getInt32(strip, true), start = x.getInt32(strip + 4, true), flags = vtx[strip + 18]
              const I = i => base + x.getUint16(xi + (start + i) * 2, true)
              if (flags & 1) for (let i = 0; i < n; i++) idx.push(I(i))
              else for (let i = 2; i < n; i++) { const a = I(i - 2), b = I(i - 1), c = I(i); if (a !== b && b !== c && a !== c) i % 2 ? idx.push(b, a, c) : idx.push(a, b, c) }
            }
          }
          if (!idx.length) continue
          const pos = new Float32Array(verts.length * 3), nrm = new Float32Array(verts.length * 3), uv = new Float32Array(verts.length * 2), tg = new Float32Array(verts.length * 4), bone = new Uint8Array(verts.length * 3), weight = new Float32Array(verts.length * 3)
          verts.forEach((j, i) => {
            const o = at + j * 48
            for (let k = 0; k < 3; k++) { pos[i * 3 + k] = d.getFloat32(o + 16 + k * 4, true); nrm[i * 3 + k] = d.getFloat32(o + 28 + k * 4, true); weight[i * 3 + k] = k < vvd[o + 15] ? d.getFloat32(o + k * 4, true) : 0; bone[i * 3 + k] = vvd[o + 12 + k] }
            uv[i * 2] = d.getFloat32(o + 40, true); uv[i * 2 + 1] = d.getFloat32(o + 44, true)
            if (tan) for (let k = 0; k < 4; k++) tg[i * 4 + k] = d.getFloat32(tan + j * 16 + k * 4, true)
          })
          meshes.push({ material: i32(mesh), pos, nrm, uv, tg, bone, weight, idx: new Uint16Array(idx) })
        }
        models.push(meshes)
      }
      this.parts.push({ name: cstr(this.b, part + i32(part)), base: i32(part + 8), models })
    }
  }

  findSequence(name) {
    name = name.toLowerCase()
    const all = this.allSequences()
    return all.findIndex(s => s.seq.name === name)
  }
  allSequences() { return this.seqList ||= [this, ...this.included].flatMap(m => m.sequences.map(seq => ({ seq, model: m }))) }
  animInfo(anim) { const o = this.anims[anim]; return { fps: this.v.getFloat32(o + 8, true), flags: this.v.getInt32(o + 12, true), frames: this.v.getInt32(o + 16, true), o } }
  duration(i) { const s = this.allSequences()[i]; if (!s || s.seq.anim < 0 || !s.model.anims.length) return 0; const a = s.model.animInfo(s.seq.anim); return a.frames > 1 && a.fps > 0 ? (a.frames - 1) / a.fps : 0.1 }

  // Bone matrices for a point in a sequence, ready for vertices in the bind pose
  pose(i, cycle) {
    const local = this.bones.map(b => ({ q: b.quat, p: b.pos })), s = this.allSequences()[i]
    if (s && s.seq.anim >= 0 && s.model.anims.length) {
      const m = s.model, a = m.animInfo(s.seq.anim), f = Math.min(Math.max(cycle, 0), 1) * Math.max(0, a.frames - 1), f0 = Math.floor(f), t = f - f0
      const lo = m.frame(a, f0), hi = t > 0 ? m.frame(a, Math.min(f0 + 1, a.frames - 1)) : lo
      const map = m === this ? null : Object.fromEntries(this.bones.map((b, k) => [b.name, k]))
      if (!(a.flags & 4)) m.bones.forEach((b, k) => {
        const to = map ? map[b.name] : k; if (to === undefined) return
        const [qa, pa] = lo[k], [qb, pb] = hi[k], sign = qa.reduce((n, x, j) => n + x * qb[j], 0) < 0 ? -1 : 1
        let q = qa.map((x, j) => x + (qb[j] * sign - x) * t); const len = Math.hypot(...q) || 1; q = q.map(x => x / len)
        local[to] = { q, p: pa.map((x, j) => x + (pb[j] - x) * t) }
      })
    }
    const world = []
    this.bones.forEach((b, k) => { const m = fromQuat(local[k].q, local[k].p); world[k] = b.parent < 0 ? m : mul(world[b.parent], m) })
    return this.bones.map((b, k) => mul(world[k], b.toBone))
  }

  frame(a, frame) {
    const v = this.v, out = this.bones.map(b => a.flags & 4 ? [[0, 0, 0, 1], [0, 0, 0]] : [b.quat, b.pos])
    let buf = this.b, d = v, at = a.o + v.getInt32(a.o + 56, true), block = v.getInt32(a.o + 52, true)
    const secFrames = v.getInt32(a.o + 84, true), secIndex = v.getInt32(a.o + 80, true)
    if (secFrames) {
      let sec = 0
      if (a.frames > secFrames && frame === a.frames - 1) { frame = 0; sec = Math.floor(a.frames / secFrames) + 1 } else { sec = Math.floor(frame / secFrames); frame -= sec * secFrames }
      const o = a.o + secIndex + sec * 8; block = v.getInt32(o, true); at = a.o + v.getInt32(o + 4, true)
      if (block) at = v.getInt32(o + 4, true)
    } else if (block) at = v.getInt32(a.o + 56, true)
    if (block > 0) { if (!this.ani) return out; buf = this.ani; d = view(buf); at += v.getInt32(this.aniBlocks.index + block * 8, true) }
    if (block < 0) return out
    for (;;) {
      if (at + 4 > buf.length) break
      const bone = buf[at], flags = buf[at + 1], next = d.getInt16(at + 2, true)
      if (bone === 255 || bone >= this.bones.length) break
      const b = this.bones[bone]; let p = at + 4, q = out[bone][0], pos = out[bone][1]
      if (flags & 2) { q = quat48(d, p); p += 6 } else if (flags & 32) { q = quat64(d, p); p += 8 }
      if (flags & 1) { pos = [0, 2, 4].map(k => half(d.getUint16(p + k, true))); p += 6 }
      if (flags & 8) { const e = [0, 1, 2].map(k => value(buf, d, p, k, frame) * b.rotScale[k] + (flags & 16 ? 0 : b.rot[k])); q = eulerQuat(...e); p += 6 }
      if (flags & 4) pos = [0, 1, 2].map(k => value(buf, d, p, k, frame) * b.posScale[k] + (flags & 16 ? 0 : b.pos[k]))
      out[bone] = [q, pos]
      if (!next) break
      at += next
    }
    return out
  }

  // Full names of the materials of a mesh, most likely first
  materialNames(mesh, skin) { const ref = (this.skins[skin] || this.skins[0] || [])[mesh.material] ?? mesh.material, n = this.materials[ref]; return n === undefined ? [] : [...this.folders.map(f => f + n), n] }
}
const half = h => { const e = (h >> 10) & 31, m = h & 1023; return (h & 32768 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24) }
const quat48 = (d, p) => { const a = d.getUint16(p, true), b = d.getUint16(p + 2, true), c = d.getUint16(p + 4, true), x = (a - 32768) / 32768, y = (b - 32768) / 32768, z = ((c & 32767) - 16384) / 16384, w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)); return [x, y, z, c & 32768 ? -w : w] }
const quat64 = (d, p) => { const n = d.getBigUint64(p, true), f = s => (Number((n >> BigInt(s)) & 0x1fffffn) - 1048576) / 1048576.5, x = f(0), y = f(21), z = f(42), w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)); return [x, y, z, n >> 63n ? -w : w] }
function value(b, d, p, k, frame) {
  const off = d.getInt16(p + k * 2, true); if (!off) return 0
  let at = p + off, f = frame
  for (let guard = 0; guard < 10000; guard++) {
    const valid = b[at], total = b[at + 1]; if (!total) return 0
    if (f < total) return d.getInt16(at + 2 + (valid > f ? f : valid - 1) * 2, true)
    f -= total; at += 2 + valid * 2
  }
  return 0
}

// ---- PHY. Only the convex hulls' triangles are read
export function parsePhy(b) {
  const v = view(b), hulls = []
  let at = v.getInt32(0, true); const solids = v.getInt32(8, true)
  for (let s = 0; s < solids; s++) {
    const size = v.getInt32(at, true), vphy = at + 4, compact = cstr(b.subarray(vphy, vphy + 4), 0) === 'VPHY' ? vphy + 28 : vphy, root = compact + v.getInt32(compact + 32, true)
    const node = o => {
      const right = v.getInt32(o, true), ledge = v.getInt32(o + 4, true)
      if (!right) return leaf(o + ledge)
      node(o + 28); node(o + right)
    }
    const leaf = o => {
      const points = o + v.getInt32(o, true), tris = v.getInt16(o + 12, true), out = []
      for (let t = 0; t < tris; t++) for (let e = 0; e < 3; e++) { const p = points + v.getUint16(o + 16 + t * 16 + 4 + e * 4, true) * 16, m = 39.3700787; out.push(v.getFloat32(p, true) * m, v.getFloat32(p + 8, true) * m, -v.getFloat32(p + 4, true) * m) }
      hulls.push(out)
    }
    node(root); at += 4 + size
  }
  return hulls
}

// ---- VPK directory
export function parseVpkDir(b) {
  const v = view(b), files = new Map(), version = v.getUint32(4, true), head = version === 2 ? 28 : 12, tree = v.getUint32(8, true)
  let at = head
  const str = () => { const s = cstr(b, at); at += new TextEncoder().encode(s).length + 1; return s }
  for (let ext; (ext = str());) for (let dir; (dir = str());) for (let name; (name = str());) {
    const preload = v.getUint16(at + 4, true), archive = v.getUint16(at + 6, true), offset = v.getUint32(at + 8, true), length = v.getUint32(at + 12, true); at += 18
    files.set(((dir === ' ' ? '' : dir + '/') + name + (ext === ' ' ? '' : '.' + ext)).toLowerCase(), { archive, offset: archive === 0x7fff ? head + tree + offset : offset, length, preload: b.subarray(at, at + preload) }); at += preload
  }
  return files
}
