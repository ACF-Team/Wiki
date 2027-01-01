// node tools/build.mjs : only the player, when no Lua changed
import fs from 'fs'
import { fileURLToPath } from 'url'
import * as esbuild from 'esbuild'
const at = p => fileURLToPath(new URL('../' + p, import.meta.url))
export async function build() {
  fs.copyFileSync(at('web/embed.html'), at('dist/embed.html'))
  await esbuild.build({ entryPoints: [at('src/main.js')], bundle: true, format: 'esm', minify: true, outfile: at('dist/ponder.js'), platform: 'browser', external: ['fs', 'path', 'module', 'url', 'node:*'], logLevel: 'error' })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await build()
