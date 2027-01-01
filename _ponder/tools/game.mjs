import fs from 'fs'
import { Mount } from './mount.mjs'
import { GAME, SOURCES, ADDONS, STOCK } from './config.mjs'

export function mountGame() {
  const m = new Mount(), stock = `${SOURCES}/${STOCK[0].split('/')[1]}/garrysmod`, vpks = d => fs.readdirSync(d).filter(f => f.endsWith('_dir.vpk')).forEach(f => m.vpk(`${d}/${f}`))
  if (!fs.existsSync(stock)) throw new Error('Run node tools/fetch.mjs first')
  if (!fs.existsSync(GAME + '/garrysmod_dir.vpk')) throw new Error(`No Garry's Mod in ${GAME}, set GAME to its garrysmod folder`)
  for (const [repo, , folders] of ADDONS) for (const d of folders) m.folder(`${SOURCES}/${repo.split('/')[1]}/${d}`, d)
  for (const d of fs.readdirSync(stock + '/lua')) m.folder(`${stock}/lua/${d}`, 'lua/' + d)
  for (const d of ['sandbox', 'base']) m.folder(`${stock}/gamemodes/${d}`, 'gamemodes/' + d)
  for (const d of ['weapons', 'entities']) m.folder(`${stock}/gamemodes/sandbox/entities/${d}`, 'lua/' + d)
  m.folder(`${stock}/resource`, 'resource')
  vpks(GAME); vpks(GAME + '/../sourceengine')
  return m
}
