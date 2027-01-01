// A VM in Node that plays storyboards without drawing, and knows every file they touched
import fs from 'fs'
import { VM } from '../src/vm.js'
import { Assets } from '../src/assets.js'
import { NullRenderer } from '../src/null.js'
import { Sounds } from '../src/sound.js'
import { parseKeyValues } from '../src/formats.js'
import { mountGame } from './game.mjs'
import { PHRASES } from './config.mjs'

export const ENGINE = Object.fromEntries(fs.readdirSync(new URL('../engine', import.meta.url)).sort().map(f => [f, fs.readFileSync(new URL('../engine/' + f, import.meta.url), 'utf8')]))
const utf8 = new TextDecoder()

export function phrasesOf(mount, lang = 'en') {
  const out = {}, re = new RegExp(`^resource/localization/${lang}/[^/]+\\.properties$`)
  for (const k of mount.files.keys()) if (re.test(k)) for (const l of utf8.decode(mount.read(k)).split(/\r?\n/)) { const m = /^\s*([^#=\s][^=]*?)\s*=(.*)$/.exec(l); if (m) out[m[1].toLowerCase()] = m[2].replace(/\\n/g, '\n').replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) }
  return Object.assign(out, PHRASES)
}
export function soundScripts(mount) {
  const out = {}
  for (const k of mount.files.keys()) if (/^scripts\/(sounds\/)?[^/]*sounds[^/]*\.txt$/.test(k) && !/soundscapes|manifest/.test(k)) {
    const kv = parseKeyValues(utf8.decode(mount.read(k)), true)
    for (const n in kv) { const e = kv[n]; if (typeof e !== 'object') continue; const wave = e.rndwave ? Object.values(e.rndwave) : e.wave ? [e.wave] : []; const v = parseFloat(e.volume); if (wave.length) out[n] = { wave, volume: Number.isNaN(v) ? 1 : v } }
  }
  return out
}

export async function headless() {
  const mount = mountGame(), phrases = phrasesOf(mount), scripts = soundScripts(mount), exists = new Set(); mount.used.clear()
  const files = { names: () => [...mount.files].map(([k, v]) => [k, v.name]), has: p => { const h = mount.files.has(p); if (h) exists.add(p); return h }, read: p => mount.read(p) }
  const assets = new Assets(mount.read), renderer = new NullRenderer(assets), sounds = new Sounds(assets, scripts), heard = new Set()
  sounds.play = n => { heard.add(n.toLowerCase()); mount.read(sounds.path(n)); return 0 }; sounds.duration = n => { sounds.play(n); return 1 }
  const vm = await VM.create({ files, phrases, engine: ENGINE, assets, renderer, sound: sounds })
  vm.def('__touch', 's', n => { mount.read(assets.texturePath(n)) }); vm.def('__haspack', 's', () => true); vm.def('__needpack', 's', () => {}); vm.def('__closed', '', () => {}); await vm.run('LoadAddons() HookPonder()')
  return { vm, mount, assets, renderer, phrases, scripts, heard, exists }
}

export const PLAY = `
function VisitIndex(only) EmbedStoryboard("index") StepFrame(0.1) local ui = Ponder.UIWindow for a in pairs(Ponder.API.RegisteredAddons) do if not only or only[a] then ui:LoadAddonIndex(a) StepFrame(0.1) for c in pairs(Ponder.API.RegisteredAddonCategories[a] or {}) do ui:LoadAddonCategoriesIndex(a, c) StepFrame(0.1) end end end CloseStoryboard() end
function Play(id, step) local e0 = ERRORCOUNT OpenStoryboard(id) local ui = Ponder.UIWindow local pb = Playback() if not pb then return "no playback" end
 local f, c0 = 0, os.clock() while not pb.Complete and f < 60000 do local t1 = os.clock() debug.sethook(function() if os.clock() - t1 > 5 then t1 = os.clock() error("frame took over 5 s", 2) end end, "", 1000000) StepFrame(step) debug.sethook() f = f + 1 if ERRORCOUNT - e0 > 40 then break end end local c = os.clock() - c0 ui:Remove() StepFrame(step)
 return string.format("%-45s %6.1fs of story, %5d frames, %5.2f ms/frame, %s, %d errors", id, pb.Length, f, c / f * 1000, pb.Complete and "finished" or "STOPPED", ERRORCOUNT - e0) end`
