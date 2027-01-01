// A pack is a length, a JSON header with [path, bytes] pairs, then the files. Gzipped as a whole
const enc = new TextEncoder(), dec = new TextDecoder()

export function writePack(files, extra = {}) {
  const head = enc.encode(JSON.stringify({ ...extra, files: files.map(([k, b]) => [k, b.length]) })), out = new Uint8Array(4 + head.length + files.reduce((n, [, b]) => n + b.length, 0))
  new DataView(out.buffer).setUint32(0, head.length, true); out.set(head, 4); let at = 4 + head.length
  for (const [, b] of files) { out.set(b, at); at += b.length }
  return out
}
export function readPack(b, into) {
  const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true), head = JSON.parse(dec.decode(b.subarray(4, 4 + n))); let at = 4 + n
  for (const [k, size] of head.files) { into.set(k, b.subarray(at, at + size)); at += size }
  return head
}

// Keeps one frame, and drops mips bigger than max. The size it had goes in unused header bytes
export function trimVtf(b, max) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), minor = v.getUint32(8, true), w = v.getUint16(16, true), h = v.getUint16(18, true), frames = Math.max(1, v.getUint16(24, true)), code = v.getInt32(52, true), count = Math.max(1, b[56]), flags = v.getUint32(20, true)
  const bytes = { 0: 4, 1: 4, 2: 3, 3: 3, 5: 1, 6: 2, 8: 1, 11: 4, 12: 4, 16: 4, 24: 8 }[code], block = { 13: 8, 20: 8, 14: 16, 15: 16 }[code]
  if ((!bytes && !block) || flags & 0x4000 || (minor >= 2 && v.getUint16(63, true) > 1)) return b
  const size = l => { const a = Math.max(1, w >> l), c = Math.max(1, h >> l); return block ? Math.max(1, (a + 3) >> 2) * Math.max(1, (c + 3) >> 2) * block : a * c * bytes }
  let at = v.getUint32(12, true)
  if (minor >= 3) { for (let i = 0, n = v.getUint32(68, true); i < n; i++) if ((v.getUint32(80 + i * 8, true) & 0xffffff) === 0x30) at = v.getUint32(84 + i * 8, true) } else if (v.getInt32(57, true) === 13 && b[61] && b[62]) at += Math.max(1, (b[61] + 3) >> 2) * Math.max(1, (b[62] + 3) >> 2) * 8
  let first = 0; while (first < count - 1 && Math.max(w >> first, h >> first) > max) first++
  const parts = []; for (let l = count - 1; l >= first; l--) { if (at + size(l) > b.length) return b; parts.push(b.subarray(at, at + size(l))); at += size(l) * frames }
  const out = new Uint8Array(80 + parts.reduce((n, p) => n + p.length, 0)), o = new DataView(out.buffer); out.set(b.subarray(0, 64)); o.setUint32(4, 7, true); o.setUint32(8, 2, true); o.setUint32(12, 80, true); o.setUint16(16, Math.max(1, w >> first), true); o.setUint16(18, Math.max(1, h >> first), true); o.setUint16(24, 1, true); out[56] = count - first; o.setInt32(57, -1, true); out[61] = out[62] = 0; o.setUint16(63, 1, true)
  o.setUint16(72, w, true); o.setUint16(74, h, true); out[76] = 0x50; let p = 80; for (const q of parts) { out.set(q, p); p += q.length }
  return out
}
