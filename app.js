import { Store, iso, parse, add, dow, monday, diff, today, range, isoWeek, uid, clamp, merge } from './core.js';
import { Sync } from './sync.js';
import { importSleep } from './health.js';
import { scene, wheel, widgets, drawWidget, vignette, icon, mark, esc as e } from './art.js';

const LS = { docs: 'p27:docs', sync: 'p27:sync', theme: 'p27:theme' };
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast('Enhedens lager er fuldt. Tag en sikkerhedskopi under Indstillinger.'); return false; } };
globalThis.__now = load('p27:now', undefined);

const S = new Store(load(LS.docs, {}), () => { save(LS.docs, S.docs); queueSync(); });
let sync = null, syncState = { s: 'local', t: 'Kun på denne enhed' }, day0 = today();
const ui = { tab: 'overblik', date: today(), plan: 'uge', month: today().slice(0, 7), cycle: null, area: null, bar: null, rev: 'uge', revWeek: null };
const TABS = [['overblik', 'Overblik'], ['maal', 'Mål'], ['plan', 'Plan'], ['idag', 'I dag'], ['vaner', 'Vaner'], ['fremgang', 'Fremgang'], ['refleksion', 'Refleksion']];
const DAYS = ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'];
const nf = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 }), num = n => nf.format(n);
const fmt = (s, o = { day: 'numeric', month: 'long' }) => parse(s).toLocaleDateString('da-DK', o);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const mName = m => cap(fmt(m + '-01', { month: 'long' }));
const goals = () => S.list('goal'), goal = id => goals().find(g => g.id === id);
const cycles = () => S.list('cycle'), firstDay = () => cycles()[0]?.start || today();
const target = () => S.get('cfg')?.target || 85;
const curCycle = () => cycles().find(c => c.id === ui.cycle) || S.cycleAt(today())?.c || (today() < firstDay() ? cycles()[0] : cycles().at(-1));
const planDate = () => ui.planDate || (today() < firstDay() ? firstDay() : today());
const isDaily = i => i.kind === 'act' && i.days.length === 7;
const goalOpts = () => [['', 'Intet mål'], ...goals().map(g => [g.id, g.title])];
const areaOpts = () => S.list('area').map(a => [a.id, a.name]);

/* ---------- Synkronisering ---------- */
let syncT, syncing = false, syncAgain = false, hkAt = 0;
function setSync(s, t) { syncState = { s, t }; for (const b of $$('[data-sync]')) { b.dataset.sync = s; const l = $('.sync-t', b); if (l) l.textContent = t; b.setAttribute('aria-label', 'Synkronisering: ' + t); } }
function queueSync(ms = 2500) { if (!sync) return; clearTimeout(syncT); if (syncState.s !== 'busy') setSync('wait', 'Gemt her, venter på synk'); syncT = setTimeout(doSync, ms); }
async function doSync() {
  if (!sync) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true; setSync('busy', 'Synkroniserer');
  try {
    await sync.run(() => S.docs, d => { S.replace(d); save(LS.docs, d); softRender(); });
    setSync('ok', 'Synkroniseret kl. ' + new Date().toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' }));
    if (Date.now() - hkAt > 3e5) { hkAt = Date.now(); const n = await importSleep(sync, S); if (n) { softRender(); toast('Søvn hentet fra Apple Health.'); } }
  } catch (x) { hkAt = 0; setSync(x.code === 'offline' ? 'off' : 'err', x.message); }
  syncing = false;
  if (syncAgain) { syncAgain = false; queueSync(300); }
}
// Data udefra må ikke forstyrre, mens der skrives
let pendingRender = false;
function softRender() { const a = document.activeElement; if ($('#sheet').open || (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) pendingRender = true; else render(); }

/* ---------- Byggesten ---------- */
const btn = (a, t, x = '', c = 'btn') => `<button type="button" class="${c}" data-a="${a}" ${x}>${t}</button>`;
const head = (t, sub, v) => `<header class="vh"><div><h1>${t}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${v ? vignette[v]() : ''}</header>`;
const empty = (t, b = '') => `<div class="empty"><p>${t}</p>${b}</div>`;
const title = i => i.low && ((!i.v && S.get('low:' + i.at)) || i.v === 2) ? i.low : i.title;
function row(i, { date = false } = {}) {
  const g = i.goal && goal(i.goal), top = S.get('prio:' + i.at)?.ids?.includes(i.id);
  return `<li class="row" data-on="${!!i.v}"><button type="button" class="chk" data-a="check" data-kind="${i.kind}" data-id="${e(i.id)}" data-at="${i.at}" data-f="c-${i.at}-${e(i.id)}" aria-pressed="${!!i.v}" aria-label="Klaret: ${e(title(i))}">${mark}</button>
  <button type="button" class="txt" data-a="item" data-kind="${i.kind}" data-id="${e(i.id)}" data-at="${i.at}" data-f="t-${i.at}-${e(i.id)}"><b>${e(title(i))}</b><small>${date ? cap(fmt(i.at, { weekday: 'short', day: 'numeric', month: 'short' })) + (g ? ' · ' : '') : ''}${g ? e(g.title) : date ? '' : 'Uden mål'}</small></button>
  ${ui.tab === 'idag' ? `<button type="button" class="star" data-a="star" data-id="${e(i.id)}" data-at="${i.at}" data-f="s-${e(i.id)}" aria-pressed="${!!top}" aria-label="Vigtig i dag: ${e(i.title)}">${icon.star}</button>` : ''}</li>`;
}
const rows = (l, o) => `<ul class="rows">${l.map(i => row(i, o)).join('')}</ul>`;
const msRow = m => `<li class="row" data-on="${!!m.done}"><button type="button" class="chk" data-a="ms" data-id="${e(m.id)}" data-f="m-${e(m.id)}" aria-pressed="${!!m.done}" aria-label="Nået: ${e(m.title)}">${mark}</button><button type="button" class="txt" data-a="editMs" data-id="${e(m.id)}"><b>${e(m.title)}</b><small>${mName(m.month)}${m.goal && goal(m.goal) ? ' · ' + e(goal(m.goal).title) : ''}</small></button></li>`;
const seg = (a, cur, opts, label) => `<div class="seg" role="group" aria-label="${label}">${opts.map(([v, t]) => `<button type="button" data-a="${a}" data-v="${v}" data-f="${a}-${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;
const stepper = (a, label, today = true) => `<div class="stepper">${btn(a, icon.left, 'data-v="-1" aria-label="Forrige"', 'ib')}<h2 aria-live="polite">${label}</h2>${btn(a, icon.right, 'data-v="1" aria-label="Næste"', 'ib')}${today ? btn(a, 'I dag', 'data-v="0"', 'btn small') : ''}</div>`;

function dayPrio(date) {
  const all = S.day(date), set = S.get('prio:' + date)?.ids;
  const rest = all.filter(i => !isDaily(i));
  const top = set ? set.map(id => all.find(i => i.id === id)).filter(Boolean) : rest.slice(0, 3);
  return { all, top, rest: rest.filter(i => !top.includes(i)), daily: all.filter(i => isDaily(i) && !top.includes(i)) };
}
const dayP = date => { const l = S.day(date); return l.length ? l.filter(i => i.v).length / l.length : 0; };

function goalCtx(g) {
  const c = S.cycleAt(today())?.c || cycles()[0], v = S.value(g);
  return { v, target: S.goalTarget(g), pct: S.pct(g), steps: g.steps || [], logs: S.logs(g.id), weeks: Array.from({ length: 12 }, (_, i) => c ? S.weekDone(g.id, add(c.start, i * 7)) > 0 : false) };
}
const goalText = g => { const c = goalCtx(g); return `${num(c.v)} af ${num(c.target)} ${e(g.unit || '')}`; };
const art = g => { const c = goalCtx(g); return `<div class="art" data-w="${c.pct}" data-wid="${e(g.id)}">${drawWidget(g.widget, c)}</div>`; };

/* ---------- Faner ---------- */
const V = {};
V.overblik = () => {
  const now = today(), cy = S.cycleAt(now), wait = diff(now, firstDay()), p = dayPrio(now);
  const list = [...p.top, ...p.daily, ...p.rest].filter(i => !i.v).slice(0, 4), allDone = p.all.length && !list.length;
  const wk = S.score(monday(now), 7), ms = S.list('ms').filter(m => !m.done).sort((a, b) => a.month < b.month ? -1 : a.month > b.month ? 1 : 0).slice(0, 4);
  const areas = S.list('area'), sel = areas.find(a => a.id === ui.area) || [...areas].sort((a, b) => a.score - b.score)[0];
  const h = new Date().getHours(), rev = S.get('rev:w:' + monday(now)) || S.get('rev:w:' + add(monday(now), -7));
  return `<div class="hero">${scene()}</div>
  <div class="two first"><section><h1 class="hi">${h < 11 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera'}</h1>
    <p class="lead">${cap(fmt(now, { weekday: 'long', day: 'numeric', month: 'long' }))}. ${wait > 0 ? `Din plan begynder om ${wait} ${wait === 1 ? 'dag' : 'dage'}.` : cy ? cy.pause ? `Pauseuge efter ${e(cy.c.name)}.` : `${e(cy.c.name)}, uge ${cy.week} af 12.` : ''}</p>
    ${allDone ? `<p class="lead"><strong>Alt er klaret i dag.</strong> Solen er oppe, og resten af dagen er din.</p>` : list.length ? `<h2>Næste i dag</h2>${rows(list)}` : wait > 0 ? empty('Der er ikke noget på programmet endnu. Se planen igennem, og ret til, før året går i gang.') : empty('Der er ikke planlagt noget i dag.')}
    <div class="acts">${wait > 0 ? btn('go', 'Se første uge', 'data-v="plan"', 'btn pri') : btn('go', 'Åbn dagen', 'data-v="idag"', 'btn pri')}</div></section>
  <section><div class="sh"><h2>Top 3 i 2027</h2></div><ol class="top3">${S.list('top').map(t => { const gs = (t.goals || []).map(goal).filter(Boolean); return `<li><button type="button" data-a="editTop" data-id="${e(t.id)}"><b>${e(t.title)}</b><span>${e(t.sub || '')}</span></button><div class="links">${gs.map(g => btn('goal', `<span>${e(g.title)}</span><span class="pc">${Math.round(S.pct(g) * 100)} %</span><i class="bar"><i style="width:${S.pct(g) * 100}%"></i></i>`, `data-id="${e(g.id)}"`, 'gl')).join('')}</div></li>`; }).join('')}</ol></section></div>
  ${areas.length ? `<section class="wheelsec"><div class="wheelwrap">${wheel(areas, sel.id)}</div><div class="areabox"><h2>${e(sel.name)}</h2><p class="big"><output id="ascore">${sel.score}</output><span> af 10</span></p>
    <label for="arng">Hvor tilfreds er du i dag?</label><input type="range" id="arng" min="1" max="10" step="1" value="${sel.score}" data-c="areaScore" data-id="${e(sel.id)}" data-f="arng">
    ${sel.first && sel.first !== sel.score ? `<p class="mut">Du startede på ${sel.first}.</p>` : ''}
    <ul class="plain">${goals().filter(g => g.area === sel.id).map(g => `<li>${btn('goal', e(g.title), `data-id="${e(g.id)}"`, 'link')}</li>`).join('') || '<li class="mut">Ingen mål her lige nu. Det må gerne bare være godt.</li>'}</ul>
    <div class="acts">${btn('editArea', 'Redigér område', `data-id="${e(sel.id)}"`)}${btn('editArea', 'Nyt område')}</div></div></section>` : empty('Livshjulet er tomt.', btn('editArea', 'Tilføj område'))}
  <div class="two"><section><h2>Næste milepæle</h2>${ms.length ? `<ul class="rows">${ms.map(msRow).join('')}</ul>` : empty('Alle milepæle er nået.')}</section>
  <section><h2>Denne uge</h2>${wk.pct == null ? `<p class="mut">Ugens score kommer, når de første opgaver er klaret.</p>` : `<p class="big">${wk.pct}<span> %</span></p><p class="mut">${wk.done} af ${wk.plan} planlagte handlinger indtil nu. Målet er ${target()} %.</p>`}
    ${rev?.focus?.filter(Boolean).length ? `<h3>Dit fokus</h3><ul class="plain">${rev.focus.filter(Boolean).map(f => `<li>${e(f)}</li>`).join('')}</ul>` : ''}</section></div>`;
};
V.maal = () => {
  const areas = S.list('area'), gs = goals(), orphan = gs.filter(g => !areas.some(a => a.id === g.area));
  const block = g => `<article class="goal"><button type="button" class="gh" data-a="goal" data-id="${e(g.id)}" data-f="g-${e(g.id)}"><h3>${e(g.title)}</h3><span>${goalText(g)}</span></button>${art(g)}<div class="acts">${quick(g)}</div></article>`;
  const without = areas.filter(a => !gs.some(g => g.area === a.id));
  return head('Mine mål', 'Tryk på et mål for at se milepæle, handlinger og historik.', 'maal') +
    '<div class="gas">' + areas.filter(a => !without.includes(a)).map(a => `<section class="ga n${Math.min(3, gs.filter(g => g.area === a.id).length)}"><h2>${e(a.name)}</h2><div class="goals">${gs.filter(g => g.area === a.id).map(block).join('')}</div></section>`).join('') +
    (orphan.length ? `<section class="ga"><h2>Andre</h2><div class="goals">${orphan.map(block).join('')}</div></section>` : '') + '</div>' +
    `<div class="acts">${btn('editGoal', icon.plus + 'Nyt mål', '', 'btn pri')}</div>` + (without.length ? `<p class="mut">Uden mål lige nu: ${without.map(a => e(a.name)).join(', ')}.</p>` : '');
};
function quick(g) {
  if (g.mode === 'steps') { const i = (g.steps || []).findIndex(s => !s.done); return i < 0 ? '<p class="mut">Alle trin er nået.</p>' : btn('step', `Nået: ${e(g.steps[i].t)}`, `data-id="${e(g.id)}" data-i="${i}"`); }
  if (g.mode === 'week' || g.mode === 'weeks') return `<p class="mut">Følger dine handlinger automatisk.</p>`;
  return btn('log', g.mode === 'avg' ? 'Log i dag' : g.mode === 'sum' ? 'Læg til' : 'Opdatér tal', `data-id="${e(g.id)}"`);
}
V.plan = () => {
  let body = '';
  const pd = planDate();
  if (ui.plan === 'aar') body = cycles().map(c => { const months = [...new Set(range(c.start, 84).filter(d => d.slice(8) <= '28').map(d => d.slice(0, 7)))].slice(-3);
    return `<section class="yc"><button type="button" class="ych" data-a="openCycle" data-id="${e(c.id)}"><h2>${e(c.name)}</h2><span>${fmt(c.start, { day: 'numeric', month: 'short' })} til ${fmt(add(c.start, 83), { day: 'numeric', month: 'short' })}</span></button><p>${e(c.theme || '')}</p><div class="months">${months.map(m => { const l = S.list('ms').filter(x => x.month === m); return `<div><div class="sh"><h3>${btn('openMonth', mName(m), `data-v="${m}"`, 'link')}</h3>${btn('editMs', icon.plus, `data-month="${m}" aria-label="Ny milepæl i ${mName(m).toLowerCase()}"`, 'ib')}</div><ul class="rows">${l.map(msRow).join('') || '<li class="mut">Ingen milepæle</li>'}</ul></div>`; }).join('')}</div></section>`; }).join('');
  if (ui.plan === 'cyklus') { const c = curCycle(); if (c) { const ws = Array.from({ length: 12 }, (_, i) => add(c.start, i * 7)), nowW = monday(today()), acts = S.list('act').filter(a => (!a.from || a.from < add(c.start, 84)) && (!a.to || a.to >= c.start));
    body = seg('cycle', c.id, cycles().map(x => [x.id, e(x.name)]), 'Vælg cyklus') + `<div class="sh"><p class="lead">${e(c.theme || '')}</p>${btn('editCycle', 'Redigér', `data-id="${e(c.id)}"`, 'btn small')}</div>
    <div class="grid12"><div class="g12 hd"><b>Uge</b>${ws.map((w, i) => `<button type="button" data-a="openWeek" data-v="${w}" aria-label="Åbn uge ${i + 1}, ${fmt(w)}" ${w === nowW ? 'aria-current="true"' : ''}>${i + 1}</button>`).join('')}</div>
    ${goals().map(g => { const cells = ws.map(w => { let n = 0, d = 0; for (const x of range(w, 7)) for (const i of S.day(x)) if (i.goal === g.id) { n++; if (i.v) d++; } return [n, d]; }); return cells.some(x => x[0]) ? `<div class="g12"><b>${e(g.title)}</b>${cells.map(([n, d], i) => `<i title="Uge ${i + 1}: ${d} af ${n}" class="${n ? '' : 'none'}"><i style="height:${n ? d / n * 100 : 0}%"></i><em>${n || ''}</em></i>`).join('')}</div>` : ''; }).join('')}</div><p class="mut">Tallet er antal planlagte handlinger. Feltet fyldes, når de klares.</p>
    <div class="two"><section><div class="sh"><h2>Faste handlinger</h2>${btn('editAct', icon.plus, 'aria-label="Ny fast handling"', 'ib')}</div><ul class="plain acts-l">${acts.map(a => `<li><button type="button" class="txt" data-a="editAct" data-id="${e(a.id)}"><b>${e(a.title)}</b><small>${a.days.length === 7 ? 'Hver dag' : a.days.map(d => DAYS[d - 1]).join(', ')} · Let: ${e(a.low || 'ikke valgt')}</small></button></li>`).join('')}</ul></section>
    <section><h2>Opgaver i cyklussen</h2>${rows(S.list('task').filter(t => t.date >= c.start && t.date < add(c.start, 91)).sort((a, b) => a.date < b.date ? -1 : 1).map(t => ({ ...t, kind: 'task', at: t.date, v: t.done || 0 })), { date: true })}</section></div>`; } }
  if (ui.plan === 'maaned') { const m = ui.monthSet ? ui.month : pd.slice(0, 7), first = m + '-01', st = monday(first), n = parse(add(first, 31)).getMonth() === parse(first).getMonth() ? 31 : 0, days = range(st, 42).filter((d, i) => i < 35 || range(st, 42)[35].slice(0, 7) === m);
    body = stepper('month', `${mName(m)} ${m.slice(0, 4)}`) + `<div class="cal"><div class="cw">${DAYS.map(d => `<span>${d.slice(0, 3)}</span>`).join('')}</div><div class="cd">${days.map(d => { const l = S.day(d), t = l.filter(i => i.kind === 'task'), done = l.filter(i => i.v).length; return `<button type="button" data-a="openDay" data-v="${d}" class="${d.slice(0, 7) === m ? '' : 'out'}" ${d === today() ? 'aria-current="date"' : ''} aria-label="${fmt(d)}: ${done} af ${l.length} klaret"><b>${+d.slice(8)}</b>${l.length ? `<i class="bar"><i style="width:${done / l.length * 100}%"></i></i>` : ''}${t.slice(0, 2).map(x => `<span class="ct" data-on="${!!x.done}">${e(x.title)}</span>`).join('')}${t.length ? '<span class="dot"></span>' : ''}</button>`; }).join('')}</div></div>
    <section><div class="sh"><h2>Milepæle</h2>${btn('editMs', icon.plus, `data-month="${m}" aria-label="Ny milepæl"`, 'ib')}</div><ul class="rows">${S.list('ms').filter(x => x.month === m).map(msRow).join('') || '<li class="mut">Ingen milepæle i denne måned</li>'}</ul></section>`; }
  if (ui.plan === 'uge') { const w = monday(pd), cy = S.cycleAt(w), sc = S.score(w, 7);
    body = stepper('week', `Uge ${isoWeek(w)}`) + `<p class="lead">${fmt(w)} til ${fmt(add(w, 6))}. ${cy ? cy.pause ? 'Pause og evaluering.' : `${e(cy.c.name)}, uge ${cy.week} af 12.` : ''} ${sc.pct != null ? `Score ${sc.pct} %.` : ''}</p>
    <div class="week">${range(w, 7).map((d, i) => { const l = S.day(d), day = l.filter(isDaily), rest = l.filter(x => !isDaily(x)); return `<section ${d === today() ? 'class="now"' : ''}><div class="sh"><h3>${btn('openDay', `${DAYS[i]} <span>${fmt(d, { day: 'numeric', month: 'short' })}</span>`, `data-v="${d}"`, 'link')}</h3>${btn('editTask', icon.plus, `data-date="${d}" aria-label="Ny opgave ${DAYS[i].toLowerCase()}"`, 'ib')}</div>${rest.length ? rows(rest) : '<p class="mut">Ingen særlige opgaver</p>'}<div class="chips">${day.map(x => `<button type="button" class="chip" data-a="check" data-kind="act" data-id="${e(x.id)}" data-at="${d}" data-f="w-${d}-${e(x.id)}" aria-pressed="${!!x.v}">${e(title(x))}</button>`).join('')}</div></section>`; }).join('')}</div>`; }
  return head('Plan', '', 'plan') + seg('view', ui.plan, [['aar', 'År'], ['cyklus', '12 uger'], ['maaned', 'Måned'], ['uge', 'Uge']], 'Vælg visning') + body;
};
V.idag = () => {
  const d = ui.date, p = dayPrio(d), done = p.all.filter(i => i.v).length, low = !!S.get('low:' + d), wait = diff(d, firstDay());
  const late = d === today() ? S.list('task').filter(t => t.date < d && !t.done).sort((a, b) => a.date < b.date ? -1 : 1).map(t => ({ ...t, kind: 'task', at: t.date, v: 0 })) : [];
  return `<div class="hero">${scene()}</div>${stepper('day', d === today() ? 'I dag' : cap(fmt(d, { weekday: 'long' })), d !== today())}
  <p class="lead">${cap(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }))}. ${p.all.length ? `${done} af ${p.all.length} klaret.` : wait > 0 ? `Planen begynder ${fmt(firstDay())}.` : 'Ingenting planlagt.'}</p>
  ${p.all.length ? `<button type="button" class="lowbtn" data-a="low" data-f="low" aria-pressed="${low}"><b>${low ? 'Let dag er slået til' : 'Jeg har ingen energi i dag'}</b><span>${low ? 'De små versioner tæller fuldt med.' : 'Skift til de små versioner af opgaverne.'}</span></button>` : ''}
  <div class="two"><section><h2>Dagens vigtigste</h2>${p.top.length ? rows(p.top) : `<p class="mut">Tryk på stjernen ved en opgave for at gøre den vigtig. Højst tre.</p>`}${p.rest.length ? `<h2>Også i dag</h2>${rows(p.rest)}` : ''}
  <div class="acts">${btn('editTask', icon.plus + 'Ny opgave', `data-date="${d}"`)}${!p.all.length && wait > 0 ? btn('openDay', 'Se første dag', `data-v="${firstDay()}"`, 'btn pri') : ''}</div></section>
  <section>${p.daily.length ? `<h2>Hver dag</h2>${rows(p.daily)}` : ''}${late.length ? `<h2>Fra tidligere</h2>${rows(late.slice(0, 6), { date: true })}<div class="acts">${btn('moveLate', `Flyt ${late.length === 1 ? 'den' : 'alle ' + late.length} til i dag`)}</div>` : ''}
  <h2>Note</h2><label class="vis" for="note">Note til dagen</label><textarea id="note" rows="3" data-c="note" data-k="note:${d}" placeholder="Fx hvad der gav eller tog energi">${e(S.get('note:' + d)?.t || '')}</textarea></section></div>`;
};
V.vaner = () => {
  const w = monday(ui.habDate || today() < firstDay() && firstDay() || today()), c = S.cycleAt(w)?.c || curCycle(), list = S.list('act').filter(a => a.habit && (!a.from || a.from <= add(w, 27)) && (!a.to || a.to >= w));
  return head('Vaner', 'Den lette version tæller lige så meget som den fulde.', 'vaner') + stepper('hab', `Uge ${isoWeek(w)}`) +
    (list.length ? '<div class="habits">' + list.map(a => { const st = S.streak(a), ds = range(w, 7);
      return `<article class="habit"><div class="hh"><button type="button" class="txt" data-a="editAct" data-id="${e(a.id)}"><b>${e(a.title)}</b><small>Let: ${e(a.low || 'ikke valgt')}</small></button><p>${a.from > add(w, 6) ? `Begynder ${fmt(a.from)}` : st ? `<strong>${st}</strong> i træk` : 'Klar til at begynde'}</p></div>
      <div class="hd7">${ds.map((d, i) => { const on = S.runs(a, d) && !S.get(`skip:${d}:${a.id}`), v = S.get(`check:${d}:${a.id}`)?.v; return on ? `<button type="button" data-a="check" data-kind="act" data-id="${e(a.id)}" data-at="${d}" data-f="h-${d}-${e(a.id)}" aria-pressed="${!!v}" ${d > today() ? 'disabled' : ''} aria-label="${DAYS[i]}: ${e(a.title)}">${mark}<span>${DAYS[i].slice(0, 2)}</span></button>` : `<div class="off"><i></i><span>${DAYS[i].slice(0, 2)}</span></div>`; }).join('')}</div>
      ${c ? `<div class="h12" role="img" aria-label="${e(c.name)}, 12 uger">${Array.from({ length: 12 }, (_, i) => { const l = range(add(c.start, i * 7), 7).filter(d => S.runs(a, d)), n = l.filter(d => S.get(`check:${d}:${a.id}`)).length; return `<i class="${l.length ? '' : 'none'}" title="Uge ${i + 1}: ${n} af ${l.length}"><i style="height:${l.length ? n / l.length * 100 : 0}%"></i></i>`; }).join('')}</div><p class="mut">${e(c.name)}, uge 1 til 12</p>` : ''}</article>`; }).join('') + '</div>' : empty('Du har ingen vaner endnu.')) + `<div class="acts">${btn('editAct', icon.plus + 'Ny vane', 'data-habit="1"', 'btn pri')}</div>`;
};
/* ---------- Grafer ---------- */
const table = (cap, hd, rs) => `<details><summary>Vis som tabel</summary><table><caption class="vis">${cap}</caption><thead><tr>${hd.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rs.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
V.fremgang = () => {
  const c = curCycle(); if (!c) return head('Fremgang', '', 'fremgang') + empty('Opret en cyklus først.');
  const ws = Array.from({ length: 12 }, (_, i) => ({ i, w: add(c.start, i * 7), ...S.score(add(c.start, i * 7), 7) })), all = S.score(c.start, 84), X = i => 34 + i * 47, Y = v => 180 - v * 1.6;
  const sb = ui.bar != null && ws[ui.bar], hit = ws.filter(w => w.pct >= target()).length;
  const g = goals().find(x => x.plan) , sl = goals().find(x => x.mode === 'avg');
  let money = '', sleep = '';
  if (g) { const y = firstDay().slice(0, 4), max = Math.max(g.target, S.value(g)), Ym = v => 180 - v / max * 160, Xm = i => 40 + i * 48.5, logs = S.logs(g.id), act = g.plan.map((_, i) => { const m = `${y}-${String(i + 1).padStart(2, '0')}`; return m > today().slice(0, 7) ? null : (g.start || 0) + logs.filter(l => l.date.slice(0, 7) <= m).reduce((s, l) => s + l.v, 0); }), a = act.filter(v => v != null);
    money = `<section><h2>${e(g.title)}</h2><p class="mut">${num(S.value(g))} af ${num(g.target)} ${e(g.unit)}</p><div class="legend"><span><i style="background:var(--a)"></i>Sparet op</span><span><i class="dash"></i>Planen</span></div>
    <svg viewBox="0 0 600 214" class="chart" role="img" aria-label="Opsparing: ${num(S.value(g))} af ${num(g.target)}">${[0, .5, 1].map(t => `<path class="gl" d="M40 ${Ym(max * t)}H590"/><text x="34" y="${Ym(max * t) + 4}" text-anchor="end">${num(max * t / 1000)}</text>`).join('')}<polyline points="${g.plan.map((v, i) => `${Xm(i)},${Ym(v)}`).join(' ')}" fill="none" stroke="var(--teal)" stroke-width="2" stroke-dasharray="6 5"/>${a.length ? `<polyline points="${a.map((v, i) => `${Xm(i)},${Ym(v)}`).join(' ')}" fill="none" stroke="var(--a)" stroke-width="3" stroke-linejoin="round"/><circle cx="${Xm(a.length - 1)}" cy="${Ym(a.at(-1))}" r="6" fill="var(--a)" stroke="var(--bg)" stroke-width="2"/>` : ''}${g.plan.map((v, i) => `<text x="${Xm(i)}" y="204" text-anchor="middle">${mName(`${y}-${String(i + 1).padStart(2, '0')}`).slice(0, 3).toLowerCase()}</text><rect class="hit" x="${Xm(i) - 24}" y="10" width="48" height="180" data-a="tip" data-t="${mName(`${y}-${String(i + 1).padStart(2, '0')}`)}: ${act[i] == null ? '' : num(act[i]) + ' kr. sparet op, '}planen er ${num(v)} kr."/>`).join('')}</svg><p class="tip" aria-live="polite">Beløb i tusind kroner. Tryk på en måned for detaljer.</p>${table('Opsparing', ['Måned', 'Sparet op', 'Plan'], g.plan.map((v, i) => [mName(`${y}-${String(i + 1).padStart(2, '0')}`), act[i] == null ? '' : num(act[i]), num(v)]))}</section>`; }
  if (sl) { const l = S.logs(sl.id).slice(-30), Ys = v => 180 - (clamp(v, 4, 10) - 4) * 27, Xs = i => 46 + i * (540 / Math.max(1, l.length - 1));
    sleep = `<section><h2>Søvn</h2><p class="mut">Gennemsnit for de seneste 7 logninger: ${num(S.value(sl))} timer</p>${l.length > 1 ? `<svg viewBox="0 0 600 214" class="chart" role="img" aria-label="Søvn, seneste ${l.length} logninger">${[4, 6, 8, 10].map(v => `<path class="gl" d="M40 ${Ys(v)}H590"/><text x="34" y="${Ys(v) + 4}" text-anchor="end">${v}</text>`).join('')}<path d="M40 ${Ys(sl.target)}H590" stroke="var(--teal)" stroke-width="2" stroke-dasharray="6 5"/><text x="590" y="${Ys(sl.target) - 7}" text-anchor="end">Mål ${num(sl.target)}</text><polyline points="${l.map((x, i) => `${Xs(i)},${Ys(x.v)}`).join(' ')}" fill="none" stroke="var(--a)" stroke-width="2.5" stroke-linejoin="round"/>${l.map((x, i) => `<circle cx="${Xs(i)}" cy="${Ys(x.v)}" r="4.5" fill="var(--a)" stroke="var(--bg)" stroke-width="2"/><rect class="hit" x="${Xs(i) - 12}" y="10" width="24" height="180" data-a="tip" data-t="${fmt(x.date)}: ${num(x.v)} timer"/>`).join('')}<text x="46" y="204">${fmt(l[0].date, { day: 'numeric', month: 'short' })}</text><text x="586" y="204" text-anchor="end">${fmt(l.at(-1).date, { day: 'numeric', month: 'short' })}</text></svg><p class="tip" aria-live="polite">Tryk på et punkt for detaljer.</p>${table('Søvn', ['Dato', 'Timer'], l.map(x => [fmt(x.date), num(x.v)]))}` : empty('Grafen kommer, når du har logget to nætter.', btn('log', 'Log søvn', `data-id="${e(sl.id)}"`))}</section>`; }
  const per = goals().map(x => ({ g: x, ...S.score(c.start, 84, today(), i => i.goal === x.id) })).filter(x => x.total);
  return head('Fremgang', `Målet er ${target()} % om ugen, ikke 100.`, 'fremgang') + seg('cycle', c.id, cycles().map(x => [x.id, e(x.name)]), 'Vælg cyklus') +
  `<section><h2>Ugescore</h2>${all.pct == null ? `<p class="lead">${today() < c.start ? `${e(c.name)} begynder ${fmt(c.start)}.` : 'Scoren kommer, når første dag er gået.'}</p>` : `<p class="big">${all.pct}<span> % i gennemsnit</span></p><p class="mut">${all.done} af ${all.plan} handlinger klaret. ${hit} ${hit === 1 ? 'uge' : 'uger'} har nået målet.</p>`}
  <svg viewBox="0 0 600 214" class="chart" role="group" aria-label="Ugescore for ${e(c.name)}">${[0, 50, 100].map(v => `<path class="gl" d="M34 ${Y(v)}H594"/><text x="28" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('')}${ws.map(w => { const h = w.pct == null ? 0 : Math.max(2, w.pct * 1.6); return `${h ? `<path d="M${X(w.i) + 11} 180v${-Math.max(0, h - 4)}q0-4 4-4h16q4 0 4 4v${Math.max(0, h - 4)}z" fill="var(--a)" ${ui.bar === w.i ? 'stroke="var(--ink)" stroke-width="2"' : ''}/>` : ''}<text x="${X(w.i) + 23}" y="204" text-anchor="middle">${w.i + 1}</text><rect class="hit" x="${X(w.i)}" y="14" width="46" height="196" data-a="bar" data-i="${w.i}" data-f="bar-${w.i}" tabindex="0" role="button" aria-label="Uge ${w.i + 1}: ${w.pct == null ? 'ingen score endnu' : w.pct + ' procent'}"/>`; }).join('')}<path d="M34 ${Y(target())}H594" stroke="var(--teal)" stroke-width="2" stroke-dasharray="6 5" pointer-events="none"/><text x="594" y="${Y(target()) - 7}" text-anchor="end">Mål ${target()} %</text></svg>
  <p class="tip" aria-live="polite">${sb ? `Uge ${sb.i + 1}, ${fmt(sb.w)}: ${sb.pct == null ? `${sb.total} handlinger planlagt.` : `${sb.pct} %, ${sb.done} af ${sb.plan} klaret.`} ${btn('openWeek', 'Åbn ugen', `data-v="${sb.w}"`, 'link')}` : 'Tryk på en uge for detaljer.'}</p>${table('Ugescore', ['Uge', 'Klaret', 'Planlagt', 'Score'], ws.map(w => [w.i + 1, w.done, w.total, w.pct == null ? '' : w.pct + ' %']))}</section>
  <section><h2>Score pr. mål</h2>${per.some(x => x.plan) ? `<ul class="hb">${per.map(x => `<li><button type="button" data-a="goal" data-id="${e(x.g.id)}"><span>${e(x.g.title)}</span><span>${x.pct == null ? 'Ikke begyndt' : `${x.pct} %, ${x.done} af ${x.plan}`}</span><i class="bar"><i style="width:${x.pct || 0}%"></i></i></button></li>`).join('')}</ul>` : `<p class="mut">Her ser du, hvilke mål der får din tid, og hvilke der halter.</p>`}</section><div class="two">${money}${sleep}</div>`;
};
const ta = (k, f, label, ph = '') => `<div class="fld"><label for="f-${f}">${label}</label><textarea id="f-${f}" rows="3" data-c="rev" data-k="${k}" data-f="${f}" placeholder="${ph}">${e(S.get(k)?.[f] || '')}</textarea></div>`;
V.refleksion = () => {
  let body;
  if (ui.rev === 'uge') { const w = ui.revWeek || (today() < firstDay() ? firstDay() : monday(add(today(), -2))), k = 'rev:w:' + w, r = S.get(k) || {}, sc = S.score(w, 7), missed = range(w, 7).flatMap(d => S.day(d)).filter(i => i.at < today() && !i.v), by = {};
    missed.forEach(i => { by[i.title] = (by[i.title] || 0) + 1; }); const worst = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
    body = stepper('revWeek', `Uge ${isoWeek(w)}`, false) + `<p class="lead">${fmt(w)} til ${fmt(add(w, 6))}. ${sc.pct == null ? 'Ingen score endnu.' : `Du klarede ${sc.pct} %, ${sc.done} af ${sc.plan}.`} ${worst && worst[1] > 1 ? `Oftest sprunget over: ${e(worst[0].replace(/\.$/, ''))}.` : ''}</p>
    <div class="two"><section>${ta(k, 'win', 'Hvad gik godt?', 'Også de små ting')}${ta(k, 'drain', 'Hvad tog din energi?')}${ta(k, 'learn', 'Hvad vil du gøre anderledes?')}</section>
    <section><h2>Tre ting til næste uge</h2>${[0, 1, 2].map(i => `<div class="fld"><label for="fo${i}">${i + 1}.</label><input id="fo${i}" data-c="focus" data-k="${k}" data-i="${i}" value="${e(r.focus?.[i] || '')}"></div>`).join('')}<div class="acts">${btn('focusTasks', 'Læg dem i næste uge', `data-k="${k}" data-w="${w}"`, 'btn pri')}</div><p class="mut">De bliver til opgaver mandag, onsdag og fredag.</p></section></div>`;
  } else { const c = curCycle(), k = 'rev:c:' + c.id, r = S.get(k) || {}, sc = S.score(c.start, 84), hit = goals();
    body = seg('cycle', c.id, cycles().map(x => [x.id, e(x.name)]), 'Vælg cyklus') + `<p class="lead">${fmt(c.start)} til ${fmt(add(c.start, 83))}. ${sc.pct == null ? 'Ingen score endnu.' : `Samlet score ${sc.pct} %.`} ${S.list('ms').filter(m => m.done && m.month >= c.start.slice(0, 7) && m.month <= add(c.start, 83).slice(0, 7)).length} milepæle nået.</p>
    <div class="two"><section>${ta(k, 'proud', 'Hvad er du mest stolt af?')}${ta(k, 'stop', 'Hvad skal du stoppe med?')}${ta(k, 'start', 'Hvad skal du begynde på?')}${ta(k, 'keep', 'Hvad skal du blive ved med?')}</section>
    <section><h2>Hvordan gik det med målene?</h2><ul class="rate">${hit.map(g => `<li><span>${e(g.title)}</span><span role="group" aria-label="${e(g.title)}">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-a="rate" data-k="${k}" data-id="${e(g.id)}" data-v="${n}" data-f="r-${e(g.id)}-${n}" aria-pressed="${(r.goals?.[g.id] || 0) >= n}" aria-label="${n} af 5">${mark}</button>`).join('')}</span></li>`).join('')}</ul></section></div>
    <section><h2>Livshjulet før og nu</h2><ul class="hb two-c">${S.list('area').map(a => `<li><button type="button" data-a="pickArea" data-id="${e(a.id)}"><span>${e(a.name)}</span><span>${a.first ?? a.score} til ${a.score}</span><i class="bar"><i style="width:${a.score * 10}%"></i>${a.first ? `<u style="left:${a.first * 10}%"></u>` : ''}</i></button></li>`).join('')}</ul><p class="mut">Stregen viser, hvor du begyndte.</p></section>`; }
  const old = Object.keys(S.docs).filter(k => /^rev:w:/.test(k) && !S.docs[k].d && (S.docs[k].win || S.docs[k].learn || S.docs[k].drain)).sort().reverse();
  return head('Refleksion', 'Kort er fint. Én sætning er bedre end ingen.', 'refleksion') + seg('rev', ui.rev, [['uge', 'Ugen'], ['cyklus', '12 uger']], 'Vælg evaluering') + body + (old.length ? `<section><h2>Tidligere uger</h2><ul class="plain">${old.map(k => `<li>${btn('openRev', `Uge ${isoWeek(k.slice(6))}`, `data-v="${k.slice(6)}"`, 'link')} <span class="mut">${e((S.docs[k].win || S.docs[k].learn || S.docs[k].drain).slice(0, 90))}</span></li>`).join('')}</ul></section>` : '');
};

/* ---------- Visning ---------- */
let lastP = 0; const lastW = {};
function render() {
  pendingRender = false;
  const f = document.activeElement?.dataset?.f, main = $('#main'), root = document.documentElement;
  if (!Object.keys(S.docs).length) { document.body.classList.add('setup'); main.innerHTML = setup(); return; }
  document.body.classList.remove('setup');
  $('#nav').innerHTML = TABS.map(([k, t]) => `<a href="#${k}" ${k === ui.tab ? 'aria-current="page"' : ''}>${icon[k]}<span>${t}</span></a>`).join('');
  $('#nav [aria-current]').dataset.on = 1;
  document.title = TABS.find(t => t[0] === ui.tab)[1] + ' · Planner 2027';
  root.style.setProperty('--p', lastP);
  main.innerHTML = `<div class="view" data-tab="${ui.tab}">${V[ui.tab]()}</div>`;
  $$('[data-w]').forEach(x => x.style.setProperty('--w', lastW[x.dataset.wid] ?? 0));
  void main.offsetHeight;
  lastP = dayP(ui.tab === 'idag' ? ui.date : today()); root.style.setProperty('--p', lastP);
  $$('[data-w]').forEach(x => { lastW[x.dataset.wid] = +x.dataset.w; x.style.setProperty('--w', x.dataset.w); });
  if (f) $(`[data-f="${CSS.escape(f)}"]`)?.focus({ preventScroll: true });
}
function route() { const t = location.hash.slice(1); const n = TABS.some(x => x[0] === t) ? t : 'overblik'; const ch = n !== ui.tab; ui.tab = n; render(); if (ch) { scrollTo(0, 0); $('#main').classList.remove('in'); void $('#main').offsetWidth; $('#main').classList.add('in'); clearTimeout(route.t); route.t = setTimeout(() => $('#main').classList.remove('in'), 320); } }
const go = t => { if (location.hash === '#' + t) route(); else location.hash = t; };
let toastT;
function toast(t, undo) { const x = $('#toast'); x.innerHTML = `<span>${e(t)}</span>${undo ? '<button type="button">Fortryd</button>' : ''}`; x.classList.add('show'); if (undo) $('button', x).onclick = () => { undo(); x.classList.remove('show'); render(); }; clearTimeout(toastT); toastT = setTimeout(() => { x.classList.remove('show'); x.innerHTML = ''; }, 7000); }

/* ---------- Ark og formularer ---------- */
const sheet = $('#sheet'); let formSave = null;
function open(t, html) { sheet.innerHTML = `<div class="sheet"><div class="sh"><h2 id="sht">${t}</h2>${btn('close', icon.close, 'aria-label="Luk"', 'ib')}</div>${html}</div>`; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
const close = () => { if (sheet.open) sheet.close(); };
sheet.addEventListener('close', () => { if (sheet.open) return; /* et nyt ark kan være åbnet i mellemtiden */ formSave = null; sheet.innerHTML = ''; if (pendingRender) render(); });
sheet.addEventListener('click', ev => { if (ev.target === sheet) close(); });
function field(f, v) {
  const id = 'x-' + f.k, val = v ?? f.def ?? '';
  const lab = `<label for="${id}">${f.l}</label>`, hint = f.h ? `<small class="mut">${f.h}</small>` : '';
  if (f.t === 'area') return `<div class="fld">${lab}<textarea id="${id}" name="${f.k}" rows="${f.r || 3}">${e(val)}</textarea>${hint}</div>`;
  if (f.t === 'select') return `<div class="fld">${lab}<select id="${id}" name="${f.k}">${f.o.map(([a, b]) => `<option value="${e(a)}" ${String(a) === String(val) ? 'selected' : ''}>${e(b)}</option>`).join('')}</select>${hint}</div>`;
  if (f.t === 'check') return `<label class="ck"><input type="checkbox" name="${f.k}" ${val ? 'checked' : ''}><span>${f.l}</span></label>`;
  if (f.t === 'multi') return `<fieldset class="fld"><legend>${f.l}</legend><div class="${f.days ? 'daysel' : 'multi'}">${f.o.map(([a, b]) => `<label class="ck"><input type="checkbox" name="${f.k}" value="${e(a)}" ${(val || []).map(String).includes(String(a)) ? 'checked' : ''}><span>${e(b)}</span></label>`).join('')}</div>${hint}</fieldset>`;
  return `<div class="fld">${lab}<input id="${id}" name="${f.k}" type="${f.t === 'num' ? 'text' : f.t || 'text'}" ${f.t === 'num' ? 'inputmode="decimal"' : ''} value="${e(f.t === 'num' && val !== '' ? String(val).replace('.', ',') : val)}" ${f.req ? 'required' : ''} autocomplete="off">${hint}</div>`;
}
const toNum = s => { s = String(s).trim().replace(/\s/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); return s === '' ? null : Number(s); };
function form(t, fields, v, onSave, onDel, pre = '') {
  open(t, `${pre}<form novalidate>${fields.map(f => field(f, v[f.k])).join('')}<p class="err" role="alert"></p><div class="acts"><button class="btn pri">Gem</button>${onDel ? btn('formDel', 'Slet', '', 'btn del') : ''}</div></form>`);
  formSave = fd => {
    const out = {};
    for (const f of fields) {
      let x = f.t === 'multi' ? fd.getAll(f.k) : f.t === 'check' ? fd.has(f.k) : fd.get(f.k)?.trim();
      if (f.t === 'num') { x = toNum(x); if (Number.isNaN(x) || (f.req && x == null)) return `Skriv et tal i "${f.l}".`; }
      if (f.t === 'date' && x && !/^20\d\d-\d\d-\d\d$/.test(x)) return `Vælg en gyldig dato i "${f.l}".`;
      if (f.req && (x === '' || x == null || (Array.isArray(x) && !x.length))) return `Udfyld "${f.l}".`;
      out[f.k] = f.days ? x.map(Number) : x;
    }
    const er = onSave(out); if (er) return er; close(); render();
  };
  sheet.onDel = onDel && (() => { close(); onDel(); });
}
function remove(key, name) { const old = { ...S.get(key) }; S.del(key); render(); toast(`${name} er slettet`, () => S.put(key, old)); }

function editTask(id, date, extra) {
  const t = id ? S.get('task:' + id) : { date: date || planDate() }; if (!t) return;
  form(id ? 'Redigér opgave' : 'Ny opgave', [{ k: 'title', l: 'Opgave', req: 1 }, { k: 'low', l: 'Let version', h: 'Det mindste, der stadig tæller.' }, { k: 'date', l: 'Dato', t: 'date', req: 1 }, { k: 'goal', l: 'Hører til målet', t: 'select', o: goalOpts() }], t,
    v => { const nid = id || uid(), was = t.done; if (was && t.goal !== v.goal) S.effect({ ...t, id: nid }, false, t.date); const keep = t.goal === v.goal ? {} : { add: undefined, step: undefined }; S.put('task:' + nid, { ...t, ...v, ...keep }); }, id && (() => { if (t.done) S.effect({ ...t, id }, false, t.date); remove('task:' + id, 'Opgaven'); }), extra);
}
function editAct(id, habit) {
  const a = id ? S.get('act:' + id) : { days: [1, 2, 3, 4, 5], from: planDate(), to: '2027-12-31', habit: !!habit }; if (!a) return;
  form(id ? 'Redigér fast handling' : habit ? 'Ny vane' : 'Ny fast handling', [{ k: 'title', l: 'Handling', req: 1 }, { k: 'low', l: 'Let version', h: 'Bruges på dage uden energi.' }, { k: 'days', l: 'Dage', t: 'multi', days: 1, req: 1, o: DAYS.map((d, i) => [i + 1, d.slice(0, 2)]) }, { k: 'goal', l: 'Hører til målet', t: 'select', o: goalOpts() }, { k: 'from', l: 'Fra', t: 'date', req: 1 }, { k: 'to', l: 'Til', t: 'date', req: 1 }, { k: 'habit', l: 'Vis under Vaner', t: 'check' }, { k: 'brk', l: 'Fortsæt også i pauseuger', t: 'check' }], a,
    v => { if (v.to < v.from) return 'Slutdatoen skal ligge efter startdatoen.'; S.put('act:' + (id || uid()), { ...a, ...v }); }, id && (() => remove('act:' + id, 'Handlingen')), id ? '<p class="mut">Ændringer gælder alle dage, også dem der er gået.</p>' : '');
}
function editMs(id, month) {
  const m = id ? S.get('ms:' + id) : { month: month || planDate().slice(0, 7) }; if (!m) return;
  const y = [...new Set([m.month, ...Array.from({ length: 12 }, (_, i) => `${firstDay().slice(0, 4)}-${String(i + 1).padStart(2, '0')}`)])].sort();
  form(id ? 'Redigér milepæl' : 'Ny milepæl', [{ k: 'title', l: 'Milepæl', req: 1 }, { k: 'month', l: 'Måned', t: 'select', o: y.map(x => [x, `${mName(x)} ${x.slice(0, 4)}`]) }, { k: 'goal', l: 'Hører til målet', t: 'select', o: goalOpts() }], m,
    v => { if (m.done && m.goal !== v.goal) S.effect({ ...m, id }, false, today()); S.put('ms:' + (id || uid()), { ...m, ...v, ...(m.goal === v.goal ? {} : { add: undefined, step: undefined }) }); }, id && (() => { if (m.done) S.effect({ ...m, id }, false, today()); remove('ms:' + id, 'Milepælen'); }));
}
const MODES = [['sum', 'Læg tal sammen (fx opsparing)'], ['last', 'Seneste tal (fx indtægt)'], ['avg', 'Gennemsnit af 7 (fx søvn)'], ['steps', 'Trin, der krydses af'], ['week', 'Antal gange om ugen'], ['weeks', 'Uger i cyklussen']];
const FITS = { sum: ['road', 'boats', 'sun'], last: ['sun', 'road'], avg: ['moon', 'sun'], steps: ['stamps', 'train', 'windows'], week: ['lemons', 'sun'], weeks: ['lights', 'basil'] };
function editGoal(id) {
  const g = id ? S.get('goal:' + id) : { mode: 'steps', widget: 'stamps', area: S.list('area')[0]?.id }; if (!g) return;
  form(id ? 'Redigér mål' : 'Nyt mål', [{ k: 'title', l: 'Mål', req: 1 }, { k: 'area', l: 'Livsområde', t: 'select', o: areaOpts() }, { k: 'why', l: 'Hvorfor er det vigtigt?', t: 'area', r: 2 }, { k: 'mode', l: 'Sådan måles det', t: 'select', o: MODES }, { k: 'widget', l: 'Illustration', t: 'select', o: Object.entries(widgets).map(([k, w]) => [k, w[0]]) }, { k: 'start', l: 'Start', t: 'num' }, { k: 'target', l: 'Mål i tal', t: 'num' }, { k: 'unit', l: 'Enhed', h: 'Fx kr., timer eller gange' }, { k: 'stepsT', l: 'Trin, ét pr. linje', t: 'area', r: 4, h: 'Bruges kun, når målet måles i trin.' }], { ...g, stepsT: (g.steps || []).map(s => s.t).join('\n') },
    v => { const names = v.stepsT.split('\n').map(x => x.trim()).filter(Boolean); delete v.stepsT;
      if (v.mode === 'steps' && !names.length) return 'Skriv mindst ét trin.';
      if (['sum', 'last', 'avg', 'week'].includes(v.mode) && !(v.target > 0)) return 'Skriv et mål i tal, der er større end 0.';
      const old = g.steps || [], same = names.length === old.length; v.steps = names.map((t, i) => ({ t, done: (old.find(s => s.t === t) || (same ? old[i] : null))?.done || false }));
      if (!FITS[v.mode].includes(v.widget)) v.widget = FITS[v.mode][0];
      const o = { ...g, ...v }; if (g.plan && g.target !== v.target) o.plan = g.plan.map(x => Math.round(x * v.target / g.target)); S.put('goal:' + (id || uid()), o); },
    id && (() => remove('goal:' + id, 'Målet')));
}
function editArea(id) { const a = id ? S.get('area:' + id) : { score: 5 }; form(id ? 'Redigér område' : 'Nyt område', [{ k: 'name', l: 'Navn', req: 1 }, { k: 'score', l: 'Tilfredshed fra 1 til 10', t: 'num', req: 1 }], a, v => { const s = clamp(Math.round(v.score), 1, 10), n = id || uid(); S.put('area:' + n, { ...a, ...v, score: s, first: a.first ?? s }); ui.area = n; }, id && (() => { if (S.list('area').length < 4) return toast('Livshjulet skal have mindst tre områder.'); remove('area:' + id, 'Området'); })); }
function editCycle(id) { const c = S.get('cycle:' + id); form('Redigér cyklus', [{ k: 'name', l: 'Navn', req: 1 }, { k: 'theme', l: 'Fokus', t: 'area', r: 2 }, { k: 'start', l: 'Startdato', t: 'date', req: 1, h: 'Rykkes til mandagen i den uge.' }], c, v => { v.start = monday(v.start); const clash = cycles().some(x => x.id !== id && Math.abs(diff(x.start, v.start)) < 84); if (clash) return 'Datoen overlapper en anden cyklus.'; S.put('cycle:' + id, { ...c, ...v }); }); }
function editTop(id) { const t = S.get('top:' + id); form('Redigér prioritet', [{ k: 'title', l: 'Prioritet', req: 1 }, { k: 'sub', l: 'Kort beskrivelse' }, { k: 'goals', l: 'Mål', t: 'multi', o: goals().map(g => [g.id, g.title]) }], t, v => S.put('top:' + id, { ...t, ...v })); }
function logForm(id) { const g = goal(id); form(e(g.title), [{ k: 'v', l: g.mode === 'avg' ? `Hvor mange ${e(g.unit || '')}?` : g.mode === 'sum' ? `Hvor meget vil du lægge til (${e(g.unit || '')})?` : `Nyt tal (${e(g.unit || '')})`, t: 'num', req: 1, h: g.mode === 'sum' ? 'Skriv et minus foran for at trække fra.' : '' }, { k: 'date', l: 'Dato', t: 'date', req: 1 }], { date: today() },
  v => { if (g.mode === 'avg' && (v.v < 0 || v.v > 24)) return 'Skriv et tal mellem 0 og 24.'; const k = 'log:' + (g.mode === 'sum' ? uid() : `${id}-${v.date}`), old = S.get(k); S.put(k, { goal: id, ...v }); toast('Gemt', () => old ? S.put(k, old) : S.del(k)); }); }
function goalSheet(id) {
  const g = goal(id); if (!g) return; const ms = S.list('ms').filter(m => m.goal === id), acts = S.list('act').filter(a => a.goal === id && a.to >= today()), logs = S.logs(id).reverse().slice(0, 12), next = S.list('task').filter(t => t.goal === id && !t.done).sort((a, b) => a.date < b.date ? -1 : 1).slice(0, 4);
  open(e(g.title), `<p class="lead">${goalText(g)}</p>${art(g)}${g.why ? `<p class="why">${e(g.why)}</p>` : ''}<div class="acts">${quick(g)}${btn('editGoal', 'Redigér mål', `data-id="${e(id)}"`)}</div>
  ${g.mode === 'steps' ? `<h3>Trin</h3><ul class="rows">${g.steps.map((s, i) => `<li class="row" data-on="${s.done}"><button type="button" class="chk" data-a="step" data-id="${e(id)}" data-i="${i}" data-sheet="1" aria-pressed="${s.done}" aria-label="${e(s.t)}">${mark}</button><b class="txt">${e(s.t)}</b></li>`).join('')}</ul>` : ''}
  <h3>Milepæle</h3>${ms.length ? `<ul class="rows">${ms.map(msRow).join('')}</ul>` : '<p class="mut">Ingen endnu.</p>'}
  <h3>Handlinger</h3><ul class="plain">${acts.map(a => `<li>${btn('editAct', e(a.title), `data-id="${e(a.id)}"`, 'link')} <span class="mut">${a.days.length === 7 ? 'hver dag' : a.days.map(d => DAYS[d - 1].slice(0, 3).toLowerCase()).join(', ')}</span></li>`).join('')}${next.map(t => `<li>${btn('editTask', e(t.title), `data-id="${e(t.id)}"`, 'link')} <span class="mut">${fmt(t.date, { day: 'numeric', month: 'short' })}</span></li>`).join('') || (acts.length ? '' : '<li class="mut">Ingen endnu.</li>')}</ul>
  ${logs.length ? `<h3>Historik</h3><ul class="plain logs">${logs.map(l => `<li><span>${fmt(l.date)}${l.src ? ', ' + e(l.src) : ''}</span><b>${num(l.v)}</b>${l.src && !l.hk ? '' : btn('delLog', icon.close, `data-id="${e(l.id)}" data-g="${e(id)}" aria-label="Slet ${num(l.v)} fra ${fmt(l.date)}"`, 'ib')}</li>`).join('')}</ul>` : ''}`);
  $$('[data-w]', sheet).forEach(x => x.style.setProperty('--w', x.dataset.w));
}
function itemSheet(d) {
  const i = S.day(d.at).find(x => x.kind === d.kind && x.id === d.id); if (!i) return;
  const a = `data-kind="${i.kind}" data-id="${e(i.id)}" data-at="${i.at}"`, pre = `<p class="lead">${cap(fmt(i.at, { weekday: 'long', day: 'numeric', month: 'long' }))}</p>${i.low ? `<p><strong>Let version:</strong> ${e(i.low)}</p>` : ''}<div class="acts">${i.v ? btn('check', 'Markér som ikke klaret', a + ' data-sheet="1"') : `${btn('check', 'Klaret', a + ' data-sheet="1"', 'btn pri')}${i.low ? btn('checkLow', 'Klarede den lette', a) : ''}`}${i.kind === 'act' ? btn('skip', 'Spring over denne dag', a) : btn('tomorrow', 'Flyt en dag', a)}</div>`;
  if (i.kind === 'task') editTask(i.id, null, pre); else open(e(i.title), pre + `<div class="acts">${btn('editAct', 'Redigér handlingen', `data-id="${e(i.id)}"`)}</div><p class="mut">En oversprunget dag tæller ikke med i scoren.</p>`);
}

/* ---------- Opsætning ---------- */
const cfg0 = () => { const c = load(LS.sync, {}), h = location.hostname; return { owner: c.owner || (h.endsWith('.github.io') ? h.split('.')[0] : ''), repo: c.repo || 'planner-2027-data' }; };
const tokenUrl = o => `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: 'Planner 2027', description: 'Synkronisering mellem mine enheder', ...(o ? { target_name: o } : {}), expires_in: '366', contents: 'write' })}`;
const connectForm = () => { const c = cfg0(); return `<form id="connect" novalidate><ol class="how"><li><a href="${e(tokenUrl(c.owner))}" target="_blank" rel="noopener">Opret en nøgle på GitHub</a>. Det meste er udfyldt på forhånd.</li><li>Vælg <strong>Only select repositories</strong> og derefter <strong>${e(c.repo)}</strong>.</li><li>Tryk <strong>Generate token</strong>, og kopiér nøglen hertil.</li></ol>
  <div class="fld"><label for="tok">Din nøgle</label><input id="tok" name="token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"><small class="mut">Den gemmes kun på denne enhed.</small></div>
  <details ${c.owner ? '' : 'open'}><summary>GitHub-bruger og repo</summary>${field({ k: 'owner', l: 'Bruger' }, c.owner)}${field({ k: 'repo', l: 'Privat repo' }, c.repo)}</details><p class="err" role="alert"></p><div class="acts"><button class="btn pri">Forbind</button></div></form>`; };
const setup = () => `<div class="hero">${scene()}</div><div class="setupbox"><h1>Benvenuto</h1><p class="lead">Forbind planneren med dit private repo, så hentes din plan, og dine enheder følges ad.</p>${connectForm()}<details><summary>Andre muligheder</summary><p class="mut">Uden synkronisering bliver alt på denne enhed.</p><div class="acts">${btn('import', 'Åbn sikkerhedskopi')}${btn('blank', 'Begynd med en tom planner')}</div></details></div>`;
function blank() {
  ['Helbred', 'Økonomi', 'Karriere', 'Kærlighed', 'Venner', 'Familie', 'Fritid', 'Hjem'].forEach((name, o) => S.put('area:' + o, { name, score: 5, first: 5, o }));
  ['2027-01-04', '2027-04-05', '2027-07-05', '2027-10-04'].forEach((start, i) => S.put('cycle:' + (i + 1), { name: `Cyklus ${i + 1}`, theme: '', start, o: i + 1 }));
  [1, 2, 3].forEach(o => S.put('top:' + o, { title: `Prioritet ${o}`, sub: 'Tryk for at redigere', goals: [], o })); S.put('cfg', { target: 85 });
}
async function connect(f) {
  const er = $('.err', f), b = $('.btn.pri', f), c = { token: f.token.value.trim(), owner: f.owner.value.trim(), repo: f.repo.value.trim() };
  if (!c.token || !c.owner || !c.repo) { er.textContent = c.token ? 'Udfyld bruger og repo.' : 'Indsæt din nøgle først.'; return; }
  b.textContent = 'Forbinder…'; er.textContent = '';
  const s = new Sync(c);
  try { // Skriver en lille post, så manglende skriveadgang opdages med det samme
    await s.run(() => S.docs, d => { S.docs = d; S.cache = {}; });
    S.docs['meta'] = { t: today(), u: Math.max(Date.now(), (S.docs.meta?.u || 0) + 1) };
    await s.run(() => S.docs, d => S.replace(d));
    S.replace(S.docs); save(LS.docs, S.docs); save(LS.sync, c); sync = s; close(); render(); setSync('ok', 'Synkroniseret'); toast('Forbundet. Dine ændringer følger med på alle enheder.');
  } catch (x) { S.replace(load(LS.docs, {})); er.textContent = x.message; b.textContent = 'Forbind'; }
}
const hk = () => { const l = S.list('hk').sort((a, b) => a.id < b.id ? 1 : -1)[0]; return !l ? 'Der er ikke modtaget søvn endnu.' : l.v ? `Senest modtaget: <strong>${num(l.v)} timer</strong> for natten til ${fmt(l.id)}.` : `Natten til ${fmt(l.id)} kunne ikke bruges. ${e(l.e)}`; };
function settings() {
  const th = load(LS.theme, 'auto');
  open('Indstillinger', `<h3>Udseende</h3>${seg('theme', th, [['auto', 'Automatisk'], ['light', 'Lys'], ['dark', 'Mørk']], 'Udseende')}
  <h3>Synkronisering</h3><p class="syncline" data-sync="${syncState.s}"><i></i><span class="sync-t">${e(syncState.t)}</span></p>${sync ? `<div class="acts">${btn('syncNow', 'Synkronisér nu')}${btn('newKey', 'Skift nøgle')}${btn('disconnect', 'Afbryd på denne enhed')}</div>` : connectForm()}
  ${sync ? `<h3>Apple Health</h3><p>${hk()}</p><p class="mut">Søvnen sendes af en genvej på din iPhone. Et tal, du selv logger, bliver ikke overskrevet.</p>` : ''}
  <h3>Ugens mål</h3><div class="fld"><label for="tg">Score, du sigter efter: <output id="tgo">${target()}</output> %</label><input type="range" id="tg" min="50" max="100" step="5" value="${target()}" data-c="target"></div>
  <h3>Sikkerhedskopi</h3><div class="acts">${btn('export', 'Hent kopi')}${btn('import', 'Åbn kopi')}</div><p class="mut">En kopi flettes med det, du har. Den nyeste ændring vinder.</p>
  <h3>Få den som app</h3><p><strong>iPhone:</strong> Åbn siden i Safari, tryk Del, og vælg Føj til hjemmeskærm.</p><p><strong>Mac:</strong> Åbn siden i Safari, og vælg Arkiv, Føj til Dock.</p>`);
}
function theme() { const t = load(LS.theme, 'auto'), d = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme:dark)').matches); document.documentElement.classList.toggle('dark', d); $('meta[name=theme-color]').content = d ? '#2a1c40' : '#fff4e2'; }

/* ---------- Handlinger ---------- */
const find = d => S.day(d.at).find(x => x.kind === d.kind && x.id === d.id);
const A = {
  close, settings, form: null,
  go: d => go(d.v), check(d) { const i = find(d); if (!i) return; S.setDone(i, d.at, i.v ? 0 : S.get('low:' + d.at) && i.low ? 2 : 1); if (d.sheet) close(); render(); },
  checkLow(d) { S.setDone(find(d), d.at, 2); close(); render(); },
  skip(d) { const k = `skip:${d.at}:${d.id}`; S.put(k, { v: 1 }); S.del(`check:${d.at}:${d.id}`); close(); render(); toast('Sprunget over', () => S.del(k)); },
  tomorrow(d) { const t = S.get('task:' + d.id), n = add(t.date < today() ? today() : t.date, 1); S.patch('task:' + d.id, { date: n }); close(); render(); toast('Flyttet til ' + fmt(n), () => S.patch('task:' + d.id, { date: t.date })); },
  moveLate() { const l = S.list('task').filter(t => t.date < today() && !t.done); l.forEach(t => S.patch('task:' + t.id, { date: today() })); render(); toast(`${l.length} flyttet`, () => l.forEach(t => S.patch('task:' + t.id, { date: t.date }))); },
  star(d) { const ids = dayPrio(d.at).top.map(i => i.id), on = ids.includes(d.id); if (!on && ids.length >= 3) return toast('Højst tre. Fjern stjernen fra en anden først.'); S.put('prio:' + d.at, { ids: on ? ids.filter(x => x !== d.id) : [...ids, d.id] }); render(); },
  low(d) { const k = 'low:' + ui.date; S.get(k) ? S.del(k) : S.put(k, { v: 1 }); render(); },
  item: itemSheet, goal: d => goalSheet(d.id), log: d => logForm(d.id), editGoal: d => editGoal(d.id), editTask: d => editTask(d.id, d.date), editAct: d => editAct(d.id, d.habit), editMs: d => editMs(d.id, d.month), editArea: d => editArea(d.id), editTop: d => editTop(d.id), editCycle: d => editCycle(d.id),
  delLog(d) { const old = S.get('log:' + d.id); S.del('log:' + d.id); render(); goalSheet(d.g); toast('Slettet', () => S.put('log:' + d.id, old)); },
  step(d) { const g = S.get('goal:' + d.id), on = !g.steps[d.i].done; S.step(d.id, +d.i, on); render(); if (sheet.open) goalSheet(d.id); else toast(`Nået: ${g.steps[d.i].t}`, () => S.step(d.id, +d.i, !on)); },
  ms(d) { const m = { ...S.get('ms:' + d.id), id: d.id }, on = !m.done; S.patch('ms:' + d.id, { done: on ? today() : null }); S.effect(m, on, today()); render(); if (sheet.open) goalSheet(m.goal); },
  area(d) { ui.area = d.id; render(); }, pickArea(d) { ui.area = d.id; go('overblik'); setTimeout(() => $('.wheelsec')?.scrollIntoView({ block: 'center' }), 60); },
  view(d) { ui.plan = d.v; render(); }, cycle(d) { ui.cycle = d.v; ui.bar = null; render(); }, rev(d) { ui.rev = d.v; render(); }, bar(d) { ui.bar = +d.i; render(); },
  tip(d, el) { const t = el.closest('section').querySelector('.tip'); t.textContent = d.t; },
  openCycle(d) { ui.cycle = d.id; ui.plan = 'cyklus'; render(); scrollTo(0, 0); }, openWeek(d) { ui.planDate = d.v; ui.plan = 'uge'; go('plan'); scrollTo(0, 0); }, openMonth(d) { ui.month = d.v; ui.monthSet = 1; ui.plan = 'maaned'; render(); scrollTo(0, 0); }, openDay(d) { ui.date = d.v; go('idag'); scrollTo(0, 0); },
  day(d) { ui.date = +d.v ? add(ui.date, +d.v) : today(); render(); }, week(d) { ui.planDate = +d.v ? add(monday(planDate()), 7 * d.v) : today(); render(); }, hab(d) { const b = ui.habDate || (today() < firstDay() ? firstDay() : today()); ui.habDate = +d.v ? add(b, 7 * d.v) : today(); render(); },
  month(d) { const m = ui.monthSet ? ui.month : planDate().slice(0, 7); ui.monthSet = 1; ui.month = +d.v ? add(m + '-15', 30 * d.v).slice(0, 7) : today().slice(0, 7); render(); },
  revWeek(d) { const w = ui.revWeek || (today() < firstDay() ? firstDay() : monday(add(today(), -2))); ui.revWeek = add(w, 7 * d.v); render(); }, openRev(d) { ui.rev = 'uge'; ui.revWeek = d.v; render(); scrollTo(0, 0); },
  rate(d) { const g = S.get(d.k)?.goals || {}; S.patch(d.k, { goals: { ...g, [d.id]: g[d.id] === +d.v ? 0 : +d.v } }); render(); },
  focusTasks(d) { flush(); const f = S.get(d.k)?.focus || [], old = [0, 1, 2].map(i => S.get(`task:f-${d.w}-${i}`)); if (!f.some(x => x?.trim())) return toast('Skriv mindst én ting først.'); f.forEach((t, i) => { const k = `task:f-${d.w}-${i}`; if (t?.trim()) S.put(k, { goal: '', low: '', ...(S.get(k) || { date: add(d.w, 7 + i * 2) }), title: t.trim() }); else S.del(k); }); render(); toast('Lagt i næste uge', () => old.forEach((o, i) => o ? S.put(`task:f-${d.w}-${i}`, o) : S.del(`task:f-${d.w}-${i}`))); },
  formDel: () => sheet.onDel?.(), theme(d) { save(LS.theme, d.v); theme(); settings(); }, syncNow: () => { hkAt = 0; doSync(); }, newKey() { open('Skift nøgle', connectForm()); },
  disconnect() { open('Afbryd på denne enhed?', `<p>Nøglen fjernes fra enheden. Dine data bliver liggende både her og på GitHub.</p><div class="acts">${btn('disconnectYes', 'Afbryd', '', 'btn pri')}${btn('settings', 'Behold')}</div>`); },
  disconnectYes() { localStorage.removeItem(LS.sync); sync = null; setSync('local', 'Kun på denne enhed'); close(); },
  blank() { blank(); render(); },
  export() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ v: 1, docs: S.docs })], { type: 'application/json' })); a.download = `planner-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
  import() { const f = document.createElement('input'); f.type = 'file'; f.accept = '.json,application/json'; f.onchange = async () => { try { const j = JSON.parse(await f.files[0].text()); if (!j.docs || typeof j.docs !== 'object' || Object.values(j.docs).some(x => !x || typeof x.u !== 'number')) throw 0; S.replace(merge(S.docs, j.docs)); save(LS.docs, S.docs); queueSync(); close(); render(); toast('Kopien er hentet ind.'); } catch { toast('Filen er ikke en sikkerhedskopi fra planneren.'); } }; f.click(); },
};
document.addEventListener('click', ev => { const b = ev.target.closest('[data-a]'); if (!b || b.disabled) return; const f = A[b.dataset.a]; if (f) { flush(); f({ ...b.dataset }, b); } });
document.addEventListener('keydown', ev => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('g[data-a],rect[data-a]')) { ev.preventDefault(); A[ev.target.dataset.a]({ ...ev.target.dataset }, ev.target); } });
document.addEventListener('submit', ev => { ev.preventDefault(); if (ev.target.id === 'connect') return connect(ev.target); const er = formSave?.(new FormData(ev.target)); if (er) $('.err', ev.target).textContent = er; });
// Tekstfelter gemmes løbende
let pend = new Map(), pendT;
const flush = () => { clearTimeout(pendT); const p = pend; pend = new Map(); p.forEach(f => f()); };
document.addEventListener('input', ev => { const t = ev.target, c = t.dataset.c; if (!c) return; const { k, f, i, id } = t.dataset, v = t.value;
  if (c === 'areaScore') { $('#ascore').textContent = v; return; } if (c === 'target') { $('#tgo').textContent = v; return; }
  pend.set(k + (f || i || ''), () => { if (c === 'note') v.trim() ? S.put(k, { t: v }) : S.del(k); if (c === 'rev') S.patch(k, { [f]: v }); if (c === 'focus') { const a = [...(S.get(k)?.focus || ['', '', ''])]; a[i] = v; S.patch(k, { focus: a }); } });
  clearTimeout(pendT); pendT = setTimeout(flush, 500); });
document.addEventListener('change', ev => { const t = ev.target; if (t.dataset.c === 'areaScore') { S.patch('area:' + t.dataset.id, { score: +t.value }); ui.area = t.dataset.id; render(); } if (t.dataset.c === 'target') { S.patch('cfg', { target: +t.value }); render(); } });
document.addEventListener('focusout', () => setTimeout(() => { flush(); if (pendingRender) softRender(); }, 50));
function wake() { if (document.visibilityState !== 'visible') { flush(); if (sync && syncState.s === 'wait') doSync(); return; } if (today() !== day0) { if (ui.date === day0) ui.date = today(); day0 = today(); softRender(); } if (sync) doSync(); }
document.addEventListener('visibilitychange', wake); addEventListener('online', wake); addEventListener('pagehide', flush); addEventListener('hashchange', () => { flush(); route(); });
addEventListener('storage', ev => { if (ev.key === LS.docs) { S.replace(load(LS.docs, {})); softRender(); } if (ev.key === LS.theme) theme(); });
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', theme);
setInterval(() => { if (document.visibilityState === 'visible') wake(); }, 60000);

theme();
{ const c = load(LS.sync, null); if (c?.token) sync = new Sync(c); }
$('#gear').innerHTML = icon.gear; $('#cloud').insertAdjacentHTML('afterbegin', icon.sync);
route(); setSync(syncState.s, syncState.t); if (sync) doSync();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
