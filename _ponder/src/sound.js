// Sound files and soundscript entries
export class Sounds {
  constructor(assets, scripts = {}) { this.assets = assets; this.scripts = scripts; this.live = new Map(); this.next = 1; this.buffers = new Map(); this.muted = false }
  path(name) {
    const s = this.scripts[name.toLowerCase()], wave = s ? s.wave[Math.floor(Math.random() * s.wave.length)] : name
    return 'sound/' + wave.replace(/^[)(*#@<>^!?~+]+/, '').replace(/\\/g, '/').toLowerCase()
  }
  // Before any sound plays, decoding takes a moment
  async load(names) {
    this.ctx ||= new AudioContext({ latencyHint: 'interactive' }); this.out ||= new GainNode(this.ctx); this.out.connect(this.ctx.destination); this.out.gain.value = this.muted ? 0 : 0.6
    await Promise.all(names.map(async n => { if (this.buffers.has(n)) return; const b = this.assets.read(n); if (!b) return; try { this.buffers.set(n, await this.ctx.decodeAudioData(b.slice().buffer)) } catch { this.buffers.set(n, null) } }))
  }
  // Browsers keep sound off until the page is clicked, and would play what was started before then all at once
  wake() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume() }
  mute(b) { this.muted = b; if (this.out) this.out.gain.value = b ? 0 : 0.6 }
  duration(name) { const b = this.buffers.get(this.path(name)); return b ? b.duration : 1 }
  play(name, volume, pitch) {
    const b = this.buffers.get(this.path(name)); if (!b || !this.ctx || this.ctx.state !== 'running') return 0
    const s = this.scripts[name.toLowerCase()], src = new AudioBufferSourceNode(this.ctx, { buffer: b, playbackRate: pitch / 100 }), gain = new GainNode(this.ctx, { gain: volume * (s ? s.volume : 1) }), id = this.next++
    src.connect(gain).connect(this.out); src.onended = () => this.live.delete(id); src.start(); this.live.set(id, { src, gain }); return id
  }
  stop(id) { const l = this.live.get(id); if (l) { l.src.stop(); this.live.delete(id) } }
  volume(id, v) { const l = this.live.get(id); if (l) l.gain.gain.value = v }
  stopAll() { for (const id of [...this.live.keys()]) this.stop(id) }
}
