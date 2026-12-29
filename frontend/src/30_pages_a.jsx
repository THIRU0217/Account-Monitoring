/* =====================================================================
   DASHBOARD + TARGETS
   ===================================================================== */
const gridY = { color:'rgba(17,27,46,.06)' };
function RevExpChart({ series, year }) {
  const config = {
    type:'bar',
    data:{ labels:MONTHS, datasets:[
      { label:'Revenue (ex-GST)', data:series.map(r => Math.round(r.revenue)), backgroundColor:COLORS.navy, borderRadius:8, maxBarThickness:22 },
      { label:'Expenses', data:series.map(r => Math.round(r.expenses)), backgroundColor:COLORS.gold, borderRadius:8, maxBarThickness:22 },
      { type:'line', label:'Profit', data:series.map(r => Math.round(r.profit)), borderColor:COLORS.teal, backgroundColor:COLORS.teal, tension:.35, pointRadius:3.5, borderWidth:2.5 },
    ] },
    options:{ responsive:true, maintainAspectRatio:false, interaction:{ mode:'index', intersect:false },
      scales:{ x:{ grid:{ display:false }, ticks:{ maxRotation:0 } }, y:{ ticks:{ callback:moneyTick }, grid:gridY } },
      plugins:{ legend:{ position:'bottom' }, tooltip:{ callbacks:{ label:moneyTip } } } },
  };
  return <ChartCanvas config={config} height={280} label={`Revenue, expenses and profit by month for ${year}`} />;
}
function TargetChart({ series, year }) {
  const config = {
    type:'bar',
    data:{ labels:MONTHS, datasets:[
      { label:'Revenue (ex-GST)', data:series.map(r => Math.round(r.revenue)), backgroundColor:COLORS.violet, borderRadius:8, maxBarThickness:24, order:2 },
      { type:'line', label:'Sales target', data:series.map(r => r.target === null ? null : Math.round(r.target)), borderColor:COLORS.coral, backgroundColor:COLORS.coral, borderDash:[7, 5], borderWidth:2.5, pointRadius:4, pointHoverRadius:6, tension:.15, spanGaps:false, order:1 },
    ] },
    options:{ responsive:true, maintainAspectRatio:false, interaction:{ mode:'index', intersect:false },
      scales:{ x:{ grid:{ display:false }, ticks:{ maxRotation:0 } }, y:{ ticks:{ callback:moneyTick }, grid:gridY } },
      plugins:{ legend:{ position:'bottom' }, tooltip:{ callbacks:{ label:ctx => ctx.parsed.y === null ? ' No target set' : moneyTip(ctx) } } } },
  };
  return <ChartCanvas config={config} height={280} label={`Monthly revenue against sales target for ${year}`} />;
}

function TargetCard({ db, range, stats, eff, sug, go }) {
  const t = today(), live = range.end >= t && range.start <= t;
  const suggested = suggestFor(sug, range);
  if (eff) {
    const pct = stats.revenue / eff.value * 100, remaining = Math.max(0, eff.value - stats.revenue);
    const daysLeft = range.end >= t ? diffDays(range.start > t ? range.start : t, range.end) + 1 : 0;
    const color = pct >= 100 ? COLORS.emerald : pct >= 60 ? COLORS.gold : COLORS.coral;
    return (
      <div className="card flex h-full flex-col">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="h-title">Target progress</h2>
          <Tag tone={eff.source === 'set' ? 'gold' : 'slate'}>{eff.source === 'set' ? 'Set by admin' : 'Pro-rated'}</Tag>
        </div>
        <div className="flex items-center gap-5">
          <Ring pct={pct} color={color} size={124}>
            <div><div className="text-2xl font-extrabold text-navy">{Math.round(pct)}%</div><div className="text-[10px] font-bold uppercase tracking-wider text-muted">achieved</div></div>
          </Ring>
          <dl className="min-w-0 flex-1 space-y-2 text-sm">
            <div className="flex justify-between gap-2"><dt className="text-muted">Target</dt><dd className="font-bold text-navy">{inr(eff.value)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Achieved</dt><dd className="font-bold text-teal-700">{inr(stats.revenue)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Remaining</dt><dd className="font-bold text-rose-600">{inr(remaining)}</dd></div>
          </dl>
        </div>
        <div className="mt-4 rounded-2xl bg-navy p-4 text-sm text-white">
          {remaining <= 0 ? <span className="font-semibold text-gold-light">Target achieved for this period. Great work.</span>
            : daysLeft > 0 ? <span><b className="text-gold-light">{inr(remaining / daysLeft)}</b> per day needed over the next <b>{daysLeft}</b> day{daysLeft > 1 ? 's' : ''}.</span>
            : <span className="text-white/80">This period has ended. {inr(remaining)} short of target.</span>}
        </div>
        <button onClick={() => go('targets')} className="btn btn-soft mt-4 self-start"><Icon name="target" size={15} />Manage targets</button>
      </div>
    );
  }
  return (
    <div className="card flex h-full flex-col">
      <div className="mb-3 flex items-center justify-between"><h2 className="h-title">Target progress</h2><Tag tone="slate">No target set</Tag></div>
      {suggested > 0 ? (
        <>
          <div className="rounded-2xl bg-gradient-to-br from-gold/20 to-gold/5 p-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gold-dark"><Icon name="spark" size={15} />Smart suggestion</div>
            <div className="mt-1 text-3xl font-extrabold text-navy">{inr(suggested)}</div>
            <p className="mt-1 text-xs text-muted">Based on your expenses and recent revenue, aiming for a {Math.round(sug.margin)}% profit margin.</p>
          </div>
          <p className="mt-3 text-sm text-muted">Revenue so far: <b className="text-navy">{inr(stats.revenue)}</b></p>
        </>
      ) : <p className="text-sm text-muted">Add some invoices and expenses and the app will suggest a target automatically.</p>}
      <button onClick={() => go('targets')} className="btn btn-primary mt-auto self-start"><Icon name="target" size={15} />Set a target</button>
    </div>
  );
}

/* ---------- customisable dashboard: the sections a person can hide and the charts they can add ---------- */
const DASH_SECTIONS = [
  ['metrics', 'Key figures', 'Revenue, collected, outstanding and net profit'], ['quick', 'Quick totals', 'Invoice count, sq.ft billed, average invoice, open proformas'],
  ['target', 'Target progress', 'The ring for the chosen dates'], ['revexp', 'Revenue vs expenses chart', 'Month by month'],
  ['targetchart', 'Revenue vs target chart', 'Month by month'], ['mix', 'Revenue by billing type', 'Factory and interior job work'],
  ['pending', 'Pending payments', 'Bills still to be paid'], ['recent', 'Recent invoices', 'The latest bills'],
  ['partners', 'Partner profit share', 'Net profit split between the three partners (admin only)'],
];
const STYLE_NAMES = { bar:'Bar', line:'Line', pie:'Pie', doughnut:'Donut' };
const DASH_CHARTS = {
  rev_vs_exp:{ name:'Revenue vs expenses', text:'What you earned and spent each month.', styles:['bar', 'line'], monthly:true },
  billed_vs_collected:{ name:'Sales vs money collected', text:'What you billed and what customers have paid, each month.', styles:['bar', 'line'], monthly:true },
  rev_vs_target:{ name:'Revenue vs target', text:'Each month\'s revenue against the sales target you set.', styles:['bar', 'line'], monthly:true },
  exp_by_cat:{ name:'Where the money goes', text:'Expenses by category for the dates chosen above.', styles:['doughnut', 'pie', 'bar'] },
  top_customers:{ name:'Top customers', text:'Your five biggest customers by revenue for the dates chosen above.', styles:['bar', 'pie', 'doughnut'] },
};
const PALETTE = [COLORS.navy, COLORS.gold, COLORS.teal, COLORS.coral, COLORS.violet, COLORS.emerald, COLORS.amber, COLORS.sky];

function monthlyConfig(kind, style, series) {
  const line = style === 'line';
  const set = (label, key, color) => ({ type:line ? 'line' : 'bar', label, data:series.map(r => Math.round(r[key])), ...(line ? { borderColor:color, backgroundColor:color, tension:.3, pointRadius:3.5, borderWidth:2.5 } : { backgroundColor:color, borderRadius:8, maxBarThickness:22 }) });
  let datasets;
  if (kind === 'rev_vs_exp') datasets = [set('Revenue (ex-GST)', 'revenue', COLORS.navy), set('Expenses', 'expenses', COLORS.gold)];
  else if (kind === 'billed_vs_collected') datasets = [set('Sales billed (incl. GST)', 'billed', COLORS.navy), set('Money collected', 'collected', COLORS.teal)];
  else datasets = [set('Revenue (ex-GST)', 'revenue', COLORS.violet), { type:'line', label:'Sales target', data:series.map(r => r.target === null ? null : Math.round(r.target)), borderColor:COLORS.coral, backgroundColor:COLORS.coral, borderDash:[7, 5], borderWidth:2.5, pointRadius:4, tension:.15, spanGaps:false }];
  return { type:line ? 'line' : 'bar', data:{ labels:MONTHS, datasets },
    options:{ responsive:true, maintainAspectRatio:false, interaction:{ mode:'index', intersect:false }, scales:{ x:{ grid:{ display:false }, ticks:{ maxRotation:0 } }, y:{ ticks:{ callback:moneyTick }, grid:gridY } },
      plugins:{ legend:{ position:'bottom' }, tooltip:{ callbacks:{ label:ctx => ctx.parsed.y === null ? ' No target set' : moneyTip(ctx) } } } } };
}
function shareConfig(style, rows) { // rows: [[name, amount]]
  const pie = style === 'pie' || style === 'doughnut';
  const labels = rows.map(r => r[0]), data = rows.map(r => Math.round(r[1]));
  if (pie) return { type:style, data:{ labels, datasets:[{ data, backgroundColor:PALETTE, borderWidth:0, hoverOffset:6 }] },
    options:{ responsive:true, maintainAspectRatio:false, cutout:style === 'doughnut' ? '62%' : 0, plugins:{ legend:{ position:'bottom' }, tooltip:{ callbacks:{ label:c => ` ${c.label}: ${inr(c.parsed)}` } } } } };
  return { type:'bar', data:{ labels, datasets:[{ label:'Amount', data, backgroundColor:PALETTE, borderRadius:8, maxBarThickness:26 }] },
    options:{ indexAxis:'y', responsive:true, maintainAspectRatio:false, scales:{ x:{ ticks:{ callback:moneyTick }, grid:gridY }, y:{ grid:{ display:false } } }, plugins:{ legend:{ display:false }, tooltip:{ callbacks:{ label:c => ` ${inr(c.parsed.x)}` } } } } };
}

function MyChart({ chart, db, range, series, stats, year }) {
  const info = DASH_CHARTS[chart.kind];
  if (!info) return null;
  const style = info.styles.includes(chart.type) ? chart.type : info.styles[0];
  let rows = null, config, when;
  if (info.monthly) { config = monthlyConfig(chart.kind, style, series); when = `Monthly · ${year}`; }
  else {
    if (chart.kind === 'exp_by_cat') { const by = {}; db.expenses.filter(e => e.date >= range.start && e.date <= range.end).forEach(e => { by[e.cat] = (by[e.cat] || 0) + num(e.amount); }); rows = Object.entries(by).sort((a, b) => b[1] - a[1]); }
    else rows = stats.topCustomers;
    rows = rows.filter(r => r[1] > 0).slice(0, 8);
    config = shareConfig(style, rows); when = rangeLabel(range, db.settings.fyStart);
  }
  const title = chart.title || info.name;
  const empty = rows && rows.length === 0;
  return (
    <section className="card" aria-label={title}>
      <div className="mb-3 flex items-center justify-between gap-2"><h2 className="h-title">{title}</h2><Tag tone="slate">{when}</Tag></div>
      {empty ? <p className="py-10 text-center text-sm text-muted">Nothing to show for these dates yet.</p> : <ChartCanvas config={config} height={260} label={`${title}, ${when}`} />}
    </section>
  );
}

function CustomizeModal({ layout, onSave, onClose }) {
  const [hide, setHide] = useState(layout.hide || []), [charts, setCharts] = useState(layout.charts || []), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const newId = () => 'c' + Math.random().toString(16).slice(2, 8);
  const add = kind => setCharts(c => [...c, { id:newId(), kind, type:DASH_CHARTS[kind].styles[0], title:'' }]);
  const upd = (id, p) => setCharts(c => c.map(x => x.id === id ? { ...x, ...p } : x));
  const move = (i, d) => setCharts(c => { const n = [...c], j = i + d; if (j < 0 || j >= n.length) return c; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const save = async () => { setBusy(true); setErr(''); try { await onSave({ hide, charts }); onClose(); } catch (e) { setErr(e.message); setBusy(false); } };
  return (
    <Modal open onClose={onClose} title="Customize dashboard" wide>
      <h2 className="pr-10 text-xl font-extrabold tracking-tight text-navy">Customize your dashboard</h2>
      <p className="mt-1 text-sm text-muted">Only you see these changes. Choose what to show and add the charts you like.</p>

      <p className="mb-2 mt-5 text-xs font-bold uppercase tracking-wider text-muted">Show on the dashboard</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {DASH_SECTIONS.map(([id, label, text]) => (
          <label key={id} className="flex items-start gap-3 rounded-2xl bg-sand/70 px-3 py-2.5 text-sm">
            <input type="checkbox" className="mt-1" checked={!hide.includes(id)} onChange={e => setHide(h => e.target.checked ? h.filter(x => x !== id) : [...h, id])} />
            <span><b className="text-navy">{label}</b><span className="block text-xs text-muted">{text}</span></span>
          </label>))}
      </div>

      <p className="mb-2 mt-6 text-xs font-bold uppercase tracking-wider text-muted">My charts ({charts.length})</p>
      {charts.length === 0 ? <p className="rounded-2xl bg-sand/70 p-4 text-sm text-muted">No charts added yet. Pick one below.</p> : (
        <ul className="space-y-2">
          {charts.map((c, i) => { const info = DASH_CHARTS[c.kind]; return (
            <li key={c.id} className="rounded-2xl bg-sand/70 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-navy">{info.name}</b>
                <span className="ml-auto flex items-center gap-1">
                  <button type="button" aria-label={`Move ${info.name} up`} disabled={i === 0} onClick={() => move(i, -1)} className="btn btn-ghost !px-3 !py-1.5 disabled:opacity-30"><Icon name="chevL" size={14} className="rotate-90" /></button>
                  <button type="button" aria-label={`Move ${info.name} down`} disabled={i === charts.length - 1} onClick={() => move(i, 1)} className="btn btn-ghost !px-3 !py-1.5 disabled:opacity-30"><Icon name="chevR" size={14} className="rotate-90" /></button>
                  <button type="button" onClick={() => setCharts(x => x.filter(y => y.id !== c.id))} className="btn btn-danger-ghost !px-3 !py-1.5"><Icon name="trash" size={14} />Remove</button>
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <Seg label={`Chart style for ${info.name}`} value={c.type} onChange={v => upd(c.id, { type:v })} options={info.styles.map(v => ({ v, label:STYLE_NAMES[v] }))} />
                <input aria-label={`Title for ${info.name}`} className="input !w-64" maxLength={60} placeholder={`Title (optional): ${info.name}`} value={c.title} onChange={e => upd(c.id, { title:e.target.value })} />
              </div>
            </li>); })}
        </ul>)}

      <p className="mb-2 mt-6 text-xs font-bold uppercase tracking-wider text-muted">Add a chart</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {Object.entries(DASH_CHARTS).map(([kind, info]) => (
          <button key={kind} type="button" disabled={charts.length >= 12} onClick={() => add(kind)} className="flex items-start gap-3 rounded-2xl border border-line bg-white p-3 text-left hover:border-gold disabled:opacity-40">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-navy/[.07] text-navy"><Icon name="plus" size={16} /></span>
            <span><b className="text-navy">{info.name}</b><span className="block text-xs text-muted">{info.text}</span><span className="mt-1 block text-[11px] font-semibold text-gold-dark">{info.styles.map(s => STYLE_NAMES[s]).join(' · ')}</span></span>
          </button>))}
      </div>

      {err && <p role="alert" className="mt-4 text-sm font-semibold text-rose-600">{err}</p>}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} onClick={save} className="btn btn-primary">{busy ? 'Saving…' : 'Save dashboard'}</button>
        <button type="button" onClick={onClose} className="btn btn-soft">Cancel</button>
        <button type="button" onClick={() => { setHide([]); setCharts([]); }} className="btn btn-ghost ml-auto">Reset to standard</button>
      </div>
    </Modal>
  );
}

function PartnerShare({ partners, profit, revenue, go }) {
  // the last partner takes the rounding, so the three amounts always add up to the net profit
  const total = Math.round(profit * 100) / 100;
  let used = 0;
  const rows = partners.map((p, i) => {
    const amount = i === partners.length - 1 ? Math.round((total - used) * 100) / 100 : Math.round(total * p.share) / 100;
    used += amount;
    return { ...p, amount, margin:revenue ? Math.round(amount / revenue * 1000) / 10 : 0 };
  });
  return (
    <section className="card" aria-labelledby="ps-h">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div><h2 id="ps-h" className="h-title">Partner profit share</h2><p className="text-sm text-muted">{profit < 0 ? 'Loss' : 'Net profit'} of <b className={profit < 0 ? 'text-rose-600' : 'text-navy'}>{inr2(total)}</b> for the period above</p></div>
        <button onClick={() => go('settings')} className="text-sm font-semibold text-gold-dark hover:underline">Edit partners</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {rows.map((p, i) => (
          <div key={i} className="rounded-2xl border border-line p-4">
            <div className="flex items-center justify-between gap-2"><span className="min-w-0 truncate font-bold text-navy">{p.name}</span><Tag tone="navy">{p.share}%</Tag></div>
            <div className={`mt-2 text-2xl font-extrabold tabular-nums ${p.amount < 0 ? 'text-rose-600' : 'text-navy'}`}>{inr2(p.amount)}</div>
            <div className="mt-0.5 text-xs text-muted">{p.margin}% of revenue</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function DashboardPage({ db, range, setRange, openInv, go, onRemind, notice, layout, onSaveLayout }) {
  const fy = db.settings.fyStart;
  const [customize, setCustomize] = useState(false);
  const hide = layout.hide || [], show = id => !hide.includes(id), custom = layout.charts || [];
  const stats = useMemo(() => rangeStats(db, range.start, range.end), [db, range]);
  const eff = useMemo(() => effectiveTarget(db, range.start, range.end), [db, range]);
  const sug = useMemo(() => suggestMonthly(db), [db]);
  const year = parseD(range.start).getFullYear();
  const series = useMemo(() => monthlySeries(db, year), [db, year]);
  const pending = useMemo(() => pendingList(db).slice(0, 6), [db]);
  const recent = useMemo(() => [...db.invoices].sort((a, b) => b.date.localeCompare(a.date) || String(b.no).localeCompare(String(a.no))).slice(0, 6), [db]);
  const sqftRev = sum(stats.inv.filter(x => isFactory(x.inv.mode)), x => x.c.taxable); // factory bills
  const itemRev = stats.revenue - sqftRev; // interior bills
  const rate = stats.billed ? Math.round(stats.collected / stats.billed * 100) : 0;
  const margin = stats.revenue ? Math.round(stats.profit / stats.revenue * 100) : 0;
  const mixConfig = {
    type:'doughnut',
    data:{ labels:['Factory job work', 'Interior job work'], datasets:[{ data:[Math.round(sqftRev), Math.round(itemRev)], backgroundColor:[COLORS.navy, COLORS.gold], borderWidth:0, hoverOffset:6 }] },
    options:{ responsive:true, maintainAspectRatio:false, cutout:'68%', plugins:{ legend:{ position:'bottom' }, tooltip:{ callbacks:{ label:c => ` ${c.label}: ${inr(c.parsed)}` } } } },
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <RangePicker range={range} setRange={setRange} fyStart={fy} />
        <div className="ml-auto flex flex-wrap gap-2"><button onClick={() => setCustomize(true)} className="btn btn-soft"><Icon name="sliders" size={15} />Customize</button><button onClick={notice} className="btn btn-soft"><Icon name="bell" size={15} />Today's focus</button></div>
      </div>

      {show('metrics') && <div className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4">
        <StatChip icon="trend" tone="navy" label="Revenue (ex-GST)" value={inr(stats.revenue)} sub={eff ? <span><b className="text-navy">{Math.round(stats.revenue / eff.value * 100)}%</b> of {inr(eff.value)} target</span> : `${stats.count} invoices in this period`} />
        <StatChip icon="wallet" tone="teal" label="Collected" value={inr(stats.collected)} sub={<span><b className="text-navy">{rate}%</b> of {inr(stats.billed)} billed</span>} />
        <StatChip icon="receipt" tone="coral" label="Outstanding" value={inr(stats.outstanding)} sub={`${stats.openCount} invoice${stats.openCount === 1 ? '' : 's'} open`} />
        <StatChip icon="spark" tone="gold" label="Net profit" value={<span className={stats.profit < 0 ? 'text-rose-600' : ''}>{inr(stats.profit)}</span>} sub={`Expenses ${inr(stats.expenses)} · margin ${margin}%`} />
      </div>}

      {show('quick') && <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[['Invoices', stats.count, 'file', 'GST ' + inr(stats.gst) + ' billed'], ['Sq.ft billed', stats.sqft.toFixed(0), 'tag', 'Job work area'], ['Average invoice', inr(stats.avg), 'trend', 'Ex-GST'], ['Proforma open', stats.proCount, 'receipt', inr(stats.proValue) + ' · not in revenue']].map(([l, v, ic, sub]) => (
          <div key={l} className="flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-mist text-navy"><Icon name={ic} size={17} /></span>
            <div className="min-w-0"><div className="truncate text-[11px] font-bold uppercase tracking-wider text-muted">{l}</div><div className="font-extrabold text-navy">{v}</div><div className="truncate text-[11px] text-muted">{sub}</div></div>
          </div>
        ))}
      </div>}

      {show('partners') && db.settings.partners && <PartnerShare partners={db.settings.partners} profit={stats.profit} revenue={stats.revenue} go={go} />}

      {(show('target') || show('revexp')) && <div className={`grid gap-5 ${show('target') && show('revexp') ? 'xl:grid-cols-3' : ''}`}>
        {show('target') && <TargetCard db={db} range={range} stats={stats} eff={eff} sug={sug} go={go} />}
        {show('revexp') && <section className={`card ${show('target') ? 'xl:col-span-2' : ''}`} aria-labelledby="re-h">
          <div className="mb-3 flex items-center justify-between"><h2 id="re-h" className="h-title">Revenue vs expenses · {year}</h2><Tag tone="navy">Monthly</Tag></div>
          <RevExpChart series={series} year={year} />
        </section>}
      </div>}

      {(show('targetchart') || show('mix')) && <div className={`grid gap-5 ${show('targetchart') && show('mix') ? 'xl:grid-cols-3' : ''}`}>
        {show('targetchart') && <section className={`card ${show('mix') ? 'xl:col-span-2' : ''}`} aria-labelledby="rt-h">
          <div className="mb-3 flex items-center justify-between"><h2 id="rt-h" className="h-title">Monthly revenue vs sales target · {year}</h2><Tag tone="violet">Target tracking</Tag></div>
          <TargetChart series={series} year={year} />
          {!series.some(r => r.target !== null) && <p className="mt-2 text-xs text-muted">No monthly targets yet. Set one on the Targets page and it appears here as a dashed line.</p>}
        </section>}
        {show('mix') && <section className="card" aria-labelledby="mix-h">
          <h2 id="mix-h" className="h-title mb-3">Revenue by billing type</h2>
          {stats.revenue > 0 ? <ChartCanvas config={mixConfig} height={210} label="Revenue split between factory and interior job work" /> : <p className="py-10 text-center text-sm text-muted">No sales in this period.</p>}
          <div className="mt-3 space-y-1.5 text-sm">
            <div className="flex justify-between"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-navy" />Factory job work</span><b>{inr(sqftRev)}</b></div>
            <div className="flex justify-between"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-gold" />Interior job work</span><b>{inr(itemRev)}</b></div>
          </div>
        </section>}
      </div>}

      {(show('pending') || show('recent')) && <div className={`grid gap-5 ${show('pending') && show('recent') ? 'xl:grid-cols-2' : ''}`}>
        {show('pending') && <section className="card" aria-labelledby="ob-h">
          <div className="mb-3 flex items-center justify-between"><h2 id="ob-h" className="h-title">Pending payments</h2><button onClick={() => go('collections')} className="text-sm font-semibold text-gold-dark hover:underline">See all</button></div>
          {pending.length === 0 ? <EmptyState icon="check" title="All paid up" text="No pending payments right now." /> : (
            <ul className="divide-y divide-line">
              {pending.map(({ inv, c, age }) => (
                <li key={inv.no} className="flex items-center gap-3 py-3">
                  <button onClick={() => openInv(inv.no)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate font-semibold text-navy">{inv.customer}</span>
                    <span className="text-xs text-muted">{inv.no} · {age} day{age === 1 ? '' : 's'} old</span>
                  </button>
                  <div className="text-right"><div className="font-bold text-rose-600">{inr(c.balance)}</div><Pill status={c.status} /></div>
                  <button onClick={() => onRemind(inv)} title="Send WhatsApp reminder" aria-label={`Send WhatsApp reminder to ${inv.customer}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#1FAF5A]/10 text-[#169149] hover:bg-[#1FAF5A] hover:text-white"><Icon name="chat" size={16} /></button>
                </li>
              ))}
            </ul>
          )}
        </section>}
        {show('recent') && <section className="card" aria-labelledby="ri-h">
          <div className="mb-3 flex items-center justify-between"><h2 id="ri-h" className="h-title">Recent invoices</h2><button onClick={() => go('invoices')} className="text-sm font-semibold text-gold-dark hover:underline">See all</button></div>
          {recent.length === 0 ? <EmptyState title="No invoices yet" text="Create your first invoice to see it here." /> : (
            <ul className="divide-y divide-line">
              {recent.map(inv => { const c = calc(inv); return (
                <li key={inv.no}>
                  <button onClick={() => openInv(inv.no)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-sand/50">
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-navy">{inv.customer}</span><span className="block truncate text-xs text-muted">{inv.no} · {fmtDate(inv.date)}</span></span>
                    <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">{isPro(inv) && <Tag tone="amber">Proforma</Tag>}<span className="font-bold text-navy">{inr(c.total)}</span><Pill status={c.status} /></span>
                  </button>
                </li>); })}
            </ul>
          )}
        </section>}
      </div>}

      {custom.length > 0 && <div className="grid gap-5 lg:grid-cols-2">{custom.map(c => <MyChart key={c.id} chart={c} db={db} range={range} series={series} stats={stats} year={year} />)}</div>}
      {customize && <CustomizeModal layout={layout} onSave={onSaveLayout} onClose={() => setCustomize(false)} />}
    </div>
  );
}

/* ---------- Targets page ---------- */
function TargetsPage({ db, range, setRange, admin, askAdmin, onSaveTarget, onDeleteTarget }) {
  const fy = db.settings.fyStart, t = today();
  const stats = useMemo(() => rangeStats(db, range.start, range.end), [db, range]);
  const eff = useMemo(() => effectiveTarget(db, range.start, range.end), [db, range]);
  const sug = useMemo(() => suggestMonthly(db), [db]);
  const suggested = suggestFor(sug, range);
  const year = parseD(range.start).getFullYear();
  const series = useMemo(() => monthlySeries(db, year), [db, year]);
  const [rev, setRev] = useState(''), [pro, setPro] = useState('');
  useEffect(() => {
    const x = db.targets.find(q => q.start === range.start && q.end === range.end);
    setRev(x ? String(x.revenue) : ''); setPro(x && num(x.profit) ? String(x.profit) : '');
  }, [range.start, range.end, db.targets]);
  const exact = db.targets.find(q => q.start === range.start && q.end === range.end);
  const revPct = eff ? stats.revenue / eff.value * 100 : 0;
  const proPct = eff && eff.profit > 0 ? stats.profit / eff.profit * 100 : 0;
  const allTargets = [...db.targets].sort((a, b) => b.start.localeCompare(a.start));
  const result = x => {
    const a = rangeStats(db, x.start, x.end).revenue;
    if (x.start > t) return { a, tag:<Tag tone="slate">Upcoming</Tag> };
    if (x.end < t) return { a, tag:a >= num(x.revenue) ? <Tag tone="teal">Achieved</Tag> : <Tag tone="rose">Missed</Tag> };
    return { a, tag:<Tag tone="gold">In progress</Tag> };
  };

  return (
    <div className="space-y-6">
      <RangePicker range={range} setRange={setRange} fyStart={fy} />

      <div className="grid gap-5 xl:grid-cols-3">
        <section className="card self-start xl:col-span-2" aria-labelledby="tv-h">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div><h2 id="tv-h" className="h-title">Target vs actual</h2><p className="text-sm text-muted">{rangeLabel(range, fy)} · {fmtDate(range.start)} to {fmtDate(range.end)}</p></div>
            {eff ? <Tag tone={eff.source === 'set' ? 'gold' : 'slate'}>{eff.source === 'set' ? 'Target set' : 'Pro-rated from a longer target'}</Tag> : <Tag tone="slate">No target for this period</Tag>}
          </div>
          <div className="grid gap-6 md:grid-cols-[auto_1fr] md:items-center">
            <Ring pct={revPct} size={150} stroke={15} color={revPct >= 100 ? COLORS.emerald : revPct >= 60 ? COLORS.gold : COLORS.coral}>
              <div><div className="text-3xl font-extrabold text-navy">{eff ? Math.round(revPct) + '%' : '—'}</div><div className="text-[10px] font-bold uppercase tracking-wider text-muted">revenue</div></div>
            </Ring>
            <div className="space-y-5">
              <div>
                <div className="mb-1.5 flex justify-between text-sm"><span className="font-semibold text-navy">Revenue (ex-GST)</span><span className="text-muted"><b className="text-navy">{inr(stats.revenue)}</b>{eff ? ` of ${inr(eff.value)}` : ''}</span></div>
                <Bar pct={revPct} color="bg-gradient-to-r from-violet-500 to-indigo-400" />
              </div>
              <div>
                <div className="mb-1.5 flex justify-between text-sm"><span className="font-semibold text-navy">Net profit</span><span className="text-muted"><b className={stats.profit < 0 ? 'text-rose-600' : 'text-navy'}>{inr(stats.profit)}</b>{eff && eff.profit > 0 ? ` of ${inr(eff.profit)}` : ''}</span></div>
                <Bar pct={proPct} color="bg-gradient-to-r from-teal-500 to-emerald-400" />
              </div>
              <div>
                <div className="mb-1.5 flex justify-between text-sm"><span className="font-semibold text-navy">Collected</span><span className="text-muted"><b className="text-navy">{inr(stats.collected)}</b> of {inr(stats.billed)} billed</span></div>
                <Bar pct={stats.billed ? stats.collected / stats.billed * 100 : 0} color="bg-gradient-to-r from-amber-400 to-gold" />
              </div>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[['Invoices', stats.count], ['Sq.ft billed', stats.sqft.toFixed(0)], ['Expenses', inr(stats.expenses)], ['Outstanding', inr(stats.outstanding)]].map(([l, v]) => (
              <div key={l} className="rounded-2xl bg-sand/80 px-4 py-3"><div className="text-[11px] font-bold uppercase tracking-wider text-muted">{l}</div><div className="mt-0.5 text-lg font-extrabold text-navy">{v}</div></div>
            ))}
          </div>
        </section>

        <div className="space-y-5">
          <section className="card" aria-labelledby="st-h">
            <div className="mb-1 flex items-center justify-between"><h2 id="st-h" className="h-title">Set target</h2>{admin ? <Tag tone="teal"><Icon name="unlock" size={12} className="mr-1" />Admin</Tag> : <Tag tone="slate"><Icon name="lock" size={12} className="mr-1" />Locked</Tag>}</div>
            <p className="mb-4 text-sm text-muted">For {rangeLabel(range, fy)}. Only the admin can change targets.</p>
            <form onSubmit={e => { e.preventDefault(); askAdmin(() => onSaveTarget({ type:range.type, start:range.start, end:range.end, revenue:num(rev), profit:num(pro) })); }} className="space-y-3">
              <Field label="Revenue target (ex-GST) ₹"><input inputMode="decimal" className="input" value={rev} onChange={e => setRev(e.target.value)} placeholder={suggested ? 'Suggested ' + inr(suggested) : 'e.g. 150000'} /></Field>
              <Field label="Profit target ₹ (optional)"><input inputMode="decimal" className="input" value={pro} onChange={e => setPro(e.target.value)} placeholder="e.g. 30000" /></Field>
              <div className="flex flex-wrap gap-2 pt-1">
                <button className="btn btn-primary">{admin ? 'Save target' : 'Admin only'}</button>
                {exact && <ConfirmButton label="Remove" icon="trash" onConfirm={() => askAdmin(() => onDeleteTarget(exact.id))} className="btn btn-danger-ghost" />}
              </div>
            </form>
          </section>

          <section className="card" aria-labelledby="sg-h">
            <div className="mb-2 flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-xl bg-gold/20 text-gold-dark"><Icon name="spark" size={16} /></span><h2 id="sg-h" className="h-title">Smart suggestion</h2></div>
            {sug ? (
              <>
                <div className="text-3xl font-extrabold text-navy">{inr(suggested)}</div>
                <p className="mb-3 text-xs text-muted">suggested revenue for this period</p>
                <ul className="space-y-1.5 text-sm text-muted">
                  <li>Average monthly expenses: <b className="text-navy">{inr(sug.expAvg)}</b></li>
                  <li>Revenue needed for a {Math.round(sug.margin)}% profit margin: <b className="text-navy">{inr(sug.needForMargin)}</b>/month</li>
                  <li>Recent average revenue: <b className="text-navy">{inr(sug.revAvg)}</b>/month, plus 10% growth: <b className="text-navy">{inr(sug.growth)}</b></li>
                </ul>
                <p className="mt-3 text-xs text-muted">The higher of the two is used. Margin goal is in Settings.</p>
                <button type="button" onClick={() => askAdmin(() => setRev(String(suggested)))} className="btn btn-gold mt-3"><Icon name="check" size={15} />Use suggested</button>
              </>
            ) : <p className="text-sm text-muted">Record some invoices and expenses and the app will suggest a target that covers costs and your profit margin.</p>}
          </section>
        </div>
      </div>

      <section className="card" aria-labelledby="tr-h">
        <div className="mb-3 flex items-center justify-between"><h2 id="tr-h" className="h-title">Monthly revenue vs sales target · {year}</h2><Tag tone="violet">Target tracking</Tag></div>
        <TargetChart series={series} year={year} />
      </section>

      <section className="card" aria-labelledby="at-h">
        <h2 id="at-h" className="h-title mb-3">All targets</h2>
        {allTargets.length === 0 ? <EmptyState icon="target" title="No targets yet" text="Pick a period above and set a revenue target. Month, quarter, year or any custom dates work." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-line"><th className="th">Period</th><th className="th">Dates</th><th className="th text-right">Target</th><th className="th text-right">Actual</th><th className="th text-right">Progress</th><th className="th">Result</th><th className="th"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {allTargets.map(x => { const r = result(x), p = num(x.revenue) ? r.a / num(x.revenue) * 100 : 0; return (
                  <tr key={x.id} className="border-b border-line/70 hover:bg-sand/50">
                    <td className="td font-semibold text-navy">{rangeLabel({ type:x.type, start:x.start, end:x.end }, fy)}</td>
                    <td className="td text-muted">{fmtDate(x.start)} – {fmtDate(x.end)}</td>
                    <td className="td text-right font-semibold">{inr(x.revenue)}</td>
                    <td className="td text-right">{inr(r.a)}</td>
                    <td className="td text-right"><div className="ml-auto flex w-28 items-center gap-2"><Bar pct={p} color={p >= 100 ? 'bg-emerald-500' : 'bg-gold'} className="flex-1" /><span className="w-9 text-right text-xs font-bold">{Math.round(p)}%</span></div></td>
                    <td className="td">{r.tag}</td>
                    <td className="td text-right whitespace-nowrap">
                      <button onClick={() => setRange({ type:x.type, start:x.start, end:x.end })} className="btn btn-soft !px-3 !py-1.5"><Icon name="eye" size={14} />View</button>
                      <ConfirmButton label="Delete" onConfirm={() => askAdmin(() => onDeleteTarget(x.id))} className="btn btn-danger-ghost !px-3 !py-1.5 ml-1" />
                    </td>
                  </tr>); })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
