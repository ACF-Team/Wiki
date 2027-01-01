// GLua -> Lua 5.1 source translation. Line numbers are preserved.
const KW = new Set(['and','break','do','else','elseif','end','false','for','function','if','in','local','nil','not','or','repeat','return','then','true','until','while'])
const isW = c => /[A-Za-z0-9_\u0080-\uffff]/.test(c)

export function lex(s) {
  const out = []; let i = 0; const n = s.length
  const push = (t, v) => out.push({ t, v })
  const nl = str => '\n'.repeat((str.match(/\n/g) || []).length)
  const longEnd = p => { const m = /^\[(=*)\[/.exec(s.slice(p, p + 64)); if (!m) return -1; const e = s.indexOf(']' + m[1] + ']', p + m[0].length); return e < 0 ? n : e + m[1].length + 2 }
  while (i < n) {
    const c = s[i], d = s[i + 1]
    if (/\s/.test(c)) { let j = i + 1; while (j < n && /\s/.test(s[j])) j++; push('ws', s.slice(i, j)); i = j; continue }
    if (c === '-' && d === '-') { let e = s[i + 2] === '[' ? longEnd(i + 2) : -1; if (e < 0) { e = s.indexOf('\n', i); if (e < 0) e = n } push('ws', ' ' + nl(s.slice(i, e))); i = e; continue }
    if (c === '/' && d === '/') { let e = s.indexOf('\n', i); if (e < 0) e = n; push('ws', ' '); i = e; continue }
    if (c === '/' && d === '*') { let e = s.indexOf('*/', i + 2); e = e < 0 ? n : e + 2; push('ws', ' ' + nl(s.slice(i, e))); i = e; continue }
    if (c === '[' && (d === '[' || d === '=')) { const e = longEnd(i); if (e > 0) { push('str', s.slice(i, e)); i = e; continue } }
    if (c === '"' || c === "'") {
      let j = i + 1, v = c
      while (j < n && s[j] !== c) {
        if (s[j] === '\\') {
          if (s[j + 1] === 'x') { v += '\\' + String(parseInt(s.substr(j + 2, 2), 16)).padStart(3, '0'); j += 4; continue }
          if (s[j + 1] === 'z') { j += 2; while (/\s/.test(s[j])) j++; continue }
          if (s[j + 1] === '\r' && s[j + 2] === '\n') { v += '\\\n'; j += 3; continue }
          v += s[j] + s[j + 1]; j += 2; continue
        }
        v += s[j++]
      }
      push('str', v + c); i = j + 1; continue
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(d || ''))) {
      const m = /^(0[xX][0-9a-fA-F]+|0[bB][01]+|[0-9]*\.?[0-9]*([eE][+-]?[0-9]+)?)/.exec(s.slice(i, i + 64)); let v = m[0]
      if (/^0[bB]/.test(v)) v = String(parseInt(v.slice(2), 2)); push('num', v); i += m[0].length; continue
    }
    if (isW(c)) { let j = i + 1; while (j < n && isW(s[j])) j++; const v = s.slice(i, j); push(KW.has(v) ? 'kw' : 'id', v); i = j; continue }
    const three = s.substr(i, 3), two = s.substr(i, 2)
    if (three === '...') { push('op', three); i += 3; continue }
    if (two === '!=') { push('op', '~='); i += 2; continue }
    if (two === '&&') { push('op', ' and '); i += 2; continue }
    if (two === '||') { push('op', ' or '); i += 2; continue }
    if (['==', '~=', '<=', '>=', '..'].includes(two)) { push('op', two); i += 2; continue }
    if (c === '!') { push('op', ' not '); i++; continue }
    push('op', c); i++
  }
  return out
}

export function translate(src) {
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1)
  if (src[0] === '#') src = '--' + src
  const tk = lex(src), st = []
  // goto a label at the end of a loop body is continue
  const sig = tk.filter(t => t.t !== 'ws'), labels = new Set()
  sig.forEach((t, i) => { if (t.t === 'id' && [1, 2].every(k => sig[i - k]?.v === ':' && sig[i + k]?.v === ':') && sig[i + 3]?.v === 'end') { labels.add(t.v); [-2, -1, 0, 1, 2].forEach(k => { sig[i + k].v = ''; sig[i + k].t = 'ws' }) } })
  sig.forEach((t, i) => { if (t.v === 'goto' && labels.has(sig[i + 1]?.v)) { t.v = 'continue'; sig[i + 1].v = ''; sig[i + 1].t = 'ws' } })
  const near = (i, d) => { i += d; while (tk[i] && tk[i].t === 'ws') i += d; return tk[i] || { t: 'eof', v: '' } }
  const loop = () => { for (let k = st.length - 1; k >= 0; k--) { if (st[k].k === 'function') return; if (st[k].loop) return st[k] } }
  tk.forEach((t, i) => {
    if (t.t === 'id') {
      if (t.v === 'continue') {
        const p = near(i, -1).v, q = near(i, 1).v
        if (['.', ':', ',', '{', 'local'].includes(p) || ['=', '(', '.', ',', ':', '['].includes(q)) return
        const l = loop(); if (!l) return; l.cont = true; t.v = 'do break end'
      } else if (t.v === 'DEFINE_BASECLASS') t.v = 'local BaseClass = baseclass.Get'
      return
    }
    if (t.t !== 'kw') return
    const top = st[st.length - 1]
    switch (t.v) {
      case 'function': case 'if': st.push({ k: t.v }); break
      case 'for': case 'while': st.push({ k: t.v, loop: true, body: null, brk: [] }); break
      case 'repeat': st.push({ k: 'repeat', loop: true, body: t, brk: [] }); break
      case 'do': if (top && top.loop && !top.body) top.body = t; else st.push({ k: 'do' }); break
      case 'break': { const l = loop(); if (l) l.brk.push(t); t.v = 'do break end'; break }
      case 'end': case 'until': {
        const b = st.pop()
        if (b && b.cont) {
          b.body.v += ' local __brk repeat '
          b.brk.forEach(x => { x.v = 'do __brk = true break end' })
          t.v = ' until true if __brk then break end ' + t.v
        }
      }
    }
  })
  return tk.map(t => t.v).join('')
}
