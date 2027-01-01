// node tools/pack.mjs [addon.,addon.] : writes dist/, what a web page needs to play the storyboards
import fs from 'fs'
import os from 'os'
import zlib from 'zlib'
import { createHash } from 'crypto'
import { build } from './build.mjs'
import { spawn } from 'child_process'
import { fileURLToPath } from 'url'
import { headless, PLAY, ENGINE, phrasesOf, soundScripts } from './headless.mjs'
import { mountGame } from './game.mjs'
import { FONTS } from './config.mjs'
import { translate } from '../src/glua.js'
import { writePack, trimVtf } from '../src/pack.js'

const [filter = '', part] = process.argv.slice(2), OUT = fileURLToPath(new URL('../dist/', import.meta.url)), BIG = 24 * 1024, JOBS = Math.min(12, os.availableParallelism()), t0 = Date.now()
if (part) { // Plays its share and prints what they used
  const { vm, mount, renderer, heard, exists } = await headless(); await vm.run(PLAY)
  const boot = [...mount.used], had = new Set(boot), boards = {}, all = vm.ctx.Boards().split('\n').filter(b => filter.split(',').some(f => b.startsWith(f)))
  await vm.run(`function BoardInfo(id) local s = Ponder.API.GetStoryboard(id) local c = Ponder.API.RegisteredAddonCategories[s.AddonName][s.CategoryName] local say = language.GetPhrase
   return table.concat({say(s.PlaybackName or s.MenuName or s.Name), say(s.Description or ""), say(c.Name), say(c.Description or ""), c.Order or 0, s.IndexOrder or 0, say(Ponder.API.RegisteredAddons[s.AddonName].Name)}, "\\1") end`)
  for (const [i, b] of all.entries()) {
    if (i % JOBS !== +part) continue
    mount.used.clear(); heard.clear(); vm.assets.vmts.clear(); vm.assets.models.clear(); vm.forgetModels(true); await vm.run('ForgetAssets()'); renderer.forget()
    const r = vm.ctx.Play(b, 1 / 10); boards[b] = { files: [...mount.used].filter(k => !had.has(k)), heard: [...heard], length: +/([\d.]+)s of story/.exec(r)[1], info: vm.ctx.BoardInfo(b).split('\x01'), bad: /finished, 0 errors/.test(r) ? '' : r }
  }
  if (part === '0') { mount.used.clear(); vm.assets.vmts.clear(); vm.assets.models.clear(); vm.forgetModels(true); await vm.run('ForgetAssets()'); renderer.forget(); await vm.run(`VisitIndex({${[...new Set(all.map(b => b.split('.')[0]))].map(a => `["${a}"] = true`).join(', ')}})`); boards.index = { files: [...mount.used].filter(k => !had.has(k)), heard: [], length: 0, info: ['Ponder'], bad: vm.ctx.ERRORCOUNT ? vm.report(3) : '' } }
  fs.writeFileSync(`${OUT}part-${part}.json`, JSON.stringify({ boot, exists: [...exists], boards })); process.exit(0)
}
fs.mkdirSync(OUT + 'files', { recursive: true }); fs.mkdirSync(OUT + 'boards', { recursive: true })
await Promise.all(Array.from({ length: JOBS }, (_, i) => new Promise((done, fail) => spawn(process.execPath, [process.argv[1], filter, String(i)], { stdio: 'inherit' }).on('close', c => c ? fail(new Error('part ' + i + ' failed')) : done()))))
const parts = Array.from({ length: JOBS }, (_, i) => { const f = `${OUT}part-${i}.json`, p = JSON.parse(fs.readFileSync(f, 'utf8')); fs.unlinkSync(f); return p }), boot = new Set(parts[0].boot), exists = new Set(parts.flatMap(p => p.exists)), used = new Map(Object.entries(Object.assign({}, ...parts.map(p => p.boards))).sort(([a], [b]) => a < b ? -1 : 1)), boards = [...used.keys()]
const bad = [...used.values()].filter(u => u.bad)
for (const u of bad) console.log('!! ' + u.bad)
if (bad.length) { console.log(bad.length + ' storyboards failed, nothing was packed'); process.exit(1) }
if (used.size < 2) { console.log('No storyboards were found'); process.exit(1) }
const mount = mountGame(), phrases = phrasesOf(mount), scripts = soundScripts(mount)
// What most of them need goes with the core
const count = new Map(); for (const u of used.values()) for (const k of u.files) count.set(k, (count.get(k) || 0) + 1)
const core = new Set(boot); for (const k of mount.files.keys()) if (k.startsWith('materials/ponder/')) core.add(k)
 for (const [k, n] of count) if (n > boards.length * 0.6) core.add(k)
const LUA = /\.lua$/, gzip = b => zlib.gzipSync(b, { level: 9 })
const bytes = k => { let b = mount.read(k); if (LUA.test(k)) return new TextEncoder().encode(translate(new TextDecoder().decode(b))); if (k.endsWith('.vtf')) b = trimVtf(b, 1024); return b }
const names = k => mount.files.get(k).name, sizes = {}, written = new Set()
const pack = (file, keys, extra) => {
  const small = [], big = []; let total = 0
  for (const k of [...keys].sort()) {
    if (!mount.files.has(k)) continue
    const b = bytes(k); if (b.length < BIG || LUA.test(k)) { small.push([names(k), b]); continue }
    const z = gzip(b), hash = createHash('sha1').update(z).digest('hex').slice(0, 16); big.push([names(k), hash, z.length]); total += z.length
    if (!written.has(hash)) { fs.writeFileSync(`${OUT}files/${hash}`, z); written.add(hash) }
  }
  const z = gzip(writePack(small, { ...extra, big })); fs.writeFileSync(OUT + file, z); sizes[file] = [z.length, total]; return z.length + total
}
const scriptsFor = h => Object.fromEntries([...h].filter(n => scripts[n]).map(n => [n, scripts[n]])), index = {}
// The game's file list is long, so only what was asked about is known to exist
pack('core.pack', core, { phrases, engine: ENGINE, addons: [...new Set(boards.filter(b => b !== 'index').map(b => b.split('.')[0]))], exists: [...exists].filter(k => !core.has(k)) })
for (const [b, u] of used) { const size = pack(`boards/${b}.pack`, [...u.files].filter(k => !core.has(k)), { scripts: scriptsFor(u.heard) }); const [name, description, category, about, place, order, addon = ''] = u.info; index[b] = { name, description, addon, category, about, length: u.length, size, place: [+place || 0, +order || 0] } }
// In the order Ponder's own lists have them
const order = Object.entries(index).sort(([, { addon: x, place: a, name: n }], [, { addon: y, place: b, name: m }]) => (x === y ? 0 : x < y ? -1 : 1) || b[0] - a[0] || b[1] - a[1] || (n < m ? -1 : 1)); for (const [, b] of order) delete b.place
fs.writeFileSync(OUT + 'index.json', JSON.stringify({ '': { core: sizes['core.pack'][0] + sizes['core.pack'][1] }, ...Object.fromEntries(order) }))
for (const f of fs.readdirSync(OUT + 'files')) if (!written.has(f)) fs.unlinkSync(OUT + 'files/' + f)
await build()
fs.copyFileSync(new URL('../node_modules/wasmoon-lua5.1/dist/liblua5.1.wasm', import.meta.url), OUT + 'lua.wasm')
fs.mkdirSync(OUT + 'fonts', { recursive: true }); for (const f of FONTS) fs.copyFileSync(new URL(`../fonts/${f}.ttf`, import.meta.url), `${OUT}fonts/${f}.ttf`)
const mb = n => (n / 1e6).toFixed(1) + ' MB'
console.log('core', mb(sizes['core.pack'][0]), '+', mb(sizes['core.pack'][1]), 'in big files'); for (const b in index) if (b) console.log(b.padEnd(48), mb(index[b].size))
console.log(written.size, 'big files,', mb([...written].reduce((n, f) => n + fs.statSync(OUT + 'files/' + f).size, 0)), 'in all;', ((Date.now() - t0) / 1000).toFixed(1), 's'); process.exit(0)
