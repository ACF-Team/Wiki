// <ponder-player board="acf.tankbasics.weapons" loop no-ui no-controls back></ponder-player>
import { Runtime } from './runtime.js'

const base = new URL('.', import.meta.url).href, runtime = new Runtime(base), index = fetch(new URL('index.json', base), { cache: 'no-cache' }).then(r => r.json()), hosts = new Set()
const ICON = { play: 'M8 5v14l11-7z', expand: 'M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z' }, svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>`
const STYLE = `:host{display:block;position:relative;aspect-ratio:16/9;background:#10141c;overflow:hidden;font:16px/1.3 Tahoma,Verdana,sans-serif;color:#e6eaf2;margin:1rem 0}
:host([hidden]){display:none} *{box-sizing:border-box} .stage,.cover{position:absolute;inset:0} canvas{width:100%;height:100%;object-fit:contain;display:block;touch-action:none}
.cover{border:0;padding:0;margin:0;width:100%;cursor:pointer;background:#10141c center/cover no-repeat;color:inherit;font:inherit;display:grid;place-items:center}
.cover .go{width:72px;height:72px;background:#141b28cc;display:grid;place-items:center}.cover:hover .go,.cover:focus-visible .go{background:#2b3a55ee}.go svg{width:44px;height:44px}.cover:disabled{cursor:progress}.cover:disabled>*{display:none}
svg{fill:currentColor}.name{position:absolute;left:0;bottom:0;padding:8px 12px;background:#141b28cc;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar{position:absolute;left:0;right:0;bottom:0;height:4px;background:#6ea0ff;transform-origin:left;transform:scaleX(0);transition:transform .2s}
.tools{position:absolute;right:0;bottom:0;display:flex;gap:4px;opacity:0;transition:opacity .15s}:host(:hover) .tools,.tools:focus-within{opacity:1}.tools button{width:36px;height:36px;padding:6px;border:0;background:#141b28cc;color:inherit;cursor:pointer}.tools button:hover{background:#2b3a55ee}
@media (hover:none){.tools{opacity:1}} [hidden],:host([no-ui]) .name:not(.failed),:host([no-ui][no-controls]) .tools{display:none!important} :host(.big){position:fixed;inset:0;z-index:9999;aspect-ratio:auto;margin:0}`

class PonderPlayer extends HTMLElement {
  static observedAttributes = ['board']
  connectedCallback() {
    hosts.add(this); if (this.shadowRoot) return
    const r = this.attachShadow({ mode: 'open' }); r.innerHTML = `<style>${STYLE}</style><div class="stage"></div><button class="cover"><span class="go">${svg('play')}</span><span class="name"></span></button><div class="tools" hidden><button data-do="expand" title="Expand" aria-label="Expand">${svg('expand')}</button></div><div class="bar" hidden></div>`
    for (const k of ['stage', 'cover', 'tools', 'bar', 'name']) this[k] = r.querySelector('.' + k)
    this.cover.onclick = () => this.play(); r.querySelector('[data-do=expand]').onclick = () => this.expand(); this.describe(); if (this.options.autoplay) this.play()
    new IntersectionObserver(([e]) => { if (runtime.active === this) runtime.visible = e.isIntersecting }).observe(this)
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) this.classList.remove('big') })
  }
  attributeChangedCallback() { if (this.shadowRoot) this.describe() }
  get board() { return this.getAttribute('board') || 'index' }
  get options() { const on = k => this.hasAttribute(k) && this.getAttribute(k) !== 'false'; return { loop: on('loop'), noUi: on('no-ui'), noControls: on('no-controls'), back: on('back'), autoplay: on('autoplay'), addon: this.getAttribute('addon') || undefined } }
  get still() { const { addon } = this.options; return this.board === 'index' && addon ? 'index.' + addon : this.board }
  async describe() { const b = (await index)[this.board]; this.name.textContent = b ? b.name : 'Ponder'; this.cover.setAttribute('aria-label', this.name.textContent); this.cover.style.backgroundImage = `url("${new URL(`posters/${this.still}.webp`, base)}")` }
  progress(p) { this.bar.hidden = p >= 1; this.bar.style.transform = `scaleX(${p})` }
  async play(board = this.board) {
    this.progress(0.03); this.cover.disabled = true
    try { if (await runtime.open(board, this)) { this.cover.hidden = true; this.tools.hidden = false } } catch (e) { console.error(e); this.name.textContent = 'Failed to load'; this.name.classList.add('failed'); this.cover.hidden = false } finally { this.progress(1); this.cover.disabled = false }
  }
  released() { if (document.fullscreenElement === this) document.exitFullscreen(); this.cover.hidden = false; this.tools.hidden = true; this.classList.remove('big') }
  expand() { if (document.fullscreenElement) return document.exitFullscreen(); if (this.requestFullscreen) this.requestFullscreen().catch(() => this.classList.toggle('big')); else this.classList.toggle('big') }
  disconnectedCallback() { hosts.delete(this); if (runtime.active === this) runtime.close() }
}
customElements.define('ponder-player', PonderPlayer)
window.ponder = { runtime, index }
