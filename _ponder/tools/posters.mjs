// node tools/posters.mjs : a still of every packed storyboard, drawn by Chrome, for before they're played
import fs from 'fs'
import puppeteer from 'puppeteer-core'
import { serve } from './serve.mjs'

const CHROME = process.env.CHROME || ['/usr/bin/google-chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(f => fs.existsSync(f)), DIST = new URL('../dist/', import.meta.url), PORT = 8124
const boards = Object.entries(JSON.parse(fs.readFileSync(new URL('index.json', DIST)))).filter(([, b]) => b.category).map(([id]) => id)
fs.mkdirSync(new URL('posters', DIST), { recursive: true })
const server = await serve(PORT), browser = await puppeteer.launch({ executablePath: CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage(); page.setDefaultTimeout(120000); await page.goto(`http://127.0.0.1:${PORT}/dist/embed.html?no-ui&no-controls`); await page.waitForFunction(() => window.ponder)
const save = (id, url) => fs.writeFileSync(new URL(`posters/${id}.webp`, DIST), Buffer.from(url.split(',')[1], 'base64'))
await page.evaluate(() => { window.still = () => { const c = document.createElement('canvas'); c.width = 960; c.height = 540; c.getContext('2d').drawImage(window.ponder.runtime.canvas, 0, 0, 960, 540); return c.toDataURL('image/webp', 0.8) } })
for (const id of boards) {
  save(id, await page.evaluate(async id => {
    const { runtime } = window.ponder; await runtime.open(id, document.querySelector('ponder-player')); runtime.visible = false
    // The middle of a chapter past halfway, by then there's something to see
    await runtime.vm.run('function Still() local pb = Playback() pb:SeekChapter(math.ceil(#pb.Storyboard.Chapters * 0.6)) return pb:GetChapterLength() / 2 end')
    const time = runtime.vm.ctx.Still(); for (let i = 0; i < 12; i++) runtime.step(time / 12)
    return window.still()
  }, id))
}
// The menus, of all addons and of each
const addons = [...new Set(boards.map(b => b.split('.')[0]))]
for (const addon of ['', ...addons]) save(addon ? 'index.' + addon : 'index', await page.evaluate(async addon => {
  const { runtime } = window.ponder, player = document.querySelector('ponder-player'); player.setAttribute('addon', addon); await runtime.open('index', player); runtime.visible = false
  for (let i = 0; i < 12; i++) runtime.step(0.1)
  return window.still()
}, addon))
console.log(boards.length + addons.length + 1, 'posters'); await browser.close(); server.close(); process.exit(0)
