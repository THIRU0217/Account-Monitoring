/* =====================================================================
   APP SHELL · login, data sync, roles
   ===================================================================== */
const NAV = [
  { group:'Overview', items:[['dashboard', 'Dashboard', 'dashboard'], ['targets', 'Targets', 'target']] },
  { group:'Sales', items:[['invoices', 'Invoices', 'file'], ['new', 'New invoice', 'plus'], ['collections', 'Collections', 'bell']] },
  { group:'Finance', items:[['revenue', 'Revenue', 'trend'], ['expenses', 'Expenses', 'wallet']] },
  { group:'Setup', items:[['price', 'Price list', 'tag', true], ['settings', 'Settings', 'sliders', true], ['team', 'Team activity', 'users', true]] }, // 4th item = admin only
];
const TITLES = {
  dashboard:['Dashboard', 'Revenue, collections and targets at a glance'], targets:['Targets', 'Set by the admin · week, month, quarter, year or custom dates'],
  invoices:['Invoices', 'Search, filter and share every bill'], new:['New invoice', 'Sq.ft job work or item / rate billing'],
  collections:['Collections', 'Chase pending payments on WhatsApp'], revenue:['Revenue analysis', 'Month-wise performance'],
  expenses:['Expenses', 'Record and review business costs'], price:['Price list', 'Rates used when you create invoices'], settings:['Settings', 'Business details, numbering, team, messages and backup'], team:['Team activity', 'What each person did and the results of their work'],
};
const POLL_MS = 20000;
const numOf = no => parseInt(String(no).replace(/\D/g, ''), 10) || 0;

function LoginScreen({ onDone }) {
  const [u, setU] = useState(''), [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try { const r = await api('POST', '/auth/login', { username:u, password:p }); setToken(r.token); onDone(); }
    catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <div className="side-bg grid min-h-screen place-items-center p-5">
      <div className="anim-pop w-full max-w-md rounded-2xl bg-white p-8 shadow-pop">
        <div className="flex flex-col items-center text-center">
          <Logo settings={{}} size={112} />
          <div className="mt-3 font-serif text-2xl font-semibold tracking-wide text-navy">MAS Interior Factory</div>
          <div className="mt-1 text-[11px] font-semibold uppercase tracking-[.26em] text-muted">Accounts · Sign in</div>
        </div>
        <form onSubmit={submit} className="mt-7 space-y-4">
          <Field label="Username"><input autoFocus autoComplete="username" className="input" value={u} onChange={e => setU(e.target.value)} required /></Field>
          <Field label="Password"><input type="password" autoComplete="current-password" className="input" value={p} onChange={e => setP(e.target.value)} required /></Field>
          {err && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{err}</p>}
          <button disabled={busy} className="btn btn-primary w-full !py-3.5 disabled:opacity-60">{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </div>
    </div>
  );
}

function PasswordModal({ forced, onClose, onDone, onSignOut }) {
  const [cur, setCur] = useState(''), [nw, setNw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try { const r = await POST('/auth/change-password', { current:cur, new:nw }); setToken(r.token); onDone(); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Modal open onClose={forced ? undefined : onClose} title="Change password">
      <div className="flex items-center gap-3 pr-10"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-navy text-gold-light"><Icon name="lock" size={20} /></span>
        <div><h2 className="text-xl font-extrabold tracking-tight text-navy">{forced ? 'Set a new password' : 'Change password'}</h2><p className="text-sm text-muted">{forced ? 'You are using a temporary password. Choose your own to continue.' : 'Use at least 8 characters.'}</p></div></div>
      <form onSubmit={go} className="mt-5 space-y-3">
        <Field label="Current password"><input autoFocus type="password" autoComplete="current-password" className="input" value={cur} onChange={e => setCur(e.target.value)} required /></Field>
        <Field label="New password (8+ characters)"><input type="password" autoComplete="new-password" minLength={8} className="input" value={nw} onChange={e => setNw(e.target.value)} required /></Field>
        {err && <p role="alert" className="text-sm font-semibold text-rose-600">{err}</p>}
        <div className="flex gap-2"><button disabled={busy} className="btn btn-primary flex-1">Save password</button><button type="button" onClick={forced ? onSignOut : onClose} className="btn btn-soft">{forced ? 'Sign out' : 'Cancel'}</button></div>
      </form>
    </Modal>
  );
}

function NoticeCard({ n, onClose, go }) {
  const hasTarget = n.target > 0;
  return (
    <div role="status" className="anim-slide-up fixed bottom-5 right-5 z-[65] w-[380px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-line bg-white shadow-pop">
      <div className="flex items-center justify-between bg-gradient-to-r from-navy to-[#26385F] px-5 py-3 text-white">
        <div className="flex items-center gap-2 text-sm font-bold"><Icon name="spark" size={16} className="text-gold-light" />Today's focus</div>
        <button onClick={onClose} aria-label="Dismiss" className="grid h-7 w-7 place-items-center rounded-full bg-white/10 hover:bg-white/20"><Icon name="x" size={14} /></button>
      </div>
      <div className="space-y-3 p-5 text-sm">
        {hasTarget ? (
          <div className="flex items-center gap-4">
            <Ring pct={n.pct} size={74} stroke={9} color={n.pct >= 100 ? COLORS.emerald : COLORS.gold}><span className="text-sm font-extrabold text-navy">{Math.round(n.pct)}%</span></Ring>
            <p className="text-ink">{n.remaining > 0
              ? <>Earn about <b className="text-navy">{inr(n.perDay)}</b> a day for the next <b>{n.daysLeft}</b> day{n.daysLeft > 1 ? 's' : ''} to reach the {n.monthLabel} target of <b>{inr(n.target)}</b>{n.source === 'suggested' ? ' (suggested)' : ''}.</>
              : <>The {n.monthLabel} target of <b>{inr(n.target)}</b> is achieved. Keep the momentum going.</>}</p>
          </div>
        ) : <p className="text-ink">Create your first invoices and set a monthly target to start tracking progress.</p>}
        {n.pendCount > 0 && <p className="rounded-2xl bg-rose-50 px-3 py-2 text-rose-800"><b>{n.pendCount}</b> pending bill{n.pendCount > 1 ? 's' : ''} worth <b>{inr(n.pendTotal)}</b>{n.oldest ? <>. Oldest: {n.oldest.inv.customer} ({n.oldest.age} days).</> : '.'}</p>}
        <div className="flex gap-2 pt-1">
          <button onClick={() => { go('targets'); onClose(); }} className="btn btn-primary !px-4 !py-2"><Icon name="target" size={14} />Targets</button>
          {n.pendCount > 0 && <button onClick={() => { go('collections'); onClose(); }} className="btn btn-wa !px-4 !py-2"><Icon name="chat" size={14} />Send reminders</button>}
        </div>
      </div>
    </div>
  );
}

function App({ boot, onLogout }) {
  const [db, setDb] = useState(() => fromServer(boot));
  const [user, setUser] = useState(boot.user);
  const admin = user.role === 'admin';
  const [page, setPage] = useState('dashboard');
  const [navOpen, setNavOpen] = useState(false), [menu, setMenu] = useState(false), [pwModal, setPwModal] = useState(false);
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [range, setRange] = useState(() => rangeFor('month', today(), fromServer(boot).settings.fyStart || 1));
  const [selNo, setSelNo] = useState(null);
  const [draft, setDraft] = useState(() => withLines(blankDraft(db.settings, db.items, db.jobs), db.items, db.jobs));
  const [share, setShare] = useState(null);
  const [notice, setNotice] = useState(false);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(false), 12000); return () => clearTimeout(t); }, [notice]); // never sits over the Save button for long
  useEffect(() => { if (page === 'new') setNotice(false); }, [page]);
  const [toast, setToast] = useState('');
  const [online, setOnline] = useState(true), [syncErr, setSyncErr] = useState(false);
  const ver = useRef(boot.version), saving = useRef(false);
  const s = db.settings;

  /* ---- sync with the server ---- */
  const refetch = useCallback(async () => { const b = await GET('/bootstrap'); ver.current = b.version; setDb(fromServer(b)); setUser(b.user); }, []);
  const afterWrite = async () => { // our own write bumps the version by exactly 1; anything else means someone else changed data too
    try { const { version } = await GET('/version'); if (version === ver.current + 1) ver.current = version; else if (version !== ver.current) await refetch(); setSyncErr(false); } catch (e) { if (e.offline) setOnline(false); else setSyncErr(true); }
  };
  const poll = useCallback(async () => {
    try { const { version } = await GET('/version'); setOnline(true); if (version !== ver.current) await refetch(); setSyncErr(false); }
    catch (e) { if (e.offline) setOnline(false); else setSyncErr(true); }
  }, [refetch]);
  useEffect(() => {
    const t = setInterval(poll, POLL_MS), onVis = () => { if (document.visibilityState === 'visible') poll(); };
    document.addEventListener('visibilitychange', onVis); window.addEventListener('focus', poll);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('focus', poll); };
  }, [poll]);

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2800); return () => clearTimeout(t); }, [toast]);
  useEffect(() => {
    let seen = ''; try { seen = localStorage.getItem(NOTIFY_KEY) || ''; } catch (e) {}
    if (seen === today()) return;
    const t = setTimeout(() => { setNotice(true); try { localStorage.setItem(NOTIFY_KEY, today()); } catch (e) {} }, 900);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => { if (!admin && (page === 'price' || page === 'settings' || page === 'team')) setPage('dashboard'); }, [admin, page]);

  const fail = e => setToast(e.message || 'Something went wrong.');
  const putInvoice = inv => setDb(d => ({ ...d, invoices:d.invoices.map(i => i.no === inv.no ? normInvoice(inv) : i) }));
  const go = p => { setPage(p); setNavOpen(false); setMenu(false); window.scrollTo && window.scrollTo(0, 0); };
  const openInv = no => { setSelNo(no); go('invoices'); };
  const freshDraft = (keep = {}) => withLines(blankDraft(s, db.items, db.jobs, keep), db.items, db.jobs);
  const startNew = () => { setDraft(freshDraft()); go('new'); };
  const askAdmin = cb => { if (admin) cb(); else setToast('Only the admin can do this.'); };

  /* ---- invoices ---- */
  const saveInvoice = async () => {
    if (saving.current) return;
    saving.current = true;
    try {
      const inv = normInvoice(await POST('/invoices', draft));
      const pro = inv.docType === 'proforma', k = pro ? 'nextProNo' : 'nextNo';
      setDb(d => ({ ...d, invoices:[inv, ...d.invoices], [k]:Math.max(d[k], numOf(inv.no) + 1) }));
      setDraft(freshDraft({ docType:draft.docType, billType:draft.billType, mode:draft.mode }));
      setSelNo(null); go('invoices'); setShare({ no:inv.no, kind:'share', saved:true });
      afterWrite();
    } catch (e) { fail(e); }
    saving.current = false;
  };
  const recordPayment = async (no, amount, mode = '', ref = '') => { try { putInvoice(await POST(`/invoices/${encodeURIComponent(no)}/payments`, { amount, mode, ref })); setToast(`Payment of ${inr2(amount)} recorded`); afterWrite(); } catch (e) { fail(e); } };
  const saveLayout = async layout => { const saved = await PUT('/auth/dashboard', layout); setUser(u => ({ ...u, dashboard:saved })); setToast('Dashboard saved'); };
  const voidPayment = async (no, id) => { try { putInvoice(await DEL(`/invoices/${encodeURIComponent(no)}/payments/${id}`)); setToast('Payment voided'); afterWrite(); } catch (e) { fail(e); } };
  const deleteInvoice = async no => { try { await DEL('/invoices/' + encodeURIComponent(no)); setDb(d => ({ ...d, invoices:d.invoices.filter(i => i.no !== no) })); setSelNo(null); setToast(`Deleted ${no}`); afterWrite(); } catch (e) { fail(e); } };
  const convertInvoice = async no => {
    try {
      const inv = normInvoice(await POST(`/invoices/${encodeURIComponent(no)}/convert`));
      setDb(d => ({ ...d, invoices:d.invoices.map(i => i.no === no ? inv : i), nextNo:Math.max(d.nextNo, numOf(inv.no) + 1) }));
      setSelNo(inv.no); setToast(`Converted to tax invoice ${inv.no}`); afterWrite();
    } catch (e) { fail(e); }
  };
  const patchInvoice = async (no, patch) => { try { putInvoice(await PATCH('/invoices/' + encodeURIComponent(no), patch)); afterWrite(); } catch (e) { fail(e); } };
  const logSend = async (no, kind) => { if (kind !== 'reminder') return; try { putInvoice(await POST(`/invoices/${encodeURIComponent(no)}/reminders`)); afterWrite(); } catch (e) {} };

  /* ---- targets, expenses, prices, settings ---- */
  const saveTarget = async t => {
    try {
      const r = await PUT('/targets', t);
      setDb(d => { const rest = d.targets.filter(x => !(x.start === t.start && x.end === t.end)); return { ...d, targets:r ? [...rest, r].sort((a, b) => a.start < b.start ? -1 : 1) : rest }; });
      setToast(r ? 'Target saved' : 'Target removed'); afterWrite();
    } catch (e) { fail(e); }
  };
  const deleteTarget = async id => { try { await DEL('/targets/' + id); setDb(d => ({ ...d, targets:d.targets.filter(x => x.id !== id) })); setToast('Target deleted'); afterWrite(); } catch (e) { fail(e); } };
  const addExpense = async e => {
    try { const r = await POST('/expenses', { date:e.date, cat:e.cat, desc:e.desc || '', amount:num(e.amount) }); setDb(d => ({ ...d, expenses:[r, ...d.expenses] })); setToast('Expense added'); afterWrite(); } catch (x) { fail(x); }
  };
  const deleteExpense = async id => { try { await DEL('/expenses/' + id); setDb(d => ({ ...d, expenses:d.expenses.filter(e => String(e.id) !== String(id)) })); setToast('Expense deleted'); afterWrite(); } catch (e) { fail(e); } };
  const savePrices = async (items, jobs) => { const [i, j] = await Promise.all([PUT('/items', items), PUT('/jobs', jobs)]); setDb(d => ({ ...d, items:i, jobs:j })); afterWrite(); };
  const saveSettings = async (patch, counters) => {
    if (Object.keys(patch).length) { const r = await PATCH('/settings', patch); setDb(d => ({ ...d, settings:{ ...DEFAULT_SETTINGS, ...r } })); }
    if (Object.keys(counters).length) { const r = await PUT('/counters', counters); setDb(d => ({ ...d, ...r })); }
    afterWrite();
  };
  const saveColumns = async patch => { const r = await PATCH('/settings', patch); setDb(d => ({ ...d, settings:{ ...DEFAULT_SETTINGS, ...r } })); afterWrite(); };
  const restore = async d => { await POST('/backup/restore', d); setSelNo(null); await refetch(); };
  const clearAll = async () => { await POST('/admin/clear'); setSelNo(null); await refetch(); };

  const shareInv = share ? db.invoices.find(i => i.no === share.no) : null;
  const drawerProps = { settings:s, onPay:recordPayment, onVoid:voidPayment, onDelete:deleteInvoice, onConvert:convertInvoice, onShare:inv => setShare({ no:inv.no, kind:'share' }), onRemind:inv => setShare({ no:inv.no, kind:'reminder' }), onPatch:patchInvoice, canDelete:admin };
  const [title, sub] = TITLES[page];
  const years = [...new Set([+year, ...db.invoices.map(i => +i.date.slice(0, 4)), ...db.expenses.map(e => +e.date.slice(0, 4))])].sort((a, b) => a - b);

  let content;
  if (page === 'dashboard') content = <DashboardPage layout={user.dashboard || {}} onSaveLayout={saveLayout} db={db} range={range} setRange={setRange} openInv={openInv} go={go} onRemind={inv => setShare({ no:inv.no, kind:'reminder' })} notice={() => setNotice(true)} />;
  else if (page === 'targets') content = <TargetsPage db={db} range={range} setRange={setRange} admin={admin} askAdmin={askAdmin} onSaveTarget={saveTarget} onDeleteTarget={deleteTarget} />;
  else if (page === 'invoices') content = <InvoicesPage db={db} selNo={selNo} setSelNo={setSelNo} onNew={startNew} drawerProps={drawerProps} />;
  else if (page === 'new') content = <NewInvoicePage db={db} draft={draft} setDraft={setDraft} onSave={saveInvoice} />;
  else if (page === 'collections') content = <CollectionsPage db={db} openInv={openInv} onPatch={patchInvoice} onRemind={inv => setShare({ no:inv.no, kind:'reminder' })} />;
  else if (page === 'revenue') content = <RevenuePage db={db} year={year} />;
  else if (page === 'expenses') content = <ExpensesPage db={db} year={year} onAdd={addExpense} onDelete={deleteExpense} canDelete={admin} />;
  else if (page === 'price') content = <PricePage db={db} onSave={savePrices} />;
  else if (page === 'team') content = admin ? <TeamPage range={range} setRange={setRange} fy={s.fyStart || 1} /> : null;
  else content = <SettingsPage go={go} db={db} user={user} onSave={saveSettings} onSaveColumns={saveColumns} onClear={clearAll} onRestore={restore} onImported={refetch} notify={setToast} />;

  const pendingCount = pendingList(db).length;
  const initials = (user.fullName || user.username).split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
      {navOpen && <div className="fixed inset-0 z-40 bg-navy/50 lg:hidden" onClick={() => setNavOpen(false)} aria-hidden="true" />}
      <aside className={`${navOpen ? 'fixed inset-y-0 left-0 z-50 flex w-[272px]' : 'hidden'} side-bg flex-col overflow-y-auto text-white lg:sticky lg:top-0 lg:flex lg:h-screen`}>
        <div className="flex flex-col items-center px-6 pb-4 pt-7 text-center">
          <Logo settings={s} size={104} />
          <div className="mt-3 font-serif text-xl font-semibold leading-tight tracking-wide gold-text">{s.company}</div>
          <div className="mt-1 text-[10px] font-semibold uppercase tracking-[.26em] text-white/50">Accounts</div>
        </div>
        <nav aria-label="Main" className="flex-1 space-y-5 px-3 pb-4 pt-2">
          {NAV.map(g => {
            const items = g.items.filter(it => !it[3] || admin);
            return items.length > 0 && (
              <div key={g.group}>
                <div className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[.2em] text-white/35">{g.group}</div>
                <div className="space-y-0.5">
                  {items.map(([id, label, icon]) => (
                    <button key={id} onClick={() => id === 'new' ? startNew() : go(id)} aria-current={page === id ? 'page' : undefined} className={`nav-item ${page === id ? 'nav-on' : ''}`}>
                      <Icon name={icon} size={18} /><span>{label}</span>
                      {id === 'collections' && pendingCount > 0 && <span className="ml-auto rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white">{pendingCount}</span>}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>
        <div className="m-3 rounded-2xl bg-white/[.07] p-4 text-xs text-white/60 ring-1 ring-white/10">
          <div className="mb-1 flex items-center gap-2 font-semibold text-white/80"><span className={`h-2 w-2 rounded-full ${online ? 'bg-emerald-400' : 'bg-rose-400'}`} />{online ? 'Connected to server' : 'Server not reachable'}</div>
          {online ? 'Data is saved on the server and shared with your team.' : 'Changes cannot be saved until the connection returns.'}
        </div>
      </aside>

      <div className="min-w-0">
        {online && syncErr && <div role="status" className="bg-amber-500 px-5 py-2 text-center text-sm font-semibold text-white">Could not refresh the latest data. Retrying…</div>}
        {!online && <div role="alert" className="bg-rose-600 px-5 py-2 text-center text-sm font-semibold text-white">Cannot reach the server. Check your connection. Nothing will be saved until it is back.</div>}
        <header className="sticky top-0 z-30 border-b border-line bg-white">
          <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3 px-5 py-4 md:px-8">
            <div className="flex items-center gap-3">
              <button onClick={() => setNavOpen(true)} aria-label="Open menu" className="grid h-10 w-10 place-items-center rounded-full bg-mist lg:hidden"><Icon name="menu" size={18} /></button>
              <div><h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-navy">{title}</h1><p className="text-sm text-muted">{sub}</p></div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {(page === 'revenue' || page === 'expenses') && (
                <label className="flex items-center gap-2 text-sm font-semibold text-muted">Year
                  <select value={year} onChange={e => setYear(e.target.value)} className="input !w-auto !rounded-full font-bold">{years.map(y => <option key={y} value={String(y)}>{y}</option>)}</select>
                </label>
              )}
              <button onClick={() => setNotice(n => !n)} aria-label="Today's focus" title="Today's focus" className="relative grid h-10 w-10 place-items-center rounded-full bg-mist text-navy hover:bg-navy/10"><Icon name="bell" size={18} /><i className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-gold" /></button>
              {page !== 'new' && <button onClick={startNew} className="btn btn-primary"><Icon name="plus" size={16} />New invoice</button>}
              <div className="relative">
                <button onClick={() => setMenu(m => !m)} aria-haspopup="menu" aria-expanded={menu} aria-label="Account menu" className="flex items-center gap-2 rounded-full bg-mist py-1 pl-1 pr-3 text-sm font-semibold text-navy hover:bg-navy/10">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-gold-light to-gold-dark text-xs font-extrabold text-navy">{initials}</span>{user.username}
                </button>
                {menu && (
                  <div role="menu" className="anim-pop absolute right-0 top-12 z-50 w-60 rounded-2xl bg-white p-2 shadow-pop ring-1 ring-navy/10">
                    <div className="px-3 py-2"><div className="font-bold text-navy">{user.fullName || user.username}</div><div className="text-xs text-muted">{admin ? 'Admin' : 'Staff'}</div></div>
                    <button role="menuitem" onClick={() => { setMenu(false); setPwModal(true); }} className="nav-item !text-ink hover:!bg-sand"><Icon name="lock" size={16} />Change password</button>
                    <button role="menuitem" onClick={() => { setToken(''); onLogout(); }} className="nav-item !text-rose-600 hover:!bg-rose-50"><Icon name="x" size={16} />Sign out</button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>
        <main key={page} className="anim-fade mx-auto max-w-[1480px] p-5 md:p-8" onClick={() => menu && setMenu(false)}>{content}</main>
      </div>

      {pwModal && <PasswordModal onClose={() => setPwModal(false)} onDone={() => { setPwModal(false); setToast('Password changed'); }} />}
      {share && shareInv && <ShareModal key={share.no + share.kind} inv={shareInv} kind={share.kind} saved={share.saved} settings={s} onClose={() => setShare(null)} onPatch={patchInvoice} onLog={logSend} onView={() => { setSelNo(share.no); setShare(null); }} />}
      {notice && <NoticeCard n={dailyNotice(db)} onClose={() => setNotice(false)} go={go} />}
      {toast && <div role="status" className="anim-slide-up fixed bottom-6 left-1/2 z-[80] -translate-x-1/2 rounded-full bg-navy px-5 py-3 text-sm font-semibold text-white shadow-pop">{toast}</div>}
    </div>
  );
}

function Root() {
  const [boot, setBoot] = useState(null), [phase, setPhase] = useState(getToken() ? 'loading' : 'login'), [err, setErr] = useState('');
  const load = useCallback(async () => {
    setPhase('loading');
    try { setBoot(await GET('/bootstrap')); setPhase('ready'); }
    catch (e) { if (e.status === 401) setPhase('login'); else if (e.detail === 'password_change_required') setPhase('pw'); else { setErr(e.message); setPhase('error'); } }
  }, []);
  useEffect(() => { if (getToken()) load(); }, []);
  useEffect(() => { const f = () => { setBoot(null); setPhase('login'); }; window.addEventListener('mas-logout', f); return () => window.removeEventListener('mas-logout', f); }, []);
  useEffect(() => { const f = () => { setBoot(null); setPhase('pw'); }; window.addEventListener('mas-pwreq', f); return () => window.removeEventListener('mas-pwreq', f); }, []);
  const signOut = () => { setToken(''); setBoot(null); setPhase('login'); };
  if (phase === 'login') return <LoginScreen onDone={load} />;
  if (phase === 'pw') return <div className="side-bg min-h-screen"><PasswordModal forced onDone={load} onSignOut={signOut} /></div>;
  if (phase === 'ready' && boot) return <App key={boot.user.id} boot={boot} onLogout={() => { setBoot(null); setPhase('login'); }} />;
  return (
    <div className="side-bg grid min-h-screen place-items-center p-6 text-center text-white">
      {phase === 'error'
        ? <div><p className="text-lg font-bold">{err}</p><button onClick={load} className="btn btn-gold mt-4">Try again</button></div>
        : <div className="flex flex-col items-center gap-4"><Logo settings={{}} size={96} /><p className="text-sm text-white/70">Loading your accounts…</p></div>}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<Root />);
