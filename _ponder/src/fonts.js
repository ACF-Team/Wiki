// Text like GDI draws it: whole pixel advances, and a font's size is its line height
const ALIAS = { 'roboto bk': ['Roboto', 900], 'roboto lt': ['Roboto', 300], 'roboto th': ['Roboto', 100], 'dejavu sans': ['DejaVu Sans', 400], 'marlett': ['Marlett', 400] }
const SIZE = 2048

export class Fonts {
  constructor(make = () => document.createElement('canvas')) {
    this.fonts = new Map(); this.canvas = make(); this.canvas.width = this.canvas.height = SIZE
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true }); this.x = this.y = this.row = 0; this.fresh = []; this.reset = 0
    this.probe = make().getContext('2d'); this.define('dermadefault', 'Tahoma', 13, 500)
  }

  define(name, family, size, weight, italic, outline, shadow) {
    const alias = ALIAS[family.toLowerCase()], w = alias && alias[1] !== 400 ? alias[1] : weight >= 600 ? 'bold' : 'normal'
    const css = px => `${italic ? 'italic ' : ''}${w} ${px}px "${alias ? alias[0] : family}", Tahoma, Verdana, "DejaVu Sans", sans-serif`
    size = Math.max(4, Math.min(255, Math.round(size)))
    this.probe.font = css(100); const m = this.probe.measureText('Hg'), tall = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent
    const px = size * 100 / tall
    this.fonts.set(name, { css: css(px), size, ascent: Math.round(px * m.fontBoundingBoxAscent / 100), outline, shadow, glyphs: new Map(), pad: outline ? 1 : 0 })
  }

  font(name) { return this.fonts.get(name) || this.fonts.get('dermadefault') }

  glyph(f, ch) {
    let g = f.glyphs.get(ch); if (g) return g
    const c = this.ctx; c.font = f.css
    const m = c.measureText(ch), left = Math.ceil(Math.max(0, m.actualBoundingBoxLeft)) + 1 + f.pad, w = left + Math.ceil(m.actualBoundingBoxRight) + 2 + f.pad, h = f.size + 4
    g = { advance: Math.round(m.width) + f.pad * 2, left, w: m.width && ch.trim() ? w : 0, h, x: 0, y: 0 }
    if (g.w) {
      if (this.x + w > SIZE) { this.x = 0; this.y += this.row; this.row = 0 }
      if (this.y + h > SIZE) { // Full, start over
        c.clearRect(0, 0, SIZE, SIZE); this.x = this.y = this.row = 0; this.reset++
        for (const o of this.fonts.values()) o.glyphs.clear()
      }
      g.x = this.x; g.y = this.y; this.x += w + 1; this.row = Math.max(this.row, h + 1)
      c.textBaseline = 'alphabetic'; c.fillStyle = '#fff'
      if (f.outline) { c.strokeStyle = '#000'; c.lineWidth = 2; c.lineJoin = 'round'; c.strokeText(ch, g.x + left, g.y + f.ascent + 2) }
      c.fillText(ch, g.x + left, g.y + f.ascent + 2); this.fresh.push(g)
    }
    f.glyphs.set(ch, g); return g
  }

  size(name, str) { const f = this.font(name); let w = 0; for (const ch of str) w += this.glyph(f, ch).advance; return [w, f.size] }
}
Fonts.SIZE = SIZE
