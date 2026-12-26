// Modtager søvn fra Apple Health. En genvej på telefonen lægger små filer i health/ÅÅÅÅ-MM/DD-TT.txt,
// med én linje pr. søvnfase: start|slut|fase. Her regnes de om til timer.
import { add, today } from './core.js';
const AWAKE = /vågen|awake/i, BED = /i seng|in ?bed/i;

export function sleepHours(text, date) {
  const [y, m, d] = date.split('-').map(Number), lo = +new Date(y, m - 1, d - 1, 18), hi = +new Date(y, m - 1, d, 18);
  const lines = text.split(/\r?\n/).map(l => l.split('|').map(x => x.trim())).filter(p => p.length >= 3 && p[0]);
  if (!lines.length) return { e: 'Genvejen fandt ingen søvn i Sundhed.' };
  const all = lines.map(([a, b, v]) => ({ a: Date.parse(a), b: Date.parse(b), v }));
  if (all.every(x => Number.isNaN(x.a) || Number.isNaN(x.b))) return { e: 'Datoerne i genvejen skal være ISO 8601 med klokkeslæt.' };
  if (all.every(x => !x.v)) return { e: 'Genvejen sender ikke søvnfasen med.' };
  // Kun nattens faser. Ur og telefon kan overlappe, så perioderne lægges sammen uden at tælle dobbelt.
  const s = all.filter(x => x.v && x.b > x.a && x.b > lo && x.b <= hi && !AWAKE.test(x.v) && !BED.test(x.v)).sort((p, q) => p.a - q.a);
  let ms = 0, end = 0;
  for (const x of s) { const from = Math.max(x.a, end); if (x.b > from) ms += x.b - from; end = Math.max(end, x.b); }
  const v = Math.round(ms / 36e5 * 10) / 10;
  if (!v) return { e: 'Der var ingen søvnfaser for den nat.' };
  return v > 16 ? { e: 'Søvnen blev over 16 timer og er sprunget over.' } : { v };
}

export async function importSleep(sync, S) {
  const goal = S.list('goal').find(g => g.mode === 'avg');
  if (!goal) return 0;
  let n = 0;
  for (const month of new Set([add(today(), -3).slice(0, 7), today().slice(0, 7)])) {
    const latest = {};
    for (const f of await sync.list('health/' + month)) { const m = /^(\d\d)-(\d\d)\.txt$/.exec(f.name); if (m && (!latest[m[1]] || f.name > latest[m[1]].name)) latest[m[1]] = f; }
    for (const [d, f] of Object.entries(latest)) {
      const date = `${month}-${d}`;
      if (S.get('hk:' + date)?.sha === f.sha) continue;
      const r = sleepHours(await sync.text(f.path), date), k = `log:${goal.id}-${date}`, old = S.get(k);
      S.put('hk:' + date, { sha: f.sha, ...r });
      if (r.v && (!old || old.hk)) { S.put(k, { goal: goal.id, date, v: r.v, hk: 1, src: 'Apple Health' }); n++; } // egne tal vinder
    }
  }
  return n;
}
