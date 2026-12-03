import * as B from './budget.js';

const STORE_KEY = 'pastel-budget-v1';
const VERSION = '1.0.0';

const CATS = { food: 'Food', fun: 'Entertainment', gas: 'Gas', essentials: 'Essentials', misc: 'Misc' };
// Targets around the dial: angle in degrees, 0 = straight right, negative = up. Misc sits in the middle.
const TARGETS = [
  { id: 'food', ang: -64 }, { id: 'fun', ang: -32 }, { id: 'misc', ang: 0 },
  { id: 'gas', ang: 32 }, { id: 'essentials', ang: 64 }, { id: 'income', ang: 180 }
];
const STAGE = { w: 340, h: 330, cx: 170, cy: 165, r: 134, size: 46 };
const ARM_PX = 60;                      // sideways distance before a target is chosen
const RING_R = 92, CIRC = 2 * Math.PI * RING_R;

const ICONS = {
  add: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  history: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" stroke-width="3"/>',
  budget: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15.5 2.8a9 9 0 0 1 5.7 5.7h-5.7z"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  food: '<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M9.5 7.5c0-1.5 1-2 1-3.5M13.5 7.5c0-1.5 1-2 1-3.5"/>',
  fun: '<path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z"/><path d="M14 7.5v1.5M14 11.2v1.6M14 15v1.5"/>',
  gas: '<path d="M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M4 20h11M5 10h9"/><path d="M14 8l3 2v7a1.5 1.5 0 0 0 3 0V9l-2-2"/>',
  essentials: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  misc: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
  income: '<path d="M12 4v13M6 11l6 6 6-6M5 20h14"/>'
};
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n, dec = 2) => (n < -0.004 ? '−' : '') + '$' +
  Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const fmtDate = (d, opts) => d.toLocaleDateString('en-US', opts);
const fmtTime = iso => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const targetName = id => id === 'income' ? 'Money in' : CATS[id];

/* ---------- storage (this phone only) ---------- */
const blank = () => ({ version: 1, startDate: null, months: {}, tx: [], nextId: 1 });
const isValid = d => d && typeof d === 'object' && d.months && typeof d.months === 'object' && Array.isArray(d.tx);
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE_KEY));
    if (isValid(d)) return d;
  } catch { /* fall through to a fresh start */ }
  return blank();
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); }
  catch { toast('Couldn’t save. Your phone may be out of storage.'); }
}
let data = load();
let L = B.createLedger(data);
const changed = () => { save(); L = B.createLedger(data); };
navigator.storage?.persist?.().catch(() => {});

const ui = { tab: 'add', dollars: 0, cents: 0, histDays: 10, dayKey: B.dateKey(new Date()), dragging: false };
const amount = () => ui.dollars + ui.cents / 100;

/* ---------- views ---------- */
const views = {
  add() {
    const t = new Date();
    if (!B.monthPlan(data, B.monthKey(t))) return setupView(t);
    const w = L.week(t), st = B.status(w.todayNet, w.daily);
    const chip = w.prevDiff > 0.005 ? `<span class="chip debt">−${money(w.prevDiff)} this week</span>`
      : w.prevDiff < -0.005 ? `<span class="chip credit">+${money(-w.prevDiff)} saved this week</span>`
      : `<span class="chip neutral">${w.ti === 0 ? 'New week' : 'On budget'}</span>`;
    const bubbles = TARGETS.map(tg => {
      const a = tg.ang * Math.PI / 180;
      const x = STAGE.cx + STAGE.r * Math.cos(a) - STAGE.size / 2, y = STAGE.cy + STAGE.r * Math.sin(a) - STAGE.size / 2;
      return `<button type="button" class="bubble c-${tg.id}" data-target="${tg.id}" style="left:${x}px;top:${y}px"
        aria-label="${tg.id === 'income' ? 'Log as money in' : 'Spend on ' + CATS[tg.id]}">${icon(tg.id)}</button>`;
    }).join('');
    return `
      <header class="home-head"><div><p class="eyebrow">${fmtDate(t, { weekday: 'long', month: 'short', day: 'numeric' })}</p><h1>Today</h1></div>${chip}</header>
      <div class="stats">
        <div class="stat"><span class="lbl">Budget</span><span class="num">${money(w.daily)}</span></div>
        <div class="stat"><span class="lbl">Aim for</span><span class="num">${money(Math.max(0, w.aim))}</span></div>
        <div class="stat"><span class="lbl">Spent</span><span class="pill s-${st}">${money(w.todayNet)}</span></div>
      </div>
      <div class="dial-zone" id="dial-zone">
        <div class="stage-box" id="stage-box">
          <div class="stage" id="stage">
            ${bubbles}
            <div class="dial" id="dial" tabindex="0" role="slider" aria-label="Amount. Up and down arrows change it." aria-valuemin="0" aria-valuenow="0">
              <svg class="ring" viewBox="0 0 200 200" aria-hidden="true">
                <circle class="base" cx="100" cy="100" r="${RING_R}"/>
                <circle class="pending" id="ring-pending" cx="100" cy="100" r="${RING_R}" stroke-dasharray="0 ${CIRC}"/>
                <circle class="spent s-${st}" id="ring-spent" cx="100" cy="100" r="${RING_R}" stroke-dasharray="${(w.daily > 0 ? Math.min(1, Math.max(0, w.todayNet / w.daily)) : 0) * CIRC} ${CIRC}"/>
              </svg>
              <div class="val"><span class="cur">$</span><span class="dol" id="dol">0</span><span class="cents" id="cents" aria-label="Cents">.00</span></div>
              <div class="dial-hint" id="dial-hint">Hold and slide up</div>
            </div>
          </div>
        </div>
        <button type="button" class="clear" id="clear">Clear amount</button>
      </div>`;
  },

  history() {
    const t = new Date(), todayK = B.dateKey(t), yestK = B.dateKey(B.addDays(t, -1));
    const w = L.week(t);
    const recRow = (title, sub, d) => `<div class="rec"><div>${title}<small>${sub}</small></div>
      <span class="pill ${d > 0.005 ? 's-red' : 's-saved'}">${d > 0.005 ? 'Over ' + money(d) : 'Under ' + money(-d)}</span></div>`;
    const months = L.pastMonths(t).map(m => recRow(fmtDate(m.month, { month: 'long', year: 'numeric' }),
      `Spent ${money(m.spent)} of ${money(m.budget)}`, m.diff)).join('');
    const weekLabel = ws => `${fmtDate(ws, { month: 'short', day: 'numeric' })} – ${fmtDate(B.addDays(ws, 6), { month: 'short', day: 'numeric' })}`;
    const weeks = [recRow(weekLabel(w.days[0]), 'This week, so far', w.soFarDiff),
      ...L.pastWeeks(t).map(p => recRow(weekLabel(p.start), `Spent ${money(p.spent)} of ${money(p.budget)}`, p.diff))].join('');

    const row = x => {
      const inc = x.type === 'in';
      return `<button type="button" class="tx" data-id="${x.id}"><span class="badge c-${inc ? 'income' : x.cat}">${icon(inc ? 'income' : x.cat)}</span>
        <span class="what">${inc ? 'Money in' : CATS[x.cat]}<small>${fmtTime(x.ts)}</small>${x.note ? `<span class="note">“${esc(x.note)}”</span>` : ''}</span>
        <span class="amt ${inc ? 'plus' : ''}">${inc ? '+' : '−'}${money(x.amount)}</span></button>`;
    };
    const keys = L.daysWithTx().filter(k => k !== todayK);
    keys.unshift(todayK);
    const shown = keys.slice(0, ui.histDays);
    const days = shown.map(k => {
      const d = B.fromKey(k), list = L.txOn(k).slice().sort((a, b) => b.ts.localeCompare(a.ts));
      const budget = L.dayBudget(d), n = B.net(list);
      const title = k === todayK ? 'Today' : k === yestK ? 'Yesterday' : fmtDate(d, { weekday: 'long' });
      return `<section class="card day">
        <div class="row"><div><h3>${title}</h3><span class="lbl">${fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' })} · budget ${money(budget)}</span></div>
          <span class="pill s-${B.status(n, budget)}">${money(n)}</span></div>
        ${list.length ? list.map(row).join('') : '<p class="empty-note">Nothing logged yet.</p>'}
      </section>`;
    }).join('');

    return `<header><p class="eyebrow">Tap an entry to edit it</p><h1>History</h1></header>
      ${months ? `<h2 class="sec">Months</h2><section class="card recs">${months}</section>` : ''}
      <h2 class="sec">Weeks</h2><section class="card recs">${weeks}</section>
      <h2 class="sec">Days</h2>${days}
      ${keys.length > shown.length ? '<button type="button" class="more" id="more-days">Show earlier days</button>' : ''}`;
  },

  budget() {
    const t = new Date();
    const plan = B.monthPlan(data, B.monthKey(t));
    if (!plan) return setupView(t);
    const w = L.week(t);
    const monthName = fmtDate(t, { month: 'long' });
    const max = Math.max(w.daily * 1.7, ...w.nets.slice(0, w.ti + 1), 1);
    const cols = w.days.map((d, i) => {
      const future = i > w.ti, v = w.nets[i];
      const h = future ? 4 : Math.max(4, v / max * 100);
      return `<div class="col ${i === w.ti ? 'today' : ''}">
        ${future ? '' : `<span class="v">${money(v, 0)}</span>`}
        <div class="b ${future ? 'future' : 's-' + B.status(v, w.budgets[i])}" style="height:${h}%"></div>
        <span class="dname">${fmtDate(d, { weekday: 'short' })}</span></div>`;
    }).join('');
    const left = w.weekly - w.weekSpent;
    const byCat = L.categoryTotals(w.days[0], 7);
    const catMax = Math.max(...Object.values(byCat), 1);
    const catRows = Object.keys(CATS).filter(k => byCat[k]).sort((a, b) => byCat[b] - byCat[a]).map(k =>
      `<div class="catbar"><span class="badge c-${k}">${icon(k)}</span>
        <div><div>${CATS[k]}</div><div class="track2"><i class="c-${k}" style="width:${byCat[k] / catMax * 100}%"></i></div></div>
        <span class="num">${money(byCat[k], 0)}</span></div>`).join('');
    const daysLeft = B.daysInMonth(t) - t.getDate() + 1;
    return `<header><p class="eyebrow">${fmtDate(t, { month: 'long', year: 'numeric' })}</p><h1>Budget</h1></header>
      <form class="card money" id="money-form">
        <div class="row"><label class="lbl" for="monthly" style="color:inherit">Money for ${monthName}</label>
          <input id="monthly" type="number" inputmode="decimal" min="0" step="0.01" value="${plan.at(-1).amount}"></div>
        <p>${money(L.dayBudget(t))} a day for the rest of ${monthName} (${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}, including today). Changes apply from today on.</p>
      </form>
      <div class="tiles">
        <div class="tile w"><span class="lbl">This week</span><span class="num">${money(w.weekly)}</span></div>
        <div class="tile d"><span class="lbl">Each day from today</span><span class="num">${money(w.daily)}</span></div>
      </div>
      <section class="card">
        <div class="row"><span class="lbl">Left this week</span><span class="pill ${left < 0 ? 's-red' : 's-ok'}">${money(left)}</span></div>
        <div class="chart">${cols}
          <div class="limit" style="bottom:calc(${w.daily / max} * (100% - 20px) + 22px)"><span>${money(w.daily, 0)}/day</span></div>
        </div>
      </section>
      <section class="card">
        <div class="row" style="margin-bottom:6px"><span class="lbl">Spent by category this week</span></div>
        ${catRows || '<p class="empty-note">Nothing spent yet this week.</p>'}
      </section>`;
  },

  settings() {
    const t = new Date(), plan = B.monthPlan(data, B.monthKey(t));
    return `<header><p class="eyebrow">Preferences</p><h1>Settings</h1></header>
      <section class="card">
        <div class="field"><span>Money for the month<small>Change it on the Budget tab</small></span><span class="val">${plan ? money(plan.at(-1).amount, 0) : 'Not set'}</span></div>
        <div class="field"><span>Daily budget<small>What’s left ÷ days left in the month</small></span><span class="val">From calendar</span></div>
        <div class="field"><span>End of month<small>Recorded in History, never carried over</small></span><span class="val">No carry-over</span></div>
        <div class="field"><span>Week starts on</span><span class="val">Monday</span></div>
        <div class="field"><span>Warning colours<small>Yellow when over, red at $50 or more over</small></span><span class="val">$50</span></div>
        <div class="field"><span>Data<small>Nothing leaves your phone</small></span><span class="val">On this iPhone</span></div>
      </section>
      <h2 class="sec">Backup</h2>
      <div class="actions">
        <button type="button" id="export">Save a backup file</button>
        <button type="button" id="import">Restore from a backup file</button>
        <button type="button" class="danger" id="erase">Erase all data</button>
      </div>
      <p class="version">Pastel Budget ${VERSION} · ${data.tx.length} ${data.tx.length === 1 ? 'entry' : 'entries'}</p>`;
  }
};

function setupView(t) {
  const monthName = fmtDate(t, { month: 'long' });
  return `<form class="setup" id="setup-form">
      <p class="eyebrow">Welcome</p>
      <h1>How much can you spend in ${monthName}?</h1>
      <p>Your daily budget will be this amount ÷ ${B.daysInMonth(t)} days, and your week runs Monday to Sunday. You can change it any time on the Budget tab.</p>
      <input id="setup-amt" type="number" inputmode="decimal" min="1" step="0.01" placeholder="$3,000" required aria-label="Money for ${monthName}">
      <button type="submit" class="btn">Start budgeting</button>
    </form>`;
}

/* ---------- rendering ---------- */
const TABS = [['add', 'Add'], ['history', 'History'], ['budget', 'Budget'], ['settings', 'Settings']];
$('#tabs').innerHTML = TABS.map(([id, name]) =>
  `<button type="button" class="tab" role="tab" data-tab="${id}"><span class="ic">${icon(id)}</span>${name}</button>`).join('');

function render() {
  $('#view').innerHTML = views[ui.tab]();
  document.querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', t.dataset.tab === ui.tab));
  if ($('#dial')) { fitStage(); updDial(); bindDial(); }
}

// Scale the dial and its arc of targets to fit narrow or short screens
function fitStage() {
  const box = $('#stage-box'), zone = $('#dial-zone'), view = $('#view');
  if (!box) return;
  const availH = view.clientHeight - zone.offsetTop - 44;
  const s = Math.max(0.72, Math.min(1, zone.clientWidth / STAGE.w, availH / STAGE.h));
  box.style.width = STAGE.w * s + 'px';
  box.style.height = STAGE.h * s + 'px';
  $('#stage').style.transform = `scale(${s})`;
}
addEventListener('resize', fitStage);

/* ---------- the dial ---------- */
function updDial(hot) {
  const dial = $('#dial'); if (!dial) return;
  const a = amount(), has = a > 0, w = L.week(new Date());
  const dol = ui.dollars.toLocaleString('en-US');
  $('#dol').textContent = dol;
  $('#dol').style.fontSize = dol.length <= 3 ? '' : dol.length <= 5 ? '40px' : '32px';
  $('#cents').textContent = '.' + String(ui.cents).padStart(2, '0');
  dial.classList.toggle('has', has);
  $('#stage').classList.toggle('has', has);
  dial.setAttribute('aria-valuenow', a.toFixed(2));
  dial.setAttribute('aria-valuetext', money(a));
  $('#dial-hint').textContent = hot ? targetName(hot) : has ? 'Slide to a category' : 'Hold and slide up';
  $('#clear').classList.toggle('on', has);
  const spentFrac = w.daily > 0 ? Math.min(1, Math.max(0, w.todayNet / w.daily)) : 0;
  const pendFrac = w.daily > 0 ? Math.min(1 - spentFrac, a / w.daily) : 0;
  const p = $('#ring-pending');
  p.setAttribute('stroke-dasharray', `${pendFrac * CIRC} ${CIRC}`);
  p.setAttribute('stroke-dashoffset', `${-spentFrac * CIRC}`);
  // A zero-length arc would still draw its round cap as a dot
  p.style.visibility = pendFrac > 0.002 ? '' : 'hidden';
  $('#ring-spent').style.visibility = spentFrac > 0.002 ? '' : 'hidden';
}

function setHot(id) {
  document.querySelectorAll('.bubble').forEach(b => b.classList.toggle('hot', b.dataset.target === id));
  $('#stage')?.classList.toggle('armed', !!id);
}
function setTint(dx) {
  const t = $('#tint');
  const p = amount() > 0 ? Math.max(0, Math.min(1, (Math.abs(dx) - 15) / (ARM_PX - 15))) : 0;
  t.className = 'tint ' + (dx > 0 ? 'spend' : 'in');
  t.style.opacity = p;
  $('#view').classList.toggle('tinted', p > 0);
}
function clearTint() { const t = $('#tint'); t.style.opacity = 0; t.className = 'tint'; $('#view').classList.remove('tinted'); }

// The target nearest the thumb's direction from the dial's centre, on the side it has moved to
function nearestTarget(e, dx) {
  if (dx < 0) return 'income';
  const r = $('#dial').getBoundingClientRect();
  const ang = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
  let best = 'misc', bestD = Infinity;
  for (const tg of TARGETS) {
    if (tg.id === 'income') continue;
    const d = Math.abs(ang - tg.ang);
    if (d < bestD) { bestD = d; best = tg.id; }
  }
  return best;
}

function bindDial() {
  const dial = $('#dial'), cents = $('#cents');
  let g = null;
  const start = (e, mode) => {
    e.preventDefault(); e.stopPropagation();
    g = { mode, x0: e.clientX, ly: e.clientY, lt: performance.now(), acc: 0, hot: null };
    ui.dragging = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    dial.classList.add('active');
    if (mode === 'cents') cents.classList.add('active');
  };
  dial.addEventListener('pointerdown', e => start(e, 'dollars'));
  cents.addEventListener('pointerdown', e => start(e, 'cents'));

  dial.addEventListener('pointermove', e => {
    if (!g) return;
    const now = performance.now(), dt = Math.max(1, now - g.lt), dy = g.ly - e.clientY;
    g.ly = e.clientY; g.lt = now;
    const dx = e.clientX - g.x0;
    // Sideways past the threshold: lock the amount and aim at a target
    if (amount() > 0 && Math.abs(dx) >= ARM_PX) g.hot = nearestTarget(e, dx);
    else if (Math.abs(dx) < ARM_PX * 0.75) g.hot = null;
    setHot(g.hot); setTint(dx);
    if (g.hot || Math.abs(dx) > 30) { updDial(g.hot); return; }
    if (g.mode === 'cents') {
      g.acc += dy / 5;
      const step = Math.trunc(g.acc); g.acc -= step;
      ui.cents = Math.max(0, Math.min(99, ui.cents + step));
    } else {
      const speed = Math.min(1.2, Math.abs(dy) / dt);   // px per ms, capped so a flick can't run away
      g.acc += dy * (0.12 + 1.6 * speed * speed);        // faster slide = bigger jumps
      const step = Math.trunc(g.acc); g.acc -= step;
      ui.dollars = Math.max(0, Math.min(99999, ui.dollars + step));
    }
    updDial();
  });
  const end = () => {
    if (!g) return;
    const hot = g.hot; g = null; ui.dragging = false;
    dial.classList.remove('active'); cents.classList.remove('active');
    clearTint(); setHot(null);
    if (hot) commit(hot); else updDial();
  };
  dial.addEventListener('pointerup', end);
  dial.addEventListener('pointercancel', end);

  dial.addEventListener('keydown', e => {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowUp') { e.preventDefault(); ui.dollars = Math.min(99999, ui.dollars + step); updDial(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); ui.dollars = Math.max(0, ui.dollars - step); updDial(); }
  });
}

function commit(target) {
  const a = Math.round(amount() * 100) / 100;
  if (!(a > 0)) return toast('Hold the circle and slide up first');
  const now = new Date(), inc = target === 'income';
  data.tx.push({ id: data.nextId++, date: B.dateKey(now), ts: now.toISOString(), amount: a,
    type: inc ? 'in' : 'spend', cat: inc ? null : target, note: '' });
  changed();
  ui.dollars = 0; ui.cents = 0;
  render();
  toast(inc ? `Money in · ${money(a)}` : `${CATS[target]} · spent ${money(a)}`);
}

/* ---------- toast ---------- */
let toastTimer;
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button type="button" id="toast-act">${esc(action.label)}</button>` : '');
  t.classList.toggle('has-action', !!action);
  if (action) $('#toast-act').onclick = () => { action.run(); t.classList.remove('show'); };
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), action ? 4500 : 1800);
}

/* ---------- edit sheet ---------- */
let editing = null;
function openSheet(id) {
  const x = data.tx.find(t => t.id === id); if (!x) return;
  editing = { x, cat: x.cat };
  const inc = x.type === 'in';
  const when = new Date(x.ts);
  $('#sheet').innerHTML = `<span class="grab"></span>
    <h3>${inc ? 'Money in' : 'Edit spend'} · ${fmtDate(when, { weekday: 'short', month: 'short', day: 'numeric' })}, ${fmtTime(x.ts)}</h3>
    <div><label for="e-amt">Amount</label><input id="e-amt" type="number" inputmode="decimal" min="0.01" step="0.01" value="${x.amount.toFixed(2)}" required></div>
    ${inc ? '' : `<div><label>Category</label><div class="cats">
      ${Object.entries(CATS).map(([id, n]) => `<button type="button" class="cat" data-ecat="${id}" aria-pressed="${x.cat === id}"><span class="dot c-${id}">${icon(id)}</span>${n}</button>`).join('')}
    </div></div>`}
    <div><label for="e-note">Note</label><input id="e-note" type="text" maxlength="80" placeholder="e.g. Costco" value="${esc(x.note || '')}"></div>
    <div class="btns"><button type="button" class="btn-del" id="e-del">Delete</button><button type="submit" class="btn-save">Save</button></div>`;
  $('#sheet').classList.add('on'); $('#backdrop').classList.add('on');
}
function closeSheet() { $('#sheet').classList.remove('on'); $('#backdrop').classList.remove('on'); editing = null; $('#sheet').blur(); }
$('#backdrop').addEventListener('click', closeSheet);
$('#sheet').addEventListener('click', e => {
  const c = e.target.closest('[data-ecat]');
  if (c) {
    editing.cat = c.dataset.ecat;
    document.querySelectorAll('[data-ecat]').forEach(b => b.setAttribute('aria-pressed', b.dataset.ecat === editing.cat));
  }
  if (e.target.closest('#e-del')) {
    const x = editing.x, i = data.tx.indexOf(x);
    data.tx.splice(i, 1);
    changed(); closeSheet(); render();
    toast('Entry deleted', { label: 'Undo', run: () => { data.tx.splice(i, 0, x); changed(); render(); } });
  }
});
$('#sheet').addEventListener('submit', e => {
  e.preventDefault();
  const { x } = editing, a = parseFloat($('#e-amt').value);
  if (!(a > 0)) return toast('Enter an amount above $0');
  x.amount = Math.round(a * 100) / 100;
  if (x.type === 'spend') x.cat = editing.cat;
  x.note = $('#e-note').value.trim();
  changed(); closeSheet(); render(); toast('Saved');
});

/* ---------- backup ---------- */
async function exportData() {
  const name = `pastel-budget-${B.dateKey(new Date())}.json`;
  const file = new File([JSON.stringify(data, null, 1)], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Pastel Budget backup' }); return; }
    catch (err) { if (err.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('#import-file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!isValid(d)) throw new Error('not a backup');
    data = { ...blank(), ...d };
    changed(); ui.tab = 'add'; render();
    toast(`Restored ${data.tx.length} entries`);
  } catch {
    toast('That file isn’t a Pastel Budget backup');
  }
});
let eraseArmed = null;
function erase(btn) {
  if (!eraseArmed) {
    btn.textContent = 'Tap again to erase everything';
    eraseArmed = setTimeout(() => { eraseArmed = null; btn.textContent = 'Erase all data'; }, 4000);
    return;
  }
  clearTimeout(eraseArmed); eraseArmed = null;
  data = blank(); changed(); ui.tab = 'add'; render(); toast('All data erased');
}

/* ---------- wiring ---------- */
$('#tabs').addEventListener('click', e => {
  const t = e.target.closest('[data-tab]'); if (!t) return;
  ui.tab = t.dataset.tab; render(); $('#view').scrollTop = 0;
});
$('#view').addEventListener('click', e => {
  const b = e.target.closest('[data-target]');
  if (b) return amount() > 0 ? commit(b.dataset.target) : toast('Hold the circle and slide up first');
  if (e.target.closest('#clear')) { ui.dollars = 0; ui.cents = 0; return updDial(); }
  if (e.target.closest('#more-days')) { ui.histDays += 14; return render(); }
  if (e.target.closest('#export')) return exportData();
  if (e.target.closest('#import')) return $('#import-file').click();
  const er = e.target.closest('#erase'); if (er) return erase(er);
  const t = e.target.closest('[data-id]'); if (t) openSheet(+t.dataset.id);
});
$('#view').addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'setup-form') {
    const v = parseFloat($('#setup-amt').value);
    if (!(v > 0)) return;
    const now = new Date();
    data.startDate ||= B.dateKey(now);
    B.setMonthAmount(data, now, Math.round(v * 100) / 100);
    changed(); render();
  }
  if (e.target.id === 'money-form') $('#monthly').blur();
});
$('#view').addEventListener('change', e => {
  if (e.target.id !== 'monthly') return;
  const v = parseFloat(e.target.value);
  if (!(v >= 0)) return render();
  const now = new Date();
  B.setMonthAmount(data, now, Math.round(v * 100) / 100);
  changed(); render();
  toast(`${fmtDate(now, { month: 'long' })} updated`);
});

// Pick up a new day if the app stays open past midnight
function checkDay() {
  const k = B.dateKey(new Date());
  if (k === ui.dayKey) return;
  ui.dayKey = k; L = B.createLedger(data);
  if (!ui.dragging && !editing) render();
}
setInterval(checkDay, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDay(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

render();
