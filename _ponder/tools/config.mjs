import { fileURLToPath } from 'url'

// An installed Garry's Mod, for its models, textures and sounds
export const GAME = process.env.GAME || 'C:/Program Files (x86)/Steam/steamapps/common/GarrysMod/garrysmod'
// Everything else comes from here, see tools/fetch.mjs
export const SOURCES = fileURLToPath(new URL('../.sources', import.meta.url))
const ALL = ['lua', 'materials', 'models', 'sound', 'resource']
// Repository, branch, folders
export const ADDONS = [
  ['ACF-Team/Ponder', 'dev', ALL],
  ['ACF-Team/CFW', 'main', ALL],
  ['ACF-Team/ACF-3', 'dev', ALL],
  ['ACF-Team/Primitive', 'main', ALL],
  ['ACF-Team/precision-alignment', 'main', ALL],
  ['ACF-Team/improved-clipping', 'master', ALL],
  ['ACF-Team/sprops', 'master', ['materials']],
  ['wiremod/wire', 'master', ['materials', 'models']]
]
export const STOCK = ['Facepunch/garrysmod', 'master', [...['includes', 'derma', 'vgui', 'skins', 'drive', 'matproxy', 'weapons', 'entities'].map(d => 'garrysmod/lua/' + d), 'garrysmod/gamemodes/sandbox', 'garrysmod/gamemodes/base', 'garrysmod/resource/localization/en']]
export const FONTS = ['Roboto-Regular', 'Roboto-Bold', 'Roboto-Black', 'Roboto-Italic']
// Names from a tool that isn't here, and one that's only added after storyboards read it
export const PHRASES = { 'tool.multi_parent.listname': 'Multi-Parent', 'tool.acfarmormesh.name': 'ACF Armor Mesh' }
