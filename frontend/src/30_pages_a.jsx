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
      scales:{ x:{ grid:{ display:false } }, y:{ ticks:{ callback:moneyTick }, grid:gridY } },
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
      scales:{ x:{ grid:{ display:false } }, y:{ ticks:{ callback:moneyTick }, grid:gridY } },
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

function DashboardPage({ db, range, setRange, openInv, go, onRemind, notice }) {
  const fy = db.settings.fyStart;
  const stats = useMemo(() => rangeStats(db, range.start, range.end), [db, range]);
  const eff = useMemo(() => effectiveTarget(db, range.start, range.end), [db, range]);
  const sug = useMemo(() => suggestMonthly(db), [db]);
  const year = parseD(range.start).getFullYear();
  const series = useMemo(() => monthlySeries(db, year), [db, year]);
  const pending = useMemo(() => pendingList(db).slice(0, 6), [db]);
  const recent = useMemo(() => [...db.invoices].sort((a, b) => b.date.localeCompare(a.date) || String(b.no).localeCompare(String(a.no))).slice(0, 6), [db]);
  const sqftRev = sum(stats.inv.filter(x => x.inv.mode === 'sqft'), x => x.c.taxable);
  const itemRev = stats.revenue - sqftRev;
  const rate = stats.billed ? Math.round(stats.collected / stats.billed * 100) : 0;
  const margin = stats.revenue ? Math.round(stats.profit / stats.revenue * 100) : 0;
  const mixConfig = {
    type:'doughnut',
    data:{ labels:['Sq.ft job work', 'Item / rate'], datasets:[{ data:[Math.round(sqftRev), Math.round(itemRev)], backgroundColor:[COLORS.navy, COLORS.gold], borderWidth:0, hoverOffset:6 }] },
    options:{ responsive:true, maintainAspectRatio:false, cutout:'68%', plugins:{ legend:{ position:'bottom' }, tooltip:{ callbacks:{ label:c => ` ${c.label}: ${inr(c.parsed)}` } } } },
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <RangePicker range={range} setRange={setRange} fyStart={fy} />
        <button onClick={notice} className="btn btn-soft"><Icon name="bell" size={15} />Today's focus</button>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatChip icon="trend" tone="navy" label="Revenue (ex-GST)" value={inr(stats.revenue)} sub={eff ? <span><b className="text-navy">{Math.round(stats.revenue / eff.value * 100)}%</b> of {inr(eff.value)} target</span> : `${stats.count} invoices in this period`} />
        <StatChip icon="wallet" tone="teal" label="Collected" value={inr(stats.collected)} sub={<span><b className="text-navy">{rate}%</b> of {inr(stats.billed)} billed</span>} />
        <StatChip icon="receipt" tone="coral" label="Outstanding" value={inr(stats.outstanding)} sub={`${stats.openCount} invoice${stats.openCount === 1 ? '' : 's'} open`} />
        <StatChip icon="spark" tone="gold" label="Net profit" value={<span className={stats.profit < 0 ? 'text-rose-600' : ''}>{inr(stats.profit)}</span>} sub={`Expenses ${inr(stats.expenses)} · margin ${margin}%`} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[['Invoices', stats.count, 'file', 'GST ' + inr(stats.gst) + ' collected'], ['Sq.ft billed', stats.sqft.toFixed(0), 'tag', 'Job work area'], ['Average invoice', inr(stats.avg), 'trend', 'Ex-GST'], ['Proforma open', stats.proCount, 'receipt', inr(stats.proValue) + ' · not in revenue']].map(([l, v, ic, sub]) => (
          <div key={l} className="flex items-center gap-3 rounded-2xl bg-white/60 px-4 py-3 ring-1 ring-navy/5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-navy/[.07] text-navy"><Icon name={ic} size={17} /></span>
            <div className="min-w-0"><div className="text-[11px] font-bold uppercase tracking-wider text-muted">{l}</div><div className="font-extrabold text-navy">{v}</div></div>
            <div className="ml-auto hidden text-right text-[11px] text-muted lg:block">{sub}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <TargetCard db={db} range={range} stats={stats} eff={eff} sug={sug} go={go} />
        <section className="card xl:col-span-2" aria-labelledby="re-h">
          <div className="mb-3 flex items-center justify-between"><h2 id="re-h" className="h-title">Revenue vs expenses · {year}</h2><Tag tone="navy">Monthly</Tag></div>
          <RevExpChart series={series} year={year} />
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <section className="card xl:col-span-2" aria-labelledby="rt-h">
          <div className="mb-3 flex items-center justify-between"><h2 id="rt-h" className="h-title">Monthly revenue vs sales target · {year}</h2><Tag tone="violet">Target tracking</Tag></div>
          <TargetChart series={series} year={year} />
          {!series.some(r => r.target !== null) && <p className="mt-2 text-xs text-muted">No monthly targets yet. Set one on the Targets page and it appears here as a dashed line.</p>}
        </section>
        <section className="card" aria-labelledby="mix-h">
          <h2 id="mix-h" className="h-title mb-3">Revenue by billing type</h2>
          {stats.revenue > 0 ? <ChartCanvas config={mixConfig} height={210} label="Revenue split between sq.ft job work and item billing" /> : <p className="py-10 text-center text-sm text-muted">No sales in this period.</p>}
          <div className="mt-3 space-y-1.5 text-sm">
            <div className="flex justify-between"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-navy" />Sq.ft job work</span><b>{inr(sqftRev)}</b></div>
            <div className="flex justify-between"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-gold" />Item / rate</span><b>{inr(itemRev)}</b></div>
          </div>
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="card" aria-labelledby="ob-h">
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
        </section>
        <section className="card" aria-labelledby="ri-h">
          <div className="mb-3 flex items-center justify-between"><h2 id="ri-h" className="h-title">Recent invoices</h2><button onClick={() => go('invoices')} className="text-sm font-semibold text-gold-dark hover:underline">See all</button></div>
          {recent.length === 0 ? <EmptyState title="No invoices yet" text="Create your first invoice to see it here." /> : (
            <ul className="divide-y divide-line">
              {recent.map(inv => { const c = calc(inv); return (
                <li key={inv.no}>
                  <button onClick={() => openInv(inv.no)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-sand/50">
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-navy">{inv.customer}</span><span className="text-xs text-muted">{inv.no} · {fmtDate(inv.date)}</span></span>
                    {isPro(inv) && <Tag tone="amber">Proforma</Tag>}
                    <span className="font-bold text-navy">{inr(c.total)}</span><Pill status={c.status} />
                  </button>
                </li>); })}
            </ul>
          )}
        </section>
      </div>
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
