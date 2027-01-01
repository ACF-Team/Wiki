// Lua, the native functions it calls, and the files it can see. Runs in a browser and in Node
import { Lua } from 'wasmoon-lua5.1'
import { translate } from './glua.js'

const utf8 = new TextDecoder()

export class VM {
  // env: files (Map of path to bytes, or anything with has/read/keys), phrases, engine ({name: source}), assets, renderer
  static async create(env) { const vm = new VM(); await vm.boot(env); return vm }

  def(name, sig, fn) {
    const { m, L0 } = this, self = this, n = sig.length, args = new Array(n)
    const read = { n: m._lua_tonumber, b: (L, i) => m._lua_toboolean(L, i) !== 0, s: (L, i) => { const p = m._lua_tolstring(L, i, 0); return p ? m.UTF8ToString(p) : '' } }
    const readers = [...sig].map(c => read[c])
    const push = (L, v) => { if (typeof v === 'number') m._lua_pushnumber(L, v); else if (typeof v === 'boolean') m._lua_pushboolean(L, v ? 1 : 0); else if (typeof v === 'string') { const p = m.stringToNewUTF8(v); m._lua_pushlstring(L, p, m.lengthBytesUTF8(v)); m._free(p) } else if (v instanceof Uint8Array) { const p = m._malloc(v.length || 1); new Uint8Array(m.HEAPU32.buffer).set(v, p); m._lua_pushlstring(L, p, v.length); m._free(p) } else m._lua_pushnil(L) }
    const all = n > 0 && sig[0] === '*'
    const ptr = m.addFunction(L => {
      try {
        let r
        if (all) { const c = m._lua_gettop(L), a = new Array(c); for (let i = 0; i < c; i++) a[i] = m._lua_tonumber(L, i + 1); r = fn(...a) }
        else { for (let i = 0; i < n; i++) args[i] = readers[i](L, i + 1); r = fn(...args) }
        if (r === undefined) return 0
        if (Array.isArray(r)) { for (const v of r) push(L, v); return r.length }
        push(L, r); return 1
      } catch (e) { if (self.errors.length < 50) self.errors.push(name + ': ' + (e.stack || e)); return 0 }
    }, 'ii')
    this.api.lua_pushcclosure(L0, ptr, 0); const s = m.stringToNewUTF8(name); m._lua_setfield(L0, -10002, s); m._free(s)
  }

  async boot({ files, phrases = {}, engine, assets, renderer, sound, wasm, before }) {
    this.errors = []; const lua = this.lua = await Lua.create(wasm ? { customWasmUri: wasm } : undefined)
    this.api = lua.luaApi; this.m = this.api.module; this.L0 = lua.global.address; this.files = files; this.assets = assets; this.phrases = phrases
    const def = this.def.bind(this), R = renderer, A = assets
    // The Lua path is a folder of the same tree, @game/ is its root
    const norm = p => { p = p.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\//, '').toLowerCase(); while (/[^/]+\/\.\.\//.test(p)) p = p.replace(/[^/]+\/\.\.\//, ''); return p.startsWith('@game/') ? p.slice(6) : 'lua/' + p }
    const dirs = new Map()
    for (const [k, name] of files.names()) { let p = k, n = name, t = 'f'; for (;;) { const i = p.lastIndexOf('/'), d = i < 0 ? '' : p.slice(0, i), leaf = n.slice(n.lastIndexOf('/') + 1); let set = dirs.get(d); const fresh = !set; if (fresh) dirs.set(d, set = new Map()); if (!set.has(leaf.toLowerCase())) set.set(leaf.toLowerCase(), t + ':' + leaf); if (!fresh || !d) break; p = d; n = n.slice(0, n.lastIndexOf('/')); t = 'd' } }
    const isLua = p => p.endsWith('.lua')
    def('__exists', 's', p => files.has(norm(p))); def('__isdir', 's', p => dirs.has(norm(p).replace(/\/$/, '')))
    def('__read', 's', p => { p = norm(p); const b = files.read(p); return b && (files.translated ? b : translate(utf8.decode(b))) }); def('__raw', 's', p => files.read(norm(p))); def('__translate', 's', translate)
    def('__find', 's', p => { p = norm(p); const i = p.lastIndexOf('/'), d = dirs.get(i < 0 ? '' : p.slice(0, i)); if (!d) return ''; const re = new RegExp('^' + p.slice(i + 1).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'); return [...d].filter(([k]) => re.test(k)).sort((a, b) => a[0] < b[0] ? -1 : 1).map(x => x[1] + '\n').join('') })
    def('__phrases', '', () => Object.entries(phrases).map(([k, v]) => k + '\x01' + v + '\x02').join(''))
    def('__jsonstr', 's', s => JSON.stringify(s)); def('__openurl', 's', u => { if (/^https?:/.test(u) && typeof window !== 'undefined') window.open(u, '_blank', 'noopener') })
    def('__json2lua', 's', s => { const q = v => v === null ? 'nil' : typeof v === 'string' ? JSON.stringify(v).replace(/\\u([0-9a-f]{4})/g, (_, h) => '\\' + String(parseInt(h, 16)).padStart(3, '0')) : Array.isArray(v) ? '{' + v.map(q).join(',') + '}' : typeof v === 'object' ? '{' + Object.entries(v).map(([k, x]) => '[' + (/^-?\d+(\.\d+)?$/.test(k) ? k : q(k)) + ']=' + q(x)).join(',') + '}' : String(v); try { return q(JSON.parse(s)) } catch { return 'nil' } })
    const I = { band: (a, b) => a & b, bor: (a, b) => a | b, bxor: (a, b) => a ^ b, lshift: (a, b) => a << b, rshift: (a, b) => (a >>> b) | 0, arshift: (a, b) => a >> b, rol: (a, b) => (a << b) | (a >>> (32 - b)), ror: (a, b) => (a >>> b) | (a << (32 - b)), bnot: a => ~a, tobit: a => a | 0, bswap: a => ((a & 255) << 24) | ((a & 65280) << 8) | ((a >> 8) & 65280) | (a >>> 24) }
    for (const k of ['band', 'bor', 'bxor']) def('__bit_' + k, '*', (...a) => a.reduce(I[k])); for (const k of ['lshift', 'rshift', 'arshift', 'rol', 'ror']) def('__bit_' + k, 'nn', I[k]); for (const k of ['bnot', 'tobit', 'bswap']) def('__bit_' + k, 'n', I[k])

    // Assets
    const models = [null], ids = new Map(); this.models = models
    def('__vmt', 's', n => { const v = A.vmt(n); return v ? [v.shader + '\x01' + Object.entries(v.kv).map(([k, x]) => '\x02' + k + '\x01' + x).join('')] : undefined })
    def('__texsize', 's', n => A.textureSize(n) || undefined); def('__texload', 'sn', (n, f) => R.loadTexture(n, f)); def('__texrt', 'snn', (n, w, h) => R.renderTarget(n, w, h)); def('__pixel', 'nnn', (i, x, y) => R.pixel(i, x, y))
    def('__model', 's', n => { n = n.toLowerCase(); if (!ids.has(n)) { const m = A.model(n); ids.set(n, m ? models.push(m) - 1 : 0) } return ids.get(n) }); this.forgetModels = all => { for (const [k, v] of ids) if (all || !v || models[v].name !== k) ids.delete(k) }; def('__hasmodel', 's', n => A.exists(n))
    def('__bounds', 'n', i => { const m = models[i]; return m ? [...m.hullMin, ...m.hullMax] : [0, 0, 0, 0, 0, 0] }); def('__renderbounds', 'n', i => { const m = models[i]; if (!m) return [0, 0, 0, 0, 0, 0]; const v = m.viewMin.some((x, k) => x !== m.viewMax[k]); return v ? [...m.viewMin, ...m.viewMax] : [...m.hullMin, ...m.hullMax] })
    def('__sequence', 'ns', (i, n) => models[i] ? models[i].findSequence(n) : -1); def('__seqdur', 'nn', (i, s) => models[i] ? models[i].duration(s) : 0); def('__seqname', 'nn', (i, s) => models[i]?.allSequences()[s]?.seq.name || ''); def('__seqcount', 'n', i => models[i]?.allSequences().length || 0)
    def('__modelinfo', 'n', i => { const m = models[i]; return m ? [m.skins.length, m.bones.length, m.parts.length] : [0, 0, 0] }); def('__modelmats', 'n', i => { const m = models[i]; return m ? m.materials.map((_, k) => A.materialOf(m, { material: k }, 0)).join('\n') : '' })
    def('__bodycount', 'nn', (i, p) => models[i]?.parts[p]?.models.length || 0)
    def('__hullcount', 'n', i => models[i]?.hulls.length || 0); def('__hullsize', 'nn', (i, h) => (models[i]?.hulls[h]?.length || 0) / 3); def('__hullvert', 'nnn', (i, h, v) => { const q = models[i].hulls[h], o = v * 3; return [q[o], q[o + 1], q[o + 2]] })
    def('__trianglesbegin', 'nn', (i, lod) => { const m = models[i]; this.tris = m ? m.parts.flatMap(p => p.models[0] || []).map(ms => ({ ms, mat: A.materialOf(m, ms, 0) })) : []; return this.tris.length }); def('__trianglesmat', 'n', i => [this.tris[i].mat, this.tris[i].ms.idx.length]); def('__trianglesvert', 'nn', (i, k) => { const { ms } = this.tris[i], v = ms.idx[k]; return [ms.pos[v * 3], ms.pos[v * 3 + 1], ms.pos[v * 3 + 2], ms.nrm[v * 3], ms.nrm[v * 3 + 1], ms.nrm[v * 3 + 2], ms.uv[v * 2], ms.uv[v * 2 + 1]] })

    // Materials
    def('m_named', 's', n => R.named(n)); def('m_new', 's', s => R.newMaterial(s)); def('m_num', 'nsn', (i, k, v) => R.set(i, k, v)); def('m_str', 'nss', (i, k, v) => R.set(i, k, v)); def('m_tex', 'nsn', (i, k, t) => R.setTexture(i, k, t)); def('m_vec', 'nsnnn', (i, k, x, y, z) => R.set(i, k, [x, y, z])); def('m_del', 'ns', (i, k) => R.set(i, k, undefined))

    // Drawing
    def('g_begin', '', () => R.begin()); def('g_finish', '', () => R.finish()); def('g_camera', '*', (...a) => R.camera(...a)); def('g_camera2d', '', () => R.camera2d()); def('g_matrix', '*', (...a) => R.modelMatrix(...a))
    def('g_clip', 'nnnn', (a, b, c, d) => R.clip(a, b, c, d)); def('g_noclip', 'b', b => R.noclip(b)); def('g_scissor', 'nnnnb', (a, b, c, d, e) => R.scissor(a, b, c, d, e))
    def('g_rect', 'nnnnnnnn', (...a) => R.rect(...a)); def('g_texrect', 'nnnnnnnnnnnnnn', (...a) => R.texRect(...a)); def('g_line2d', 'nnnnnnnn', (...a) => R.line2d(...a)); def('g_text', 'ssnnnnnn', (...a) => R.text(...a))
    def('g_vert', 'nnnnnnnnn', (...a) => R.vert(...a)); def('g_prims', 'nnb', (a, b, c) => R.prims(a, b, c)); def('g_beam', 'nnnnnnnnnnnnnnnnnnn', (id, ax, ay, az, bx, by, bz, w0, w1, u0, u1, r, g, b, a, R1, G1, B1, A1) => R.strip(id, [ax, ay, az], [bx, by, bz], w0, w1, u0, u1, [r, g, b, a], [R1, G1, B1, A1]))
    let subs = null; def('g_sub', 'nn', (i, m) => { (subs ||= {})[i] = m }); def('g_drawmodel', '*', (id, r, g, b, a, over, skin, seq, cyc, body, ...m) => { R.drawModel(models[id], m, [r, g, b, a], over, skin, seq, cyc, body, subs); subs = null }); def('g_icon', 'nnnnnn', (i, x, y, w, h, a) => R.icon(models[i], x, y, w, h, a))
    def('g_newmesh', '', () => R.newMesh()); def('g_meshvert', 'nnnnnnnnnnnnn', (...a) => R.meshVert(...a)); def('g_drawmesh', '*', (mat, id, ...m) => R.drawMesh(mat, id, m)); def('g_freemesh', 'n', i => R.freeMesh(i))
    def('g_fullbright', 'b', b => R.setState('fullbright', b)); def('g_light', '*', (...a) => R.setState('modelLight', a.length ? a : null)); def('g_ignorez', 'b', b => R.setState('forceZ', b)); def('g_nowrite', 'b', b => R.setState('noWrite', b)); def('g_depthwrite', 'n', n => R.setState('depthWrite', n < 0 ? null : n > 0)); def('g_stencil', 'sn', (k, v) => R.stencil(k, k === 'enable' ? v !== 0 : v))
    def('g_clear', 'nnnnbb', (...a) => R.clear(...a)); def('g_target', 'n', t => R.setTarget(t)); def('g_copyrt', 'n', t => R.copyTarget(t)); def('g_screenquad', 'n', m => R.screenQuad(m)); def('g_pushclip', 'nnnn', (...a) => R.pushClip(...a)); def('g_popclip', '', () => R.popClip()); def('g_clipenable', 'b', b => R.setState('clipOn', b))
    def('__font', 'ssnnbbb', (...a) => R.fonts.define(...a)); def('__textsize', 'ss', (f, s) => R.fonts.size(f, s))
    const S = sound || { play: () => 0, stop() {}, volume() {}, duration: () => 1 }; def('__sndplay', 'snn', (s, v, p) => S.play(s, v, p)); def('__sndstop', 'n', i => S.stop(i)); def('__sndvol', 'nn', (i, v) => S.volume(i, v)); def('__snddur', 's', s => S.duration(s))

    if (before) await lua.doString(before)
    for (const f of Object.keys(engine).sort()) await lua.doString(engine[f]).catch(e => { throw new Error(f + ': ' + e.message) })
    await lua.doString(TOOLS)
  }
  run(src) { return this.lua.doString(src) }
  get ctx() { return this.lua.ctx }
  report(n = 10) { return [...new Set(this.errors)].slice(0, n).join('\n') + '\n' + this.ctx.Dump(n) }
}

const TOOLS = `
function Dump(n) local l = {} for k, v in pairs(ERRORS) do l[#l + 1] = {k, v} end table.sort(l, function(a, b) return a[2].order < b[2].order end) local s = #l .. " distinct Lua errors\\n" for i = 1, math.min(n, #l) do s = s .. "x" .. l[i][2].n .. " " .. l[i][2].tb:gsub("\\n%s*%[C%][^\\n]*", ""):sub(1, 900) .. "\\n" end return s end
function DumpMissing() local l = {} for k, v in pairs(MISSING) do l[#l + 1] = k .. "(" .. v .. ")" end table.sort(l) return table.concat(l, " ") end
function Boards() local l = {} for k in pairs(Ponder.API.RegisteredStoryboards) do l[#l + 1] = k end table.sort(l) return table.concat(l, "\\n") end
function OpenStoryboard(id) if IsValid(Ponder.UIWindow) then Ponder.UIWindow:Remove() end local ui = vgui.Create("Ponder.UI") Ponder.UIWindow = ui ui:LoadStoryboard(id) end
function CursorName() local p = vgui.GetHoveredPanel() local c = p and p:GetCursor() return ({hand = "pointer", sizewe = "ew-resize", sizens = "ns-resize", beam = "text", no = "not-allowed", sizeall = "move", blank = "none"})[c] or "default" end
function Playback() local ui = Ponder.UIWindow return IsValid(ui) and IsValid(ui.MainPanel) and ui.MainPanel.Playback or nil end
function StoryTime() local p = Playback() if p then return p.Time end return 0 end
function StoryLength() local p = Playback() if p then return p.Length end return 0 end
function StoryDone() local p = Playback() return not p or p.Complete end
`
