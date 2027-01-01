// node tools/fetch.mjs : shallow clones of the addons and the stock Lua, or updates them
import fs from 'fs'
import { execFileSync } from 'child_process'
import { ADDONS, STOCK, SOURCES } from './config.mjs'

const git = (...a) => execFileSync('git', a, { stdio: 'inherit' })
for (const [repo, branch, folders] of [...ADDONS, STOCK]) {
  const to = `${SOURCES}/${repo.split('/')[1]}`
  console.log(repo, branch)
  if (!fs.existsSync(to + '/.git')) git('clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout', '--branch', branch, `https://github.com/${repo}.git`, to)
  else git('-C', to, 'pull', '-q', '--depth', '1', '--rebase')
  git('-C', to, 'sparse-checkout', 'set', '--no-cone', ...folders.map(f => `/${f}/`))
  git('-C', to, 'checkout', '-q')
}
