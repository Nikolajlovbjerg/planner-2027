import { merge, differs, toB64, fromB64 } from './core.js';
const API = 'https://api.github.com';
export class SyncError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

// Gemmer alt i én fil i et privat repo. Fletter altid før der skrives.
export class Sync {
  constructor(cfg) { this.cfg = cfg; this.sha = null; }
  url(p) { return `${API}/repos/${encodeURIComponent(this.cfg.owner)}/${encodeURIComponent(this.cfg.repo)}${p}`; }
  async req(url, opt = {}) {
    let r;
    try {
      r = await fetch(url, { ...opt, cache: 'no-store', headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + this.cfg.token, 'X-GitHub-Api-Version': '2022-11-28' } });
    } catch { throw new SyncError('offline', 'Ingen forbindelse. Alt er gemt på enheden.'); }
    if (r.ok) return r.json();
    if (r.status === 401) throw new SyncError('auth', 'Nøglen virker ikke. Den er måske udløbet.');
    if (r.status === 409 || r.status === 422) throw new SyncError('conflict', 'Filen blev ændret samtidig.');
    if (r.status === 404) throw new SyncError('missing', 'Kan ikke finde dine data. Tjek, at nøglen har adgang til det rigtige repo.');
    if (r.status === 403 || r.status === 429) throw new SyncError('denied', 'GitHub afviste adgangen. Nøglen skal have Contents: Read and write.');
    throw new SyncError('http', `GitHub svarede med fejl ${r.status}. Prøver igen senere.`);
  }
  async read() {
    let f;
    try { f = await this.req(this.url('/contents/data.json')); }
    catch (e) { if (e.code !== 'missing') throw e; await this.req(this.url('')); this.sha = null; return {}; }
    this.sha = f.sha;
    let c = f.content;
    if (!c && f.size) c = (await this.req(this.url('/git/blobs/' + f.sha))).content; // filer over 1 MB
    return JSON.parse(fromB64(c)).docs || {};
  }
  async list(dir) { try { const l = await this.req(this.url('/contents/' + dir)); return Array.isArray(l) ? l : []; } catch (e) { if (e.code === 'missing') return []; throw e; } }
  async text(path) { return fromB64((await this.req(this.url('/contents/' + path))).content); }
  async write(docs) {
    const body = { message: 'Opdatér planner', content: toB64(JSON.stringify({ v: 1, docs })) };
    if (this.sha) body.sha = this.sha;
    const r = await this.req(this.url('/contents/data.json'), { method: 'PUT', body: JSON.stringify(body) });
    this.sha = r.content.sha;
  }
  // getLocal læses igen efter hvert netværkskald, så ændringer undervejs ikke går tabt
  async run(getLocal, setLocal) {
    for (let i = 0; ; i++) {
      const remote = await this.read();
      const all = merge(getLocal(), remote);
      if (differs(all, getLocal())) setLocal(all);
      if (!differs(all, remote)) return;
      try { await this.write(all); return; }
      catch (e) { if (e.code !== 'conflict' || i >= 4) throw e; await new Promise(r => setTimeout(r, 300 * (i + 1) + Math.random() * 300)); }
    }
  }
}
