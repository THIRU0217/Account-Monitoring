/* =====================================================================
   REVENUE · EXPENSES · PRICE LIST · SETTINGS
   ===================================================================== */
function RevenuePage({ db, year }) {
  const rows = useMemo(() => {
    let prev = 0;
    return monthlySeries(db, year).map(r => { const mom = prev > 0 ? (r.revenue - prev) / prev * 100 : null; prev = r.revenue; return { ...r, mom }; });
  }, [db, year]);
  const tot = rows.reduce((a, r) => ({ count:a.count + r.count, sqft:a.sqft + r.sqft, revenue:a.revenue + r.revenue, gst:a.gst + r.gst, billed:a.billed + r.billed, collected:a.collected + r.collected, expenses:a.expenses + r.expenses, profit:a.profit + r.profit }), { count:0, sqft:0, revenue:0, gst:0, billed:0, collected:0, expenses:0, profit:0 });
  const sales = salesOf(db).filter(i => i.date.startsWith(year + '-')).map(i => ({ i, c:calc(i) }));
  const T = Math.max(1, tot.revenue);
  const split = (label, xs, tone) => ({ label, tone, n:xs.length, rev:sum(xs, x => x.c.taxable), sq:sum(xs, x => x.c.sqft), share:sum(xs, x => x.c.taxable) / T * 100 });
  const groups = [
    split('Factory job work', sales.filter(x => isFactory(x.i.mode))), split('Interior job work', sales.filter(x => !isFactory(x.i.mode))),
    split('GST bills', sales.filter(x => x.i.billType !== 'nongst')), split('Non-GST bills', sales.filter(x => x.i.billType === 'nongst')),
  ];
  const cell = 'td text-right tabular-nums';
  return (
    <div className="space-y-6">
      <section className="card">
        <div className="mb-4 flex items-center justify-between"><h2 className="h-title">Month-wise accounts · {year}</h2><Tag tone="navy">Proforma excluded</Tag></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead><tr className="border-b border-line"><th className="th">Month</th>{['Invoices', 'Sq.ft', 'Revenue (ex-GST)', 'Target', 'GST', 'Billed', 'Collected', 'Outstanding', 'Expenses', 'Profit', 'MoM'].map(h => <th key={h} className="th text-right">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.m} className={`border-b border-line/60 hover:bg-sand/50 ${r.count === 0 && r.expenses === 0 ? 'text-muted' : ''}`}>
                  <td className="td font-semibold text-navy">{MONTHS[r.m]} {year}</td>
                  <td className={cell}>{r.count}</td><td className={cell}>{r.sqft.toFixed(0)}</td><td className={cell + ' font-semibold'}>{inr(r.revenue)}</td>
                  <td className={cell}>{r.target === null ? '—' : <span className={r.revenue >= r.target ? 'font-semibold text-emerald-600' : 'text-rose-600'}>{inr(r.target)}</span>}</td>
                  <td className={cell}>{inr(r.gst)}</td><td className={cell}>{inr(r.billed)}</td><td className={cell}>{inr(r.collected)}</td><td className={cell}>{inr(r.outstanding)}</td><td className={cell}>{inr(r.expenses)}</td>
                  <td className={cell + ` font-bold ${r.profit < 0 ? 'text-rose-600' : 'text-navy'}`}>{inr(r.profit)}</td>
                  <td className={cell}>{r.mom === null ? '—' : <span className={r.mom >= 0 ? 'text-emerald-600' : 'text-rose-600'}>{r.mom >= 0 ? '+' : ''}{r.mom.toFixed(1)}%</span>}</td>
                </tr>
              ))}
              <tr className="bg-navy/[.04] font-bold text-navy"><td className="td">Total</td><td className={cell}>{tot.count}</td><td className={cell}>{tot.sqft.toFixed(0)}</td><td className={cell}>{inr(tot.revenue)}</td><td className={cell}>—</td><td className={cell}>{inr(tot.gst)}</td><td className={cell}>{inr(tot.billed)}</td><td className={cell}>{inr(tot.collected)}</td><td className={cell}>{inr(tot.billed - tot.collected)}</td><td className={cell}>{inr(tot.expenses)}</td><td className={cell}>{inr(tot.profit)}</td><td className={cell}>—</td></tr>
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs text-muted">Revenue is taxable value excluding GST. Billed includes GST. Profit is revenue minus expenses. Proforma invoices are not counted until converted.</p>
      </section>
      <section className="card">
        <h2 className="h-title mb-4">Revenue split · {year}</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {groups.map((g, i) => (
            <div key={g.label} className="rounded-2xl bg-sand/80 p-5">
              <p className="text-sm font-bold text-navy">{g.label}</p>
              <p className="mt-2 text-2xl font-extrabold text-navy">{inr(g.rev)}</p>
              <p className="mt-1 text-xs text-muted">{g.n} invoices · {g.sq.toFixed(0)} sq.ft · {g.share.toFixed(0)}%</p>
              <Bar pct={g.share} color={['bg-navy', 'bg-gold', 'bg-teal-500', 'bg-slate-400'][i]} className="mt-3" />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function ExpensesPage({ db, year, onAdd, onDelete, canDelete }) {
  const [date, setDate] = useState(today()), [cat, setCat] = useState(CATS[0]), [desc, setDesc] = useState(''), [amount, setAmount] = useState('');
  const list = db.expenses.filter(e => e.date.startsWith(year + '-')).sort((a, b) => b.date.localeCompare(a.date));
  const total = sum(list, e => num(e.amount));
  const byCat = [...new Set([...CATS, ...list.map(e => e.cat)])].map(c => [c, sum(list.filter(e => e.cat === c), e => num(e.amount))]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const add = e => { e.preventDefault(); const v = num(amount); if (v <= 0) return; onAdd({ id:uid(), date:date || today(), cat, desc:desc.trim(), amount:v }); setAmount(''); setDesc(''); };
  return (
    <div className="space-y-6">
      <section className="card">
        <h2 className="h-title mb-4">Add expense</h2>
        <form onSubmit={add} className="grid gap-4 md:grid-cols-[160px_1fr_1.2fr_150px_auto] md:items-end">
          <Field label="Date"><input type="date" className="input" value={date} onChange={e => setDate(e.target.value)} /></Field>
          <Field label="Category"><select className="input" value={cat} onChange={e => setCat(e.target.value)}>{CATS.map(c => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Note"><input className="input" value={desc} onChange={e => setDesc(e.target.value)} placeholder="e.g. 18 sheets 16mm BWP ply" /></Field>
          <Field label="Amount ₹"><input inputMode="decimal" className="input" value={amount} onChange={e => setAmount(e.target.value)} /></Field>
          <button className="btn btn-primary !py-3"><Icon name="plus" size={15} />Add</button>
        </form>
      </section>
      <div className="grid gap-5 xl:grid-cols-3">
        <section className="card xl:col-span-2">
          <div className="mb-3 flex items-center justify-between"><h2 className="h-title">Expenses · {year}</h2><p className="text-sm text-muted">Total <b className="text-navy">{inr(total)}</b></p></div>
          {list.length === 0 ? <EmptyState icon="wallet" title={`No expenses for ${year}`} text="Add your first expense above." /> : (
            <div className="max-h-[520px] overflow-auto"><table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-white"><tr className="border-b border-line"><th className="th">Date</th><th className="th">Category</th><th className="th">Note</th><th className="th">By</th><th className="th text-right">Amount</th><th className="th" /></tr></thead>
              <tbody>{list.map(e => (
                <tr key={e.id} className="border-b border-line/60 hover:bg-sand/50">
                  <td className="td text-muted">{fmtDate(e.date)}</td><td className="td">{e.cat}</td><td className="td text-muted">{e.desc || '—'}</td><td className="td text-xs text-muted">{e.createdBy || '—'}</td>
                  <td className="td text-right font-semibold">{inr(e.amount)}</td>
                  <td className="td text-right">{canDelete && <ConfirmButton onConfirm={() => onDelete(e.id)} className="btn btn-danger-ghost !px-3 !py-1.5" />}</td>
                </tr>))}</tbody>
            </table></div>
          )}
        </section>
        <section className="card">
          <h2 className="h-title mb-4">By category</h2>
          {byCat.length === 0 ? <p className="text-sm text-muted">Nothing to show yet.</p> : (
            <ul className="space-y-4">{byCat.map(([c, v], i) => (
              <li key={c}><div className="mb-1.5 flex justify-between gap-3 text-sm"><span className="truncate font-medium text-navy">{c}</span><b>{inr(v)}</b></div>
                <Bar pct={v / byCat[0][1] * 100} color={['bg-navy', 'bg-gold', 'bg-teal-500', 'bg-violet-500', 'bg-rose-400', 'bg-sky-500', 'bg-amber-500', 'bg-slate-400'][i % 8]} /></li>))}</ul>
          )}
        </section>
      </div>
    </div>
  );
}

function PriceTable({ title, hint, list, unit, onChange }) {
  const setField = (i, k, v) => onChange(list.map((x, idx) => idx === i ? { ...x, [k]:v } : x));
  return (
    <section className="card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="h-title">{title}</h2><p className="text-xs text-muted">{hint}</p></div>
        <button onClick={() => onChange([...list, { name:'New item', rate:'' }])} className="btn btn-soft"><Icon name="plus" size={15} />Add item</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead><tr className="border-b border-line"><th className="th w-10">#</th><th className="th">Description</th><th className="th text-right">Rate ₹ / {unit}</th><th className="th" /></tr></thead>
          <tbody>{list.map((it, i) => (
            <tr key={i} className="border-b border-line/60">
              <td className="td text-muted">{i + 1}</td>
              <td className="px-3 py-2"><input aria-label={`Description ${i + 1}`} className="input" value={it.name} onChange={e => setField(i, 'name', e.target.value)} /></td>
              <td className="w-44 px-3 py-2"><input aria-label={`Rate ${i + 1}`} inputMode="decimal" className="input text-right tabular-nums" value={it.rate} onChange={e => setField(i, 'rate', e.target.value)} /></td>
              <td className="td text-right"><ConfirmButton onConfirm={() => onChange(list.filter((_, idx) => idx !== i))} className="btn btn-danger-ghost !px-3 !py-1.5" /></td>
            </tr>))}</tbody>
        </table>
      </div>
    </section>
  );
}
function PricePage({ db, onSave }) {
  const [items, setItems] = useState(db.items), [jobs, setJobs] = useState(db.jobs), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const dirty = JSON.stringify([items, jobs]) !== JSON.stringify([db.items, db.jobs]);
  const save = async () => {
    setBusy(true); setMsg('');
    try { await onSave(items.filter(x => String(x.name).trim()).map(x => ({ name:String(x.name).trim(), rate:num(x.rate) })), jobs.filter(x => String(x.name).trim()).map(x => ({ name:String(x.name).trim(), rate:num(x.rate) }))); setMsg('Price list saved.'); }
    catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  return (
    <div className="space-y-6">
      <PriceTable title="Factory job work rates (per sq.ft)" hint="Cutting work. Rate × Sq.ft." list={items} unit="sq.ft" onChange={setItems} />
      <PriceTable title="Interior job work rates" hint="Rate × Height × Width × Qty. Leave Height and Width empty on the bill for a fixed price. Replace the sample values." list={jobs} unit="job" onChange={setJobs} />
      <section className="card flex flex-wrap items-center gap-3 text-sm text-muted">
        <button onClick={save} disabled={!dirty || busy} className="btn btn-primary disabled:opacity-40">{busy ? 'Saving…' : 'Save price list'}</button>
        {dirty && <button onClick={() => { setItems(db.items); setJobs(db.jobs); setMsg(''); }} className="btn btn-ghost">Discard changes</button>}
        <span>Changes apply to new invoice lines. Saved invoices keep the rates they were billed at.</span>
        {msg && <span role="status" className="font-semibold text-navy">{msg}</span>}
      </section>
    </div>
  );
}

function resizeImage(file, max, cb) {
  const r = new FileReader();
  r.onload = () => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      cb(cv.toDataURL('image/png'));
    };
    img.onerror = () => cb(null);
    img.src = r.result;
  };
  r.readAsDataURL(file);
}

function ResetPasswordModal({ user, onSave, onClose }) {
  const [pw, setPw] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const make = () => { const a = new Uint32Array(3); crypto.getRandomValues(a); setPw('Mas' + Array.from(a, n => (n % 9000 + 1000)).join('') + '#'); };
  const go = async e => { e.preventDefault(); setBusy(true); setErr(''); try { await onSave(pw); onClose(); } catch (x) { setErr(x.message); setBusy(false); } };
  return (
    <Modal open onClose={onClose} title={`Reset password for ${user.username}`}>
      <h2 className="pr-10 text-xl font-extrabold tracking-tight text-navy">Reset password</h2>
      <p className="mt-1 text-sm text-muted">Set a temporary password for <b className="text-navy">{user.fullName || user.username}</b>. They sign in with it and must choose their own straight away. Any device they are signed in on is signed out.</p>
      <form onSubmit={go} className="mt-5 space-y-3">
        <Field label="Temporary password (8+ characters)"><input autoFocus autoComplete="off" minLength={8} maxLength={72} className="input font-mono" value={pw} onChange={e => setPw(e.target.value)} required /></Field>
        <button type="button" onClick={make} className="text-sm font-semibold text-gold-dark hover:underline">Suggest a password</button>
        {err && <p role="alert" className="text-sm font-semibold text-rose-600">{err}</p>}
        <div className="flex gap-2 pt-1"><button disabled={busy || pw.length < 8} className="btn btn-primary flex-1 disabled:opacity-40">{busy ? 'Saving…' : 'Reset password'}</button><button type="button" onClick={onClose} className="btn btn-soft">Cancel</button></div>
      </form>
    </Modal>
  );
}

function ConfirmModal({ title, children, confirmLabel, danger, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); try { await onConfirm(); } finally { onClose(); } };
  return (
    <Modal open onClose={busy ? undefined : onClose} title={title}>
      <h2 className="pr-10 text-xl font-extrabold tracking-tight text-navy">{title}</h2>
      <div className="mt-2 text-sm text-muted">{children}</div>
      <div className="mt-5 flex gap-2"><button disabled={busy} onClick={go} className={`btn flex-1 ${danger ? 'bg-rose-600 text-white hover:bg-rose-700' : 'btn-primary'}`}>{busy ? 'Working…' : confirmLabel}</button><button disabled={busy} onClick={onClose} className="btn btn-soft">Cancel</button></div>
    </Modal>
  );
}

function UsersCard({ me, notify }) {
  const [reset, setReset] = useState(null);
  const [users, setUsers] = useState([]), [f, setF] = useState({ username:'', fullName:'', password:'', role:'staff' }), [err, setErr] = useState('');
  const load = () => GET('/users').then(setUsers).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  const add = async e => {
    e.preventDefault(); setErr('');
    try { await POST('/users', f); setF({ username:'', fullName:'', password:'', role:'staff' }); notify('User added'); load(); } catch (x) { setErr(x.message); }
  };
  const patch = async (u, p, msg) => { try { await PATCH('/users/' + u.id, p); notify(msg); load(); } catch (x) { notify(x.message); } };
  return (
    <section className="card">
      <h2 className="h-title mb-1">Team &amp; logins</h2>
      <p className="mb-4 text-sm text-muted"><b>Admin</b> can do everything. <b>Staff</b> can create invoices, record payments, add expenses and send WhatsApp messages, but cannot delete, change targets, prices or settings.</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead><tr className="border-b border-line"><th className="th">Username</th><th className="th">Name</th><th className="th">Role</th><th className="th">Status</th><th className="th">Last sign-in</th><th className="th" /></tr></thead>
          <tbody>{users.map(u => (
            <tr key={u.id} className="border-b border-line/60">
              <td className="td font-bold text-navy">{u.username}{u.id === me.id && <span className="ml-2 text-xs font-medium text-muted">(you)</span>}</td>
              <td className="td">{u.fullName || '—'}</td>
              <td className="td"><Tag tone={u.role === 'admin' ? 'gold' : 'slate'}>{u.role}</Tag></td>
              <td className="td">{u.active ? <Tag tone="teal">Active</Tag> : <Tag tone="rose">Disabled</Tag>}</td>
              <td className="td text-xs text-muted">{u.lastLogin ? new Date(u.lastLogin).toLocaleString('en-IN', { dateStyle:'medium', timeStyle:'short' }) : 'Never'}</td>
              <td className="td text-right whitespace-nowrap">
                {u.id !== me.id && <button onClick={() => patch(u, { active:!u.active }, u.active ? 'User disabled' : 'User enabled')} className="btn btn-soft !px-3 !py-1.5">{u.active ? 'Disable' : 'Enable'}</button>}
                <button onClick={() => setReset(u)} className="btn btn-ghost !px-3 !py-1.5">Reset password</button>
              </td>
            </tr>))}</tbody>
        </table>
      </div>
      <form onSubmit={add} className="mt-5 grid gap-3 rounded-2xl bg-sand/70 p-4 md:grid-cols-5">
        <Field label="Username"><input className="input" autoComplete="off" value={f.username} onChange={e => setF({ ...f, username:e.target.value })} required /></Field>
        <Field label="Full name"><input className="input" value={f.fullName} onChange={e => setF({ ...f, fullName:e.target.value })} /></Field>
        <Field label="Password (8+)"><input className="input" type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={e => setF({ ...f, password:e.target.value })} required /></Field>
        <Field label="Role"><select className="input" value={f.role} onChange={e => setF({ ...f, role:e.target.value })}><option value="staff">Staff</option><option value="admin">Admin</option></select></Field>
        <div className="flex items-end"><button className="btn btn-primary w-full">Add user</button></div>
      </form>
      {err && <p role="alert" className="mt-3 text-sm font-semibold text-rose-600">{err}</p>}
      {reset && <ResetPasswordModal user={reset} onClose={() => setReset(null)} onSave={async pw => { await PATCH('/users/' + reset.id, { password:pw }); notify('Password reset. Give them the temporary password.'); load(); }} />}
    </section>
  );
}

/* ---------- Team activity (admin only) ---------- */
const stamp = v => v ? new Date(v).toLocaleString('en-IN', { dateStyle:'medium', timeStyle:'short' }) : '—';

function TeamPage({ range, setRange, fy }) {
  const [team, setTeam] = useState(null), [err, setErr] = useState('');
  useEffect(() => { // fetched when the page opens and when the range changes; there is no polling
    let live = true; setErr('');
    GET(`/admin/team-activity?from=${range.start}&to=${range.end}`).then(d => live && setTeam(d)).catch(e => live && setErr(e.message));
    return () => { live = false; };
  }, [range.start, range.end]);
  const t = team && team.totals;
  return (
    <div className="space-y-6">
      <RangePicker range={range} setRange={setRange} fyStart={fy} />
      <section className="card">
        <h2 className="h-title mb-1">Results by person</h2>
        <p className="mb-4 text-sm text-muted">Invoices are counted by bill date, payments and expenses by their own date. Billed uses the same maths as the invoices (offer and GST included). Proformas are not billed until converted.</p>
        {err && <p role="alert" className="mb-3 text-sm font-semibold text-rose-600">{err}</p>}
        {!team && !err ? <p className="text-sm text-muted">Loading…</p> : team && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead><tr className="border-b border-line"><th className="th">Person</th><th className="th text-right">Invoices</th><th className="th text-right">Billed</th><th className="th text-right">Collected</th><th className="th text-right">Expenses</th><th className="th text-right">Converted</th><th className="th text-right">Reminders</th><th className="th">Last active</th></tr></thead>
              <tbody>{team.users.map(u => (
                <tr key={u.username} className="border-b border-line/60">
                  <td className="td"><span className="font-bold text-navy">{u.fullName || u.username}</span>{u.fullName && <span className="ml-2 text-xs text-muted">{u.username}</span>}
                    {u.role === 'admin' && <span className="ml-2"><Tag tone="gold">admin</Tag></span>}{u.active === false && <span className="ml-2"><Tag tone="rose">Disabled</Tag></span>}{u.active === null && <span className="ml-2"><Tag tone="slate">Not a user</Tag></span>}</td>
                  <td className="td text-right tabular-nums">{u.invoices}</td>
                  <td className="td text-right font-semibold tabular-nums">{inr(u.billed)}</td>
                  <td className="td text-right tabular-nums">{inr(u.collected)}<div className="text-xs text-muted">{u.payments} payment{u.payments === 1 ? '' : 's'}</div></td>
                  <td className="td text-right tabular-nums">{inr(u.expenseTotal)}<div className="text-xs text-muted">{u.expenses} added</div></td>
                  <td className="td text-right tabular-nums">{u.converted}</td>
                  <td className="td text-right tabular-nums">{u.reminders}</td>
                  <td className="td text-xs">{stamp(u.lastActivity)}<div className="text-muted">Signed in {stamp(u.lastLogin)}</div></td>
                </tr>))}</tbody>
              <tfoot><tr className="font-bold text-navy"><td className="td">Everyone</td><td className="td text-right tabular-nums">{t.invoices}</td><td className="td text-right tabular-nums">{inr(t.billed)}</td><td className="td text-right tabular-nums">{inr(t.collected)}<div className="text-xs font-normal text-muted">{t.payments} payments</div></td><td className="td text-right tabular-nums">{inr(t.expenseTotal)}<div className="text-xs font-normal text-muted">{t.expenses} added</div></td><td className="td text-right tabular-nums">{t.converted}</td><td className="td text-right tabular-nums">{t.reminders}</td><td className="td" /></tr></tfoot>
            </table>
          </div>
        )}
      </section>
      <ActivityLog people={team ? team.users.map(u => u.username) : []} />
    </div>
  );
}

const LOG_PAGE = 50;
function ActivityLog({ people }) {
  const [f, setF] = useState({ user:'', action:'', from:'', to:'' }), [items, setItems] = useState([]), [total, setTotal] = useState(0), [actions, setActions] = useState([]), [busy, setBusy] = useState(true), [err, setErr] = useState('');
  const query = (offset) => { const q = new URLSearchParams({ offset, limit:LOG_PAGE }); [['user', f.user], ['action', f.action], ['from', f.from], ['to', f.to]].forEach(([k, v]) => v && q.set(k, v)); return '/audit?' + q; };
  useEffect(() => { // a changed filter starts again from the newest entries
    let live = true; setBusy(true); setErr('');
    GET(query(0)).then(d => { if (!live) return; setItems(d.items); setTotal(d.total); setActions(d.actions); setBusy(false); }).catch(e => { if (live) { setErr(e.message); setBusy(false); } });
    return () => { live = false; };
  }, [f.user, f.action, f.from, f.to]);
  const more = async () => { setBusy(true); try { const d = await GET(query(items.length)); setItems(x => [...x, ...d.items]); setTotal(d.total); } catch (e) { setErr(e.message); } setBusy(false); };
  const set = k => e => setF(x => ({ ...x, [k]:e.target.value }));
  return (
    <section className="card">
      <h2 className="h-title mb-1">Activity log</h2>
      <p className="mb-4 text-sm text-muted">Who did what, newest first. Kept on the server.</p>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Person"><select className="input" value={f.user} onChange={set('user')}><option value="">Everyone</option>{[...new Set(people)].map(p => <option key={p}>{p}</option>)}</select></Field>
        <Field label="Action"><select className="input" value={f.action} onChange={set('action')}><option value="">All actions</option>{actions.map(a => <option key={a}>{a}</option>)}</select></Field>
        <Field label="From"><input type="date" className="input" value={f.from} max={f.to || undefined} onChange={set('from')} /></Field>
        <Field label="To"><input type="date" className="input" value={f.to} min={f.from || undefined} onChange={set('to')} /></Field>
        <div className="flex items-end"><button type="button" disabled={!f.user && !f.action && !f.from && !f.to} onClick={() => setF({ user:'', action:'', from:'', to:'' })} className="btn btn-ghost disabled:opacity-40">Clear filters</button></div>
      </div>
      {err && <p role="alert" className="mb-2 text-sm font-semibold text-rose-600">{err}</p>}
      <div className="rounded-2xl bg-sand/60 p-3 text-xs">
        {items.length === 0 ? (busy ? 'Loading…' : 'Nothing matches.') : items.map((r, i) => (
          <div key={i} className="flex flex-wrap gap-x-3 border-b border-line/60 py-1.5 last:border-0">
            <span className="w-36 text-muted">{stamp(r.ts)}</span>
            <b className="w-28 truncate text-navy">{r.user}</b><span className="w-32 font-semibold">{r.action}</span><span className="min-w-0 flex-1 break-words text-muted">{r.ref} {r.detail}</span>
          </div>))}
      </div>
      <div className="mt-3 flex items-center gap-3 text-sm text-muted">
        <span>Showing {items.length} of {total}</span>
        {items.length < total && <button type="button" disabled={busy} onClick={more} className="btn btn-soft disabled:opacity-50">{busy ? 'Loading…' : 'Load more'}</button>}
      </div>
    </section>
  );
}

function PasswordCard({ notify }) {
  const [cur, setCur] = useState(''), [nw, setNw] = useState(''), [err, setErr] = useState('');
  const go = async e => {
    e.preventDefault(); setErr('');
    try { const r = await POST('/auth/change-password', { current:cur, new:nw }); setToken(r.token); setCur(''); setNw(''); notify('Password changed'); } catch (x) { setErr(x.message); }
  };
  return (
    <section className="card">
      <h2 className="h-title mb-4">My password</h2>
      <form onSubmit={go} className="flex flex-wrap items-end gap-3">
        <Field label="Current password"><input type="password" autoComplete="current-password" className="input w-56" value={cur} onChange={e => setCur(e.target.value)} required /></Field>
        <Field label="New password (8+ characters)"><input type="password" autoComplete="new-password" minLength={8} className="input w-56" value={nw} onChange={e => setNw(e.target.value)} required /></Field>
        <button className="btn btn-primary">Change password</button>
      </form>
      {err && <p role="alert" className="mt-3 text-sm font-semibold text-rose-600">{err}</p>}
    </section>
  );
}

function ExcelCard({ onImported }) {
  const [file, setFile] = useState(null), [report, setReport] = useState(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const run = async fn => { setBusy(true); setMsg(''); try { await fn(); } catch (e) { setMsg(e.message); } setBusy(false); };
  const reset = () => { setFile(null); setReport(null); };
  const choose = e => {
    const f = e.target.files && e.target.files[0]; if (!f) return; e.target.value = '';
    reset(); run(async () => { setReport(await uploadExcel(f, true)); setFile(f); });
  };
  const doImport = () => run(async () => {
    const r = await uploadExcel(file, false);
    if (!r.ok) { setReport(r); return; }
    reset(); await onImported(); setMsg(`Imported ${counts(r.added)}.`);
  });
  const get = (path, name) => run(() => downloadFile(path, name, 'Could not create the Excel file.'));
  const counts = c => `${c.invoices} invoices, ${c.payments} payments, ${c.expenses} expenses, ${c.prices} price rows`;
  const total = c => c.invoices + c.payments + c.expenses + c.prices;
  return (
    <section className="card">
      <h2 className="h-title mb-1">Excel · upload past records &amp; export</h2>
      <p className="mb-4 text-sm text-muted">Fill the template with your old bills, payments and expenses, then upload it. You see a preview before anything is saved. Upload only adds records, and bill numbers already in the app are skipped.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} onClick={() => get('/excel/template', 'MAS_import_template.xlsx')} className="btn btn-soft"><Icon name="download" size={15} />Download template</button>
        <label className="btn btn-primary cursor-pointer">{busy ? 'Working…' : 'Upload Excel'}<input type="file" accept=".xlsx" disabled={busy} onChange={choose} className="sr-only" /></label>
        <button type="button" disabled={busy} onClick={() => get('/excel/export', `mas-accounts-export-${today()}.xlsx`)} className="btn btn-soft"><Icon name="download" size={15} />Export to Excel</button>
      </div>
      {report && (
        <div className="mt-4 space-y-2 rounded-2xl bg-sand/70 p-4 text-sm">
          <p className="font-bold text-navy">{file ? file.name : 'Preview'}</p>
          <p>Will add: <b>{counts(report.added)}</b>.</p>
          {total(report.skipped) > 0 && <p className="text-muted">Already in the app, skipped: {counts(report.skipped)}.</p>}
          {report.notes.map((n, i) => <p key={i} className="text-muted">{n}</p>)}
          {report.errors.length > 0 && (
            <div role="alert" className="max-h-56 overflow-y-auto rounded-xl bg-rose-50 p-3 text-rose-800">
              <p className="font-bold">Fix these in the file and upload again. Nothing has been imported.</p>
              <ul className="mt-1 list-disc pl-5">{report.errors.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
          )}
          <div className="flex gap-2 pt-1">
            {report.ok && total(report.added) > 0 && <button type="button" disabled={busy} onClick={doImport} className="btn btn-gold !py-2">Import</button>}
            <button type="button" onClick={reset} className="btn btn-ghost !py-2">{report.ok && total(report.added) > 0 ? 'Cancel' : 'Close'}</button>
          </div>
        </div>
      )}
      {msg && <p role="status" className="mt-3 text-sm font-semibold text-navy">{msg}</p>}
    </section>
  );
}

const BUILTIN_INFO = {
  desc:['Description', 'Always shown'], pdesc:['Product description', 'Printed under the description on the bill', true], hw:['Height & width', 'Interior job work only. Always shown there'],
  qty:['Qty', 'Interior job work only'], area:['Sq.ft', 'Factory job work only. Always shown there'], rate:['Rate', 'Always shown'], amount:['Amount', 'Always shown'],
};
const newKey = () => 'c' + Array.from(crypto.getRandomValues(new Uint8Array(3)), b => b.toString(16).padStart(2, '0')).join('');
function TemplateCard({ settings, onSave }) {
  const view = s => ({ cols:s.customColumns || [], hidden:s.hiddenColumns || [], order:orderOf(s.customColumns, s.columnOrder), modes:(s.paymentModes || []).join('\n'), terms:s.terms || '' });
  const saved = JSON.stringify(view(settings));
  const [f, setF] = useState(view(settings)), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { setF(view(settings)); }, [saved]);
  const order = orderOf(f.cols, f.order), shown = order.filter(id => id !== 'size'), byKey = Object.fromEntries(f.cols.map(c => [c.key, c]));
  const dirty = JSON.stringify({ ...f, order }) !== saved;
  const onBill = f.cols.filter(c => c.onBill).length;
  const upd = (key, p) => setF(x => ({ ...x, cols:x.cols.map(c => c.key === key ? { ...c, ...p } : c) }));
  const move = (i, d) => setF(x => { const n = [...orderOf(x.cols, x.order)], vis = n.filter(id => id !== 'size'); if (i + d < 0 || i + d >= vis.length) return x; const a = n.indexOf(vis[i]), b = n.indexOf(vis[i + d]); [n[a], n[b]] = [n[b], n[a]]; return { ...x, order:n }; });
  const toggle = k => setF(x => ({ ...x, hidden:x.hidden.includes(k) ? x.hidden.filter(h => h !== k) : [...x.hidden, k] }));
  const add = () => setF(x => { const key = newKey(), o = orderOf(x.cols, x.order); o.splice(o.indexOf('rate'), 0, key); return { ...x, cols:[...x.cols, { key, label:'', type:'text', onBill:x.cols.filter(c => c.onBill).length < 3 }], order:o }; });
  const remove = key => setF(x => ({ ...x, cols:x.cols.filter(c => c.key !== key), order:orderOf(x.cols, x.order).filter(k => k !== key) }));
  const save = async () => {
    setBusy(true); setMsg('');
    try { await onSave({ customColumns:f.cols.map(c => ({ ...c, label:c.label.trim() })), hiddenColumns:f.hidden, columnOrder:order, paymentModes:f.modes.split('\n').map(m => m.trim()).filter(Boolean), terms:f.terms }); setMsg('Template saved.'); }
    catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  return (
    <section className="card">
      <h2 className="h-title mb-1">Invoice template</h2>
      <p className="mb-4 text-sm text-muted">Choose which columns the invoice has and in what order, add your own columns, set the payment modes and the terms printed on every bill. Bills already made keep the columns they were made with.</p>
      <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Columns, left to right ({f.cols.length} of 6 extra)</p>
      <ul className="space-y-2">
        {shown.map((id, i) => {
          const x = byKey[id], info = BUILTIN_INFO[id];
          return (
            <li key={id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-sand/70 p-3">
              <span className="w-6 text-center text-xs font-bold text-muted">{i + 1}</span>
              {x ? <>
                <input aria-label={`Column name ${id}`} className="input !w-52" maxLength={30} placeholder="Column name" value={x.label} onChange={e => upd(id, { label:e.target.value })} />
                <select aria-label={`Column type ${id}`} className="input !w-32" value={x.type} onChange={e => upd(id, { type:e.target.value })}><option value="text">Text</option><option value="number">Number</option></select>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={x.onBill} disabled={!x.onBill && onBill >= 3} onChange={e => upd(id, { onBill:e.target.checked })} />Print on bill</label>
                <Tag tone="gold">Your column</Tag>
              </> : <>
                <span className="w-52 font-semibold text-navy">{info[0]}</span>
                {info[2] ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!f.hidden.includes(id)} onChange={() => toggle(id)} />Show</label> : <span className="text-xs text-muted">{info[1]}</span>}
                {info[2] && <span className="text-xs text-muted">{info[1]}</span>}
              </>}
              <span className="ml-auto flex items-center gap-1">
                <button type="button" aria-label={`Move ${id} up`} disabled={i === 0} onClick={() => move(i, -1)} className="btn btn-ghost !px-3 !py-1.5 disabled:opacity-30"><Icon name="chevL" size={14} className="rotate-90" /></button>
                <button type="button" aria-label={`Move ${id} down`} disabled={i === shown.length - 1} onClick={() => move(i, 1)} className="btn btn-ghost !px-3 !py-1.5 disabled:opacity-30"><Icon name="chevR" size={14} className="rotate-90" /></button>
                {x && <ConfirmButton onConfirm={() => remove(id)} label="Remove" className="btn btn-danger-ghost !px-3 !py-1.5" />}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted">Up to 3 extra columns fit on the printed bill. Short names (about 10 letters) print best. Description, Qty, Rate and Amount can be moved but not removed, because the totals depend on them.</p>
      <button type="button" disabled={f.cols.length >= 6} onClick={add} className="btn btn-soft mt-3 disabled:opacity-40"><Icon name="plus" size={15} />Add column</button>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Field label="Payment modes" hint="One per line (up to 12). Shown when recording a payment, for example GPay, PhonePe, UPI, Net banking, Cash on delivery."><textarea className="input min-h-[200px]" value={f.modes} onChange={e => setF(x => ({ ...x, modes:e.target.value }))} /></Field>
        <Field label="Terms & conditions" hint="Printed at the bottom of every invoice."><textarea className="input min-h-[200px] leading-relaxed" maxLength={3000} value={f.terms} onChange={e => setF(x => ({ ...x, terms:e.target.value }))} /></Field>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" disabled={!dirty || busy} onClick={save} className="btn btn-primary disabled:opacity-40">{busy ? 'Saving…' : 'Save template'}</button>
        {dirty && <button type="button" onClick={() => { setF(view(settings)); setMsg(''); }} className="btn btn-ghost">Discard changes</button>}
        {msg && <span role="status" className="text-sm font-semibold text-navy">{msg}</span>}
      </div>
    </section>
  );
}

function ClearRangeCard({ fy, onDone, notify }) {
  const [range, setRange] = useState(() => rangeFor('month', today(), fy));
  const [what, setWhat] = useState({ invoices:true, expenses:true, targets:false });
  const [res, setRes] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const key = `${range.start}|${range.end}|${what.invoices}|${what.expenses}|${what.targets}`;
  useEffect(() => { setRes(null); setErr(''); }, [key]); // a different range or choice needs a fresh preview
  const body = dryRun => ({ start:range.start, end:range.end, ...what, dryRun });
  const preview = async () => { setBusy(true); setErr(''); try { setRes(await POST('/admin/clear-range', body(true))); } catch (e) { setErr(e.message); } setBusy(false); };
  const clearNow = async () => {
    setBusy(true); setErr('');
    try { const r = await POST('/admin/clear-range', body(false)); setRes(null); notify(`Cleared ${r.invoices + r.proformas} bill(s) and ${r.expenses} expense(s) from ${fmtDate(range.start)} to ${fmtDate(range.end)}`); await onDone(); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const none = res && !res.invoices && !res.proformas && !res.expenses && !res.targets;
  const box = (k, label) => <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={what[k]} onChange={e => setWhat(w => ({ ...w, [k]:e.target.checked }))} />{label}</label>;
  return (
    <section className="card">
      <h2 className="h-title mb-1">Clear data for a date range</h2>
      <p className="mb-4 text-sm text-muted">Pick the dates on the calendar, see exactly what would be removed, then confirm. Invoice numbers already used are not handed out again. This cannot be undone, so download a backup first.</p>
      <RangePicker range={range} setRange={setRange} fyStart={fy} />
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        {box('invoices', 'Invoices and proformas (with their payments and reminders)')}{box('expenses', 'Expenses')}{box('targets', 'Targets inside these dates')}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || !(what.invoices || what.expenses || what.targets)} onClick={preview} className="btn btn-soft disabled:opacity-40"><Icon name="eye" size={15} />Show what will be cleared</button>
        <button type="button" onClick={() => downloadBackup().then(() => notify('Backup downloaded.')).catch(e => setErr(e.message))} className="btn btn-ghost"><Icon name="download" size={15} />Download backup first</button>
      </div>
      {err && <p role="alert" className="mt-3 text-sm font-semibold text-rose-600">{err}</p>}
      {res && (
        <div className="mt-4 rounded-2xl bg-sand/70 p-4 text-sm">
          {none ? <p className="font-semibold text-navy">Nothing found between {fmtDate(range.start)} and {fmtDate(range.end)}.</p> : <>
            <p className="font-bold text-navy">From {fmtDate(range.start)} to {fmtDate(range.end)} this will remove:</p>
            <ul className="mt-2 space-y-1">
              {what.invoices && <li><b>{res.invoices}</b> invoice{res.invoices === 1 ? '' : 's'} worth <b>{inr2(res.billed)}</b>{res.proformas > 0 && <> and <b>{res.proformas}</b> proforma{res.proformas === 1 ? '' : 's'}</>}, with <b>{res.payments}</b> payment{res.payments === 1 ? '' : 's'} ({inr2(res.paid)}) and {res.reminders} reminder{res.reminders === 1 ? '' : 's'}</li>}
              {what.expenses && <li><b>{res.expenses}</b> expense{res.expenses === 1 ? '' : 's'} totalling <b>{inr2(res.expenseTotal)}</b></li>}
              {what.targets && <li><b>{res.targets}</b> target{res.targets === 1 ? '' : 's'}</li>}
            </ul>
            {res.sample.length > 0 && <div className="mt-3 text-xs text-muted">{res.sample.map(x => <div key={x.no}>{x.no} · {fmtDate(x.date)} · {x.customer} · {inr2(x.total)}</div>)}{res.invoices + res.proformas > res.sample.length && <div>…and {res.invoices + res.proformas - res.sample.length} more</div>}</div>}
            <div className="mt-4"><ConfirmButton onConfirm={clearNow} label="Clear these records" icon="trash" className="btn btn-danger-ghost" /></div>
          </>}
        </div>
      )}
    </section>
  );
}

function PartnersCard({ partners, onSave }) {
  const [rows, setRows] = useState(partners), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { setRows(partners); }, [JSON.stringify(partners)]);
  const total = Math.round(sum(rows, p => num(p.share)) * 100) / 100;
  const dirty = JSON.stringify(rows) !== JSON.stringify(partners);
  const set = (i, patch) => { setMsg(''); setRows(r => r.map((p, j) => j === i ? { ...p, ...patch } : p)); };
  const save = async () => { setBusy(true); setMsg(''); try { await onSave({ partners:rows.map(p => ({ name:String(p.name).trim(), share:num(p.share) })) }, {}); setMsg('Partners saved.'); } catch (e) { setMsg(e.message); } setBusy(false); };
  return (
    <section className="card">
      <h2 className="h-title mb-1">Partners</h2>
      <p className="mb-4 text-sm text-muted">The dashboard splits net profit by these shares. Only the admin can see this.</p>
      <div className="space-y-3">
        {rows.map((p, i) => (
          <div key={i} className="grid grid-cols-[1fr_7rem] gap-3">
            <Field label={`Partner ${i + 1} name`}><input className="input" maxLength={60} value={p.name} onChange={e => set(i, { name:e.target.value })} /></Field>
            <Field label="Share %"><input className="input" inputMode="decimal" value={p.share} onChange={e => set(i, { share:e.target.value })} /></Field>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button disabled={!dirty || busy || Math.abs(total - 100) > 0.01} onClick={save} className="btn btn-primary disabled:opacity-40">{busy ? 'Saving…' : 'Save partners'}</button>
        <span className={`text-sm font-semibold ${Math.abs(total - 100) > 0.01 ? 'text-rose-600' : 'text-muted'}`}>Total {total}%</span>
        {msg && <span role="status" className="text-sm font-semibold text-navy">{msg}</span>}
      </div>
    </section>
  );
}

function SettingsPage({ db, user, onSave, onSaveColumns, onClear, onRestore, onImported, notify, go }) {
  const { customColumns, hiddenColumns, columnOrder, paymentModes, terms, partners, ...plain } = db.settings; // the columns card saves these itself
  const base = { ...plain, nextNo:db.nextNo, nextProNo:db.nextProNo };
  const [form, setForm] = useState(base), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const changed = Object.keys(base).filter(k => String(form[k] ?? '') !== String(base[k] ?? ''));
  const dirty = changed.length > 0;
  const set = k => e => setForm(f => ({ ...f, [k]:e.target.value }));
  // imports, restores and other users move the bill numbers; do not offer to save the old ones back
  useEffect(() => { setForm(f => ({ ...f, nextNo:db.nextNo, nextProNo:db.nextProNo })); }, [db.nextNo, db.nextProNo]);
  const save = async () => {
    setBusy(true); setMsg('');
    const patch = {}; changed.filter(k => k !== 'nextNo' && k !== 'nextProNo').forEach(k => { patch[k] = ['defaultGst', 'fyStart', 'targetMargin'].includes(k) ? num(form[k]) : form[k]; });
    const counters = {}; if (changed.includes('nextNo')) counters.nextNo = Math.max(1, parseInt(form.nextNo, 10) || 1); if (changed.includes('nextProNo')) counters.nextProNo = Math.max(1, parseInt(form.nextProNo, 10) || 1);
    try { await onSave(patch, counters); setMsg('Settings saved.'); } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const [restoreData, setRestoreData] = useState(null);
  const doRestore = async () => { try { await onRestore(restoreData); setMsg('Backup restored.'); } catch (x) { setMsg(x.message); } };
  const restoreFile = e => {
    const f = e.target.files && e.target.files[0]; if (!f) return; e.target.value = '';
    const r = new FileReader();
    r.onload = async () => {
      let d; try { d = JSON.parse(r.result); if (!Array.isArray(d.invoices)) throw new Error('bad'); } catch (err) { setMsg('That file is not a valid backup.'); return; }
      setRestoreData(d);
    };
    r.readAsText(f);
  };
  const logoFile = e => { const f = e.target.files && e.target.files[0]; if (!f) return; resizeImage(f, 300, d => { if (d) setForm(x => ({ ...x, logo:d })); else setMsg('Could not read that image.'); }); e.target.value = ''; };
  const s = form;
  return (
    <div className="space-y-6">
      <section className="card">
        <h2 className="h-title mb-4">Business details <span className="text-sm font-medium text-muted">(printed on invoices)</span></h2>
        <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
          <div className="flex flex-col items-center gap-3"><Logo settings={s} size={112} />
            <label className="btn btn-soft cursor-pointer">Change logo<input type="file" accept="image/*" onChange={logoFile} className="sr-only" /></label>
            {s.logo && <button onClick={() => setForm(f => ({ ...f, logo:null }))} className="text-xs font-semibold text-muted hover:text-ink">Use default logo</button>}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Company name"><input className="input" value={s.company} onChange={set('company')} /></Field>
            <Field label="Tagline"><input className="input" value={s.tagline} onChange={set('tagline')} /></Field>
            <Field label="Address"><input className="input" value={s.address} onChange={set('address')} /></Field>
            <Field label="Phone / WhatsApp number" hint="Shown on invoices and in WhatsApp messages."><input className="input" inputMode="tel" value={s.phone} onChange={set('phone')} /></Field>
            <Field label="Email"><input className="input" value={s.email} onChange={set('email')} /></Field>
            <Field label="GSTIN"><input className="input" value={s.gstin} onChange={e => setForm(f => ({ ...f, gstin:e.target.value.toUpperCase() }))} /></Field>
          </div>
        </div>
      </section>

      {partners && <PartnersCard partners={partners} onSave={onSave} />}
      <section className="card">
        <h2 className="h-title mb-4">Numbering, tax &amp; targets</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Invoice prefix"><input className="input" value={s.prefix} onChange={set('prefix')} /></Field>
          <Field label="Next invoice number" hint="Numbers are issued by the server, so two users never get the same one."><input inputMode="numeric" className="input" value={s.nextNo} onChange={set('nextNo')} /></Field>
          <Field label="Default GST %"><input inputMode="decimal" className="input" value={s.defaultGst} onChange={set('defaultGst')} /></Field>
          <Field label="Proforma prefix"><input className="input" value={s.proPrefix} onChange={set('proPrefix')} /></Field>
          <Field label="Next proforma number"><input inputMode="numeric" className="input" value={s.nextProNo} onChange={set('nextProNo')} /></Field>
          <Field label="Financial year starts in" hint="Controls the Quarter and Year targets."><select className="input" value={s.fyStart} onChange={e => setForm(f => ({ ...f, fyStart:+e.target.value }))}>{MONTHS_LONG.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></Field>
          <Field label="Profit margin goal %" hint="Used by the smart target suggestion."><input inputMode="decimal" className="input" value={s.targetMargin} onChange={set('targetMargin')} /></Field>
        </div>
      </section>

      <section className="card">
        <div className="mb-1 flex items-center justify-between"><h2 className="h-title">WhatsApp messages</h2><button onClick={() => setForm(f => ({ ...f, shareTemplate:DEFAULT_SHARE_TEMPLATE, reminderTemplate:DEFAULT_REMINDER_TEMPLATE }))} className="text-sm font-semibold text-gold-dark hover:underline">Reset to default</button></div>
        <p className="mb-4 text-xs text-muted">Placeholders: {'{customer} {company} {tagline} {invoice} {doc} {date} {total} {balance} {phone}'}</p>
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="Invoice share message"><textarea className="input min-h-[200px] leading-relaxed" value={s.shareTemplate} onChange={set('shareTemplate')} /></Field>
          <Field label="Payment reminder message"><textarea className="input min-h-[200px] leading-relaxed" value={s.reminderTemplate} onChange={set('reminderTemplate')} /></Field>
        </div>
      </section>

      <div className={`sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-full bg-navy px-5 py-3 text-white shadow-pop transition ${dirty || msg ? '' : 'hidden'}`}>
        <span className="text-sm font-semibold">{dirty ? 'You have unsaved changes' : msg}</span>
        {dirty && <><button onClick={save} disabled={busy} className="btn btn-gold !py-2">{busy ? 'Saving…' : 'Save changes'}</button><button onClick={() => { setForm(base); setMsg(''); }} className="text-sm font-semibold text-white/70 hover:text-white">Discard</button>{msg && <span className="text-sm text-gold-light">{msg}</span>}</>}
      </div>

      <UsersCard me={user} notify={notify} />

      <TemplateCard settings={db.settings} onSave={onSaveColumns} />

      <ExcelCard onImported={onImported} />

      <section className="card">
        <h2 className="h-title mb-1">Data · backup &amp; restore</h2>
        <p className="mb-4 text-sm text-muted">All data lives in the Postgres database on the server. A backup file is still a good idea before big changes. You can also restore a backup file exported from the old single-file app.</p>
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={() => downloadBackup().then(() => setMsg('Backup downloaded.')).catch(e => setMsg(e.message))} className="btn btn-primary"><Icon name="download" size={15} />Download backup</button>
          <label className="btn btn-soft cursor-pointer">Restore from backup<input type="file" accept="application/json,.json" onChange={restoreFile} className="sr-only" /></label>
          <ConfirmButton onConfirm={async () => { try { await onClear(); setMsg('All invoices, expenses and targets cleared.'); } catch (e) { setMsg(e.message); } }} label="Clear all data" icon="trash" className="btn btn-danger-ghost" />
        </div>
      </section>
      <ClearRangeCard fy={db.settings.fyStart || 1} onDone={onImported} notify={notify} />
      <section className="card flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="h-title mb-1">Activity log</h2><p className="text-sm text-muted">Who did what, per person and per day, with filters.</p></div>
        <button type="button" onClick={() => go('team')} className="btn btn-soft"><Icon name="users" size={15} />Open Team activity</button>
      </section>
      {restoreData && <ConfirmModal title="Restore this backup?" confirmLabel="Restore backup" danger onConfirm={doRestore} onClose={() => setRestoreData(null)}>This file has <b className="text-navy">{restoreData.invoices.length} invoices</b>. Restoring <b className="text-rose-600">replaces</b> all current invoices, expenses and targets with what is in the file. Download a backup of the current data first if you may need it.</ConfirmModal>}
    </div>
  );
}
