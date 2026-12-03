// Budget math for Pastel Budget. Pure functions with no DOM access, so they can be tested in Node.

export const THRESHOLD = 50;   // red at $50 or more over the daily budget

const pad = n => String(n).padStart(2, '0');
const sum = list => list.reduce((s, x) => s + x, 0);

export const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const fromKey = k => { const [y, m, d = 1] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const daysInMonth = d => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
export const dayIndex = d => (d.getDay() + 6) % 7;            // Monday = 0
export const weekStart = d => addDays(d, -dayIndex(d));

export const net = list => list.reduce((s, t) => s + (t.type === 'spend' ? t.amount : -t.amount), 0);

export function status(spent, budget) {
  const over = spent - budget;
  return over >= THRESHOLD ? 'red' : over > 0.005 ? 'yellow' : 'ok';
}

// A month's plan is a list of changes, [{ from: dayOfMonth, amount }], oldest first.
// A month with no plan of its own inherits the latest amount from the most recent earlier month.
export function monthPlan(data, ym) {
  if (data.months[ym]?.length) return data.months[ym];
  const earlier = Object.keys(data.months).filter(k => k < ym && data.months[k].length).sort();
  if (!earlier.length) return null;
  return [{ from: 1, amount: data.months[earlier.at(-1)].at(-1).amount }];
}

// Daily budgets for a month, indexed by day of month (index 0 unused).
// Each change spreads what's left of its amount over the days from that change to the month's end.
export function monthDailies(plan, year, month) {
  const n = new Date(year, month + 1, 0).getDate();
  const out = new Array(n + 1).fill(0);
  let used = 0;
  plan.forEach((c, i) => {
    const end = i + 1 < plan.length ? plan[i + 1].from - 1 : n;
    const per = Math.max(0, c.amount - used) / (n - c.from + 1);
    for (let d = c.from; d <= end; d++) { out[d] = per; used += per; }
  });
  return out;
}

// Change this month's money from today on. Days already gone keep their budgets.
export function setMonthAmount(data, today, amount) {
  const ym = monthKey(today), day = today.getDate();
  const plan = (monthPlan(data, ym) || []).filter(c => c.from < day).map(c => ({ ...c }));
  plan.push({ from: plan.length ? day : 1, amount });
  data.months[ym] = plan;
}

export function createLedger(data) {
  const byDate = new Map();
  for (const t of data.tx) {
    if (!byDate.has(t.date)) byDate.set(t.date, []);
    byDate.get(t.date).push(t);
  }
  const dailies = new Map();
  const start = data.startDate;

  const txOn = k => byDate.get(k) || [];
  const netOn = k => net(txOn(k));

  // Days before the person started using the app have no budget.
  function dayBudget(d) {
    if (!start || dateKey(d) < start) return 0;
    const ym = monthKey(d);
    if (!dailies.has(ym)) {
      const plan = monthPlan(data, ym);
      dailies.set(ym, plan ? monthDailies(plan, d.getFullYear(), d.getMonth()) : null);
    }
    const arr = dailies.get(ym);
    return arr ? arr[d.getDate()] : 0;
  }

  function span(from, days) {
    let budget = 0, spent = 0;
    for (let i = 0; i < days; i++) {
      const d = addDays(from, i);
      budget += dayBudget(d);
      spent += netOn(dateKey(d));
    }
    return { budget, spent, diff: spent - budget };
  }

  function week(today) {
    const ws = weekStart(today), ti = dayIndex(today);
    const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const budgets = days.map(dayBudget);
    const nets = days.map(d => netOn(dateKey(d)));
    const prevDiff = sum(nets.slice(0, ti)) - sum(budgets.slice(0, ti));   // positive = over so far
    const daily = budgets[ti], daysLeft = 7 - ti;
    return {
      days, budgets, nets, ti, prevDiff, daily, daysLeft,
      aim: daily - prevDiff / daysLeft,
      todayNet: nets[ti],
      weekly: sum(budgets),
      weekSpent: sum(nets),
      soFarDiff: prevDiff + nets[ti] - daily
    };
  }

  function pastWeeks(today, limit = 12) {
    if (!start) return [];
    const out = [], first = weekStart(fromKey(start));
    for (let ws = addDays(weekStart(today), -7); ws >= first && out.length < limit; ws = addDays(ws, -7)) {
      out.push({ start: ws, ...span(ws, 7) });
    }
    return out;
  }

  function pastMonths(today) {
    if (!start) return [];
    const out = [], first = fromKey(start.slice(0, 7));
    for (let m = new Date(today.getFullYear(), today.getMonth() - 1, 1); m >= first; m = new Date(m.getFullYear(), m.getMonth() - 1, 1)) {
      out.push({ month: m, ...span(m, daysInMonth(m)) });
    }
    return out;
  }

  function categoryTotals(from, days) {
    const totals = {};
    for (let i = 0; i < days; i++) {
      for (const t of txOn(dateKey(addDays(from, i)))) {
        if (t.type === 'spend') totals[t.cat] = (totals[t.cat] || 0) + t.amount;
      }
    }
    return totals;
  }

  const daysWithTx = () => [...byDate.keys()].sort().reverse();

  return { txOn, netOn, dayBudget, span, week, pastWeeks, pastMonths, categoryTotals, daysWithTx };
}
