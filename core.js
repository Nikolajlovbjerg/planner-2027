// Rene funktioner: datoer, fletning, gentagelser og score. Ingen DOM.
const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const add = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const dow = s => parse(s).getDay() || 7;
export const monday = s => add(s, 1 - dow(s));
export const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
export const today = () => globalThis.__now || iso(new Date()); // __now bruges kun til test
export const range = (a, n) => Array.from({ length: n }, (_, i) => add(a, i));
export const isoWeek = s => { const th = add(monday(s), 3); return 1 + Math.floor(diff(th.slice(0, 4) + '-01-01', th) / 7); };
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

// Nyeste ændring vinder for hver enkelt post. Slettede poster beholdes som markører (d:1).
export function merge(a, b) {
  const out = { ...a };
  for (const k in b) {
    const x = out[k], y = b[k];
    if (!x || y.u > x.u || (y.u === x.u && JSON.stringify(y) > JSON.stringify(x))) out[k] = y;
  }
  return out;
}
export const differs = (a, b) => {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return true;
  return ka.some(k => !b[k] || b[k].u !== a[k].u || JSON.stringify(b[k]) !== JSON.stringify(a[k]));
};

export const toB64 = s => { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 8192) o += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(o); };
export const fromB64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));

export class Store {
  constructor(docs = {}, onChange = () => {}) { this.docs = docs; this.onChange = onChange; this.cache = {}; }
  replace(docs) { this.docs = docs; this.cache = {}; }
  get(k) { const v = this.docs[k]; return v && !v.d ? v : null; }
  list(type) {
    if (this.cache[type]) return this.cache[type];
    const p = type + ':', out = [];
    for (const k in this.docs) if (k.startsWith(p) && !this.docs[k].d) out.push({ ...this.docs[k], id: k.slice(p.length) });
    return this.cache[type] = out.sort((a, b) => (a.o ?? 999) - (b.o ?? 999) || (a.id < b.id ? -1 : 1));
  }
  write(k, v) { const u = Math.max(Date.now(), (this.docs[k]?.u || 0) + 1); this.docs[k] = { ...v, u }; delete this.docs[k].id; this.cache = {}; this.onChange(); }
  put(k, v) { this.write(k, v); }
  patch(k, v) { this.write(k, { ...(this.get(k) || {}), ...v }); }
  del(k) { if (this.docs[k]) this.write(k, { d: 1 }); }

  cycleAt(date) {
    for (const c of this.list('cycle')) {
      const n = diff(c.start, date);
      if (n >= 0 && n < 84) return { c, week: Math.floor(n / 7) + 1 };
      if (n >= 84 && n < 91) return { c, week: 13, pause: true };
    }
    return null;
  }
  runs(a, date) {
    if (!a.days?.includes(dow(date)) || (a.from && date < a.from) || (a.to && date > a.to)) return false;
    return a.brk || !this.cycleAt(date)?.pause;
  }
  // Alt, der er planlagt på en dag
  day(date) {
    const out = [];
    for (const t of this.list('task')) if (t.date === date) out.push({ ...t, kind: 'task', at: date, v: t.done || 0 });
    for (const a of this.list('act')) if (this.runs(a, date) && !this.get(`skip:${date}:${a.id}`))
      out.push({ ...a, kind: 'act', at: date, v: this.get(`check:${date}:${a.id}`)?.v || 0 });
    return out;
  }
  score(from, days, now = today(), filter = null) {
    let plan = 0, done = 0, total = 0;
    for (const d of range(from, days)) for (const i of this.day(d)) {
      if (filter && !filter(i)) continue;
      total++;
      if (d > now) continue;
      if (d === now && !i.v) continue; // dagen er ikke slut endnu
      plan++; if (i.v) done++;
    }
    return { plan, done, total, pct: plan ? Math.round(done / plan * 100) : null };
  }
  streak(a, now = today()) {
    let n = 0;
    for (let d = now, i = 0; i < 400; i++, d = add(d, -1)) {
      if (a.from && d < a.from) break;
      if (!this.runs(a, d) || this.get(`skip:${d}:${a.id}`)) continue;
      if (this.get(`check:${d}:${a.id}`)) n++; else if (d !== now) break;
    }
    return n;
  }
  logs(goal) { return this.list('log').filter(l => l.goal === goal).sort((a, b) => a.date < b.date ? -1 : 1); }
  weekDone(goal, mon) { let n = 0; for (const d of range(mon, 7)) for (const i of this.day(d)) if (i.kind === 'act' && i.goal === goal && i.v) n++; return n; }
  value(g, now = today()) {
    if (g.mode === 'steps') return (g.steps || []).filter(s => s.done).length;
    if (g.mode === 'week') return this.weekDone(g.id, monday(now));
    if (g.mode === 'weeks') { const c = this.cycleAt(now)?.c || this.list('cycle')[0]; return c ? range(c.start, 84).filter((_, i) => i % 7 === 0 && this.weekDone(g.id, add(c.start, i))).length : 0; }
    const l = this.logs(g.id);
    if (g.mode === 'sum') return l.reduce((s, x) => s + x.v, 0) + (g.start || 0);
    if (!l.length) return g.start || 0;
    if (g.mode === 'avg') { const x = l.slice(-7); return Math.round(x.reduce((s, y) => s + y.v, 0) / x.length * 10) / 10; }
    return l.at(-1).v;
  }
  goalTarget(g) { return g.mode === 'steps' ? (g.steps || []).length : g.mode === 'weeks' ? 12 : g.target || 1; }
  pct(g, now) {
    const v = this.value(g, now), t = this.goalTarget(g);
    if (g.mode === 'avg' && t !== g.start) return clamp((v - g.start) / (t - g.start), 0, 1);
    return t ? clamp(v / t, 0, 1) : 0;
  }
  // En afsluttet opgave eller milepæl kan flytte et mål: lægge et beløb til eller sætte et trin
  effect(item, on, date) {
    if (item.add) { const k = `log:${item.goal}-${item.id}`; on ? this.put(k, { goal: item.goal, date, v: item.add, src: item.title }) : this.del(k); }
    if (item.step != null) this.step(item.goal, item.step, on);
  }
  step(goal, i, on) { const g = this.get('goal:' + goal); if (!g?.steps?.[i]) return; const steps = g.steps.map((s, j) => j === i ? { ...s, done: !!on } : s); this.patch('goal:' + goal, { steps }); }
  setDone(item, date, v) {
    if (item.kind === 'act') { const k = `check:${date}:${item.id}`; v ? this.put(k, { v }) : this.del(k); }
    else { this.patch('task:' + item.id, { done: v || 0 }); this.effect(item, !!v, date > today() ? today() : date); }
  }
}
