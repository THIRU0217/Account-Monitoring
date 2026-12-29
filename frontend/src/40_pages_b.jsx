/* =====================================================================
   INVOICES · NEW INVOICE · SHARE / REMIND · COLLECTIONS
   ===================================================================== */
const isMobileUA = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');

/* ---------- WhatsApp share / reminder dialog ---------- */
function ShareModal({ inv, kind, saved, settings, onClose, onPatch, onLog, onView }) {
  const isRem = kind === 'reminder';
  const c = calc(inv);
  const [phone, setPhone] = useState(inv.phone || '');
  const [text, setText] = useState(() => isRem ? reminderText(inv, settings) : shareText(inv, settings));
  const [note, setNote] = useState('');
  const ok = validPhone(phone);
  const savePhone = () => { if (phone.trim() !== (inv.phone || '')) onPatch(inv.no, { phone:phone.trim() }); };
  const pdf = () => makeInvoicePdf(inv, settings);

  const send = async () => {
    savePhone();
    const name = pdfName(inv);
    if (!isRem && isMobileUA()) {
      try {
        const doc = pdf(), file = new File([doc.output('blob')], name, { type:'application/pdf' });
        if (navigator.canShare && navigator.canShare({ files:[file] })) {
          await navigator.share({ files:[file], text, title:name });
          onLog(inv.no, kind); setNote('Shared.'); return;
        }
      } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    if (!isRem) pdf().save(name);
    openWhatsApp(phone, text);
    onLog(inv.no, kind);
    setNote(isRem ? 'WhatsApp opened with your reminder. Press Send there.' : 'WhatsApp opened and the PDF was downloaded. Attach the PDF in the chat and press Send.');
  };

  return (
    <Modal open onClose={onClose} wide title={isRem ? 'Send payment reminder' : 'Share invoice'}>
      <div className="flex items-start gap-3 pr-10">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-white ${saved ? 'bg-emerald-500' : 'bg-[#1FAF5A]'}`}><Icon name={saved ? 'check' : 'chat'} size={22} /></span>
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-navy">{saved ? `${inv.no} saved` : isRem ? 'Send payment reminder' : 'Share invoice'}</h2>
          <p className="text-sm text-muted">{saved ? 'Share the soft copy with the client on WhatsApp now.' : `${inv.customer} · ${inv.no}`}</p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-3 rounded-2xl bg-sand/80 p-4 text-sm">
        <div><div className="text-[11px] font-bold uppercase tracking-wider text-muted">Customer</div><div className="truncate font-bold text-navy">{inv.customer}</div></div>
        <div><div className="text-[11px] font-bold uppercase tracking-wider text-muted">Total</div><div className="font-bold text-navy">{inr2(c.total)}</div></div>
        <div><div className="text-[11px] font-bold uppercase tracking-wider text-muted">Balance due</div><div className={`font-bold ${c.balance > 0.5 ? 'text-rose-600' : 'text-emerald-600'}`}>{inr2(c.balance)}</div></div>
      </div>

      <div className="mt-4 space-y-4">
        <Field label="Client WhatsApp number" hint={ok ? `Will open chat with +${waPhone(phone)}` : 'Enter a 10-digit mobile number (India +91 is added automatically).'}>
          <input className={`input ${phone && !ok ? '!border-rose-400' : ''}`} inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="e.g. 98765 43210" autoFocus={!inv.phone} />
        </Field>
        <Field label="Message (you can edit it before sending)">
          <textarea className="input min-h-[170px] leading-relaxed" value={text} onChange={e => setText(e.target.value)} />
        </Field>
      </div>

      {!isRem && <p className="mt-3 rounded-xl bg-gold/10 px-3 py-2 text-xs text-gold-dark">WhatsApp Web cannot receive a file automatically. The PDF downloads to your computer, then you drop it into the chat that opens.</p>}
      {note && <p role="status" className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700">{note}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button onClick={send} disabled={!ok || !text.trim()} className="btn btn-wa disabled:cursor-not-allowed disabled:opacity-40"><Icon name="chat" size={16} />{isRem ? 'Send reminder on WhatsApp' : 'Send on WhatsApp'}</button>
        <button onClick={() => pdf().save(pdfName(inv))} className="btn btn-soft"><Icon name="download" size={15} />Download PDF</button>
        <button onClick={() => { try { window.open(pdf().output('bloburl'), '_blank'); } catch (e) {} }} className="btn btn-soft"><Icon name="eye" size={15} />View / print</button>
        {saved && <button onClick={onView} className="btn btn-ghost ml-auto">Done</button>}
      </div>
    </Modal>
  );
}

/* ---------- invoice detail drawer ---------- */
function InvoiceDrawer({ inv, settings, onClose, onPay, onVoid, onDelete, onConvert, onShare, onRemind, onPatch, canDelete }) {
  const c = calc(inv), sq = inv.mode === 'sqft', fac = inv.mode === 'factory', inter = inv.mode === 'interior';
  const [amt, setAmt] = useState(''), [mode, setMode] = useState(''), [ref, setRef] = useState('');
  const [phone, setPhone] = useState(inv.phone || '');
  useEffect(() => { setPhone(inv.phone || ''); setAmt(''); setMode(''); setRef(''); }, [inv.no]);
  return (
    <>
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-white px-6 py-5">
        <div>
          <div className="flex flex-wrap items-center gap-2"><span className="text-xs font-bold text-gold-dark">{inv.no}</span>{isPro(inv) ? <Tag tone="amber">Proforma</Tag> : <Tag tone="navy">Invoice</Tag>}<Tag tone={inv.billType === 'nongst' ? 'slate' : 'teal'}>{inv.billType === 'nongst' ? 'Non-GST' : 'GST'}</Tag></div>
          <h2 className="mt-1 text-xl font-extrabold tracking-tight text-navy">{inv.customer}</h2>
          <p className="text-sm text-muted">{fmtDate(inv.date)}{inv.createdBy ? <span className="text-xs"> · by {inv.createdBy}</span> : null}</p>
        </div>
        <div className="flex items-center gap-2"><Pill status={c.status} /><button onClick={onClose} aria-label="Close details" className="grid h-9 w-9 place-items-center rounded-full bg-sand text-muted hover:text-ink"><Icon name="x" size={16} /></button></div>
      </div>

      <div className="space-y-5 p-6">
        <div className="rounded-2xl bg-gradient-to-br from-navy to-[#26385F] p-5 text-white shadow-lg">
          <p className="text-xs text-white/70">{isPro(inv) ? 'Proforma total' : 'Invoice total'}{inv.billType === 'nongst' ? '' : ' (incl. GST)'}</p>
          <p className="gold-text mt-1 text-3xl font-extrabold tracking-tight">{inr2(c.total)}</p>
          <div className="mt-3 flex gap-6 text-sm"><div><div className="text-white/60">Received</div><b>{inr2(c.paid)}</b></div><div><div className="text-white/60">Balance due</div><b className="text-gold-light">{inr2(c.balance)}</b></div></div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button onClick={() => onShare(inv)} className="btn btn-wa"><Icon name="chat" size={15} />{isPro(inv) ? 'Send proforma' : 'Send invoice'}</button>
          {!isPro(inv) && c.balance > 0.5 && <button onClick={() => onRemind(inv)} className="btn btn-gold"><Icon name="bell" size={15} />Send reminder</button>}
          <button onClick={() => makeInvoicePdf(inv, settings).save(pdfName(inv))} className="btn btn-soft"><Icon name="download" size={15} />PDF</button>
          <button onClick={() => { try { window.open(makeInvoicePdf(inv, settings).output('bloburl'), '_blank'); } catch (e) {} }} className="btn btn-soft"><Icon name="eye" size={15} />Print</button>
        </div>

        {(inv.address || inv.gstin || true) && (
          <div className="rounded-2xl bg-sand/70 p-4 text-sm">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">Customer</p>
            {inv.address && <p className="mb-1 text-ink">{inv.address}</p>}
            {inv.gstin && <p className="mb-1 text-muted">GSTIN {inv.gstin}</p>}
            <div className="mt-2 flex gap-2">
              <input aria-label="Customer WhatsApp number" className="input" inputMode="tel" placeholder="WhatsApp number" value={phone} onChange={e => setPhone(e.target.value)} />
              <button onClick={() => onPatch(inv.no, { phone:phone.trim() })} disabled={phone.trim() === (inv.phone || '')} className="btn btn-soft shrink-0 disabled:opacity-40">Save</button>
            </div>
          </div>
        )}

        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">Items</p>
          <ul className="divide-y divide-line rounded-2xl ring-1 ring-line">
            {c.lines.map((l, i) => (
              <li key={i} className="flex justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0">
                  <span className="block font-semibold text-navy">{l.desc}</span>
                  {l.pdesc && <span className="block text-xs text-muted">{l.pdesc}</span>}
                  {((inv.layout || {}).cols || []).filter(x => (l.extra || {})[x.key]).map(x => <span key={x.key} className="mr-3 text-xs text-muted">{x.label}: <b className="font-semibold text-navy">{l.extra[x.key]}</b></span>)}
                  <span className="text-xs text-muted">{fac ? `${l.sqft.toFixed(2)} sq.ft × ${inr2(l.rate)}` : inter ? `${l.qty} pcs${num(l.h) ? ` · H ${l.h} × W ${l.w} ft` : ''} × ${inr2(l.rate)}` : sq ? `${l.qty} pcs · H ${l.h} × W ${l.w} ft = ${l.sqft.toFixed(2)} sq.ft × ${inr2(l.rate)}` : `${l.qty} × ${inr2(l.rate)}${l.size ? ' · ' + l.size : ''}${l.sqft ? ` · ${l.sqft.toFixed(2)} sq.ft` : ''}`}</span>
                </span>
                <span className="font-bold text-navy">{inr2(l.amount)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{inr2(c.subtotal)}</dd></div>
            {c.sqft > 0 && <div className="flex justify-between"><dt className="text-muted">Total sq.ft</dt><dd>{c.sqft.toFixed(2)}</dd></div>}
            {c.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Offer ({c.offer}%)</dt><dd>− {inr2(c.discount)}</dd></div>}
            {inv.billType !== 'nongst' && <div className="flex justify-between"><dt className="text-muted">GST @ {c.rate}%</dt><dd>{inr2(c.gst)}</dd></div>}
          </dl>
        </div>

        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">Payments</p>
          {inv.payments.length === 0 ? <p className="text-sm text-muted">No payments yet.</p> : (
            <ul className="space-y-1.5 text-sm">{inv.payments.map((p, i) => <li key={i} className="flex justify-between rounded-xl bg-emerald-50/70 px-3 py-2"><span className="text-emerald-800">{p.date ? fmtDate(p.date) : `Payment ${i + 1}`}{p.mode ? <b className="ml-2 rounded-full bg-white px-2 py-0.5 text-xs">{p.mode}</b> : null}{p.ref ? <span className="ml-2 text-xs text-emerald-700/70">{p.ref}</span> : null}{p.createdBy ? <span className="ml-2 text-xs text-emerald-700/60">by {p.createdBy}</span> : null}</span><span className="flex items-center gap-2"><b className="text-emerald-800">{inr2(p.amount)}</b>{canDelete && p.id && <ConfirmButton onConfirm={() => onVoid(inv.no, p.id)} label="Void" className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-rose-600 hover:bg-rose-50" />}</span></li>)}</ul>
          )}
          {c.balance > 0.5 && (
            <form className="mt-3 flex gap-2" onSubmit={e => { e.preventDefault(); const v = Math.min(c.balance, num(amt)); if (v > 0) { onPay(inv.no, v, mode, ref.trim()); setAmt(''); setRef(''); } }}>
              <div className="flex-1 space-y-2">
                <input inputMode="decimal" aria-label="Payment amount" placeholder={`Up to ${inr2(c.balance)}`} value={amt} onChange={e => setAmt(e.target.value)} className="input" />
                <div className="flex gap-2">
                  <select aria-label="Payment mode" value={mode} onChange={e => setMode(e.target.value)} className="input"><option value="">Payment mode</option>{(settings.paymentModes || []).map(m => <option key={m}>{m}</option>)}</select>
                  <input aria-label="Reference" maxLength={60} placeholder="Reference (optional)" value={ref} onChange={e => setRef(e.target.value)} className="input" />
                </div>
              </div>
              <button className="btn btn-primary shrink-0 self-start">Record</button>
            </form>
          )}
        </div>

        {inv.reminders.length > 0 && <p className="text-xs text-muted">Reminders sent: {inv.reminders.map(r => fmtShort(r.date) + (r.sentBy ? ' by ' + r.sentBy : '')).join(', ')}</p>}

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          {isPro(inv) && <ConfirmButton onConfirm={() => onConvert(inv.no)} label="Convert to tax invoice" icon="receipt" className="btn btn-primary" />}
          {canDelete && <ConfirmButton onConfirm={() => onDelete(inv.no)} label="Delete" icon="trash" className="btn btn-danger-ghost ml-auto" />}
        </div>
        {isPro(inv) && <p className="text-xs text-muted">Converting issues a new tax invoice number dated today and moves it into revenue.</p>}
      </div>
    </>
  );
}

/* ---------- invoices list ---------- */
function SortTh({ k, sort, setSort, children, right }) {
  const on = sort.key === k;
  return (
    <th className={`th ${right ? 'text-right' : ''}`} aria-sort={on ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setSort({ key:k, dir:on ? -sort.dir : (k === 'status' ? 1 : -1) })} className={`inline-flex items-center gap-1 uppercase tracking-[.12em] ${on ? 'text-navy' : ''}`}>{children}<span className="text-[10px]">{on ? (sort.dir > 0 ? '▲' : '▼') : ''}</span></button>
    </th>
  );
}
function InvoicesPage({ db, selNo, setSelNo, onNew, drawerProps }) {
  const [q, setQ] = useState(''), [st, setSt] = useState('all'), [doc, setDoc] = useState('all'), [bill, setBill] = useState('all');
  const [sort, setSort] = useState({ key:'date', dir:-1 });
  const all = db.invoices.map(inv => ({ inv, c:calc(inv) }));
  const counts = { all:all.length, invoice:all.filter(x => !isPro(x.inv)).length, proforma:all.filter(x => isPro(x.inv)).length };
  const rows = all.filter(({ inv, c }) =>
    (st === 'all' || c.status === st) && (doc === 'all' || (doc === 'proforma') === isPro(inv)) &&
    (bill === 'all' || inv.billType === bill) && (inv.no + ' ' + inv.customer).toLowerCase().includes(q.toLowerCase()));
  const val = { date:x => x.inv.date, no:x => x.inv.no, customer:x => x.inv.customer.toLowerCase(), doc:x => isPro(x.inv) ? 1 : 0, total:x => x.c.total, balance:x => x.c.balance, status:x => STATUS_RANK[x.c.status] }[sort.key];
  rows.sort((a, b) => { const A = val(a), B = val(b); return (A < B ? -1 : A > B ? 1 : 0) * sort.dir || b.inv.no.localeCompare(a.inv.no); });
  const sel = db.invoices.find(i => i.no === selNo);

  return (
    <div className="space-y-5">
      <section className="card !p-5">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-[240px] flex-1"><span className="sr-only">Search invoices</span><Icon name="search" size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search invoice or customer" className="input !pl-10" /></label>
          <select aria-label="Filter by bill type" value={bill} onChange={e => setBill(e.target.value)} className="input !w-auto !rounded-full !pr-8 font-semibold">
            <option value="all">GST + Non-GST</option><option value="gst">GST only</option><option value="nongst">Non-GST only</option>
          </select>
          <button onClick={onNew} className="btn btn-primary"><Icon name="plus" size={16} />New invoice</button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <div role="group" aria-label="Filter by payment status" className="flex flex-wrap gap-2">
            {[['all', 'All'], ['unpaid', 'Unpaid'], ['partial', 'Partial'], ['paid', 'Paid']].map(([s, l]) => (
              <button key={s} aria-pressed={st === s} onClick={() => setSt(s)} className={`chip ${st === s ? 'chip-on' : ''}`}>{l}</button>
            ))}
          </div>
          <div role="group" aria-label="Filter by document type" className="flex flex-wrap gap-2 border-l border-line pl-6">
            {[['all', 'All documents'], ['invoice', 'Invoices'], ['proforma', 'Proforma']].map(([s, l]) => (
              <button key={s} aria-pressed={doc === s} onClick={() => setDoc(s)} className={`chip ${doc === s ? 'chip-gold' : ''}`}>{l}<span className="ml-1.5 text-xs opacity-70">{counts[s]}</span></button>
            ))}
          </div>
        </div>
      </section>

      <section className="card !p-2 sm:!p-3" aria-label="Invoice list">
        {rows.length === 0 ? <EmptyState icon="file" title="No invoices match" text="Try another search or filter, or create a new invoice." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-line">
                <SortTh k="no" sort={sort} setSort={setSort}>Invoice</SortTh><SortTh k="date" sort={sort} setSort={setSort}>Date</SortTh><SortTh k="customer" sort={sort} setSort={setSort}>Customer</SortTh>
                <SortTh k="doc" sort={sort} setSort={setSort}>Document</SortTh><th className="th">Bill</th><th className="th">Type</th>
                <SortTh k="total" sort={sort} setSort={setSort} right>Total</SortTh><SortTh k="balance" sort={sort} setSort={setSort} right>Balance</SortTh><SortTh k="status" sort={sort} setSort={setSort}>Status</SortTh>
              </tr></thead>
              <tbody>
                {rows.map(({ inv, c }) => (
                  <tr key={inv.no} tabIndex={0} onClick={() => setSelNo(inv.no)} onKeyDown={e => { if (e.key === 'Enter') setSelNo(inv.no); }} className={`cursor-pointer border-b border-line/60 outline-none transition hover:bg-sand/70 focus-visible:bg-sand ${selNo === inv.no ? 'bg-gold/10' : ''}`}>
                    <td className="td font-bold text-navy">{inv.no}</td>
                    <td className="td text-muted">{fmtDate(inv.date)}</td>
                    <td className="td font-medium">{inv.customer}</td>
                    <td className="td">{isPro(inv) ? <Tag tone="amber">Proforma</Tag> : <span className="text-xs text-muted">Invoice</span>}</td>
                    <td className="td"><Tag tone={inv.billType === 'nongst' ? 'slate' : 'teal'}>{inv.billType === 'nongst' ? 'Non-GST' : 'GST'}</Tag></td>
                    <td className="td text-muted">{MODE_LABEL[inv.mode] || 'Item bill'}</td>
                    <td className="td text-right font-semibold">{inr(c.total)}</td>
                    <td className={`td text-right ${c.balance > 0.5 ? 'font-semibold text-rose-600' : 'text-muted'}`}>{inr(c.balance)}</td>
                    <td className="td"><Pill status={c.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <Drawer open={!!sel} onClose={() => setSelNo(null)} label="Invoice details">
        {sel && <InvoiceDrawer inv={sel} onClose={() => setSelNo(null)} {...drawerProps} />}
      </Drawer>
    </div>
  );
}

/* ---------- new invoice ---------- */
function NewInvoicePage({ db, draft, setDraft, onSave }) {
  const fac = draft.mode === 'factory', sq = hasHW(draft.mode), nong = draft.billType === 'nongst', pro = draft.docType === 'proforma';
  const list = fac ? db.items : db.jobs;
  const setMode = m => setDraft(d => ({ ...d, mode:m, lines:[newLine(m, db.items, db.jobs)] }));
  const setLine = (i, patch) => setDraft(d => ({ ...d, lines:d.lines.map((l, idx) => idx === i ? { ...l, ...patch } : l) }));
  const setDesc = (i, name) => {
    const it = list.find(x => x.name.toLowerCase() === name.trim().toLowerCase());
    setLine(i, it ? { desc:name, rate:it.rate } : { desc:name });
  };
  const removeLine = i => setDraft(d => ({ ...d, lines:d.lines.filter((_, idx) => idx !== i) }));
  const addLine = () => setDraft(d => ({ ...d, lines:[...d.lines, newLine(d.mode, db.items, db.jobs)] }));
  const c = calc({ ...draft, payments:draft.advance ? [{ amount:num(draft.advance) }] : [] });
  const adv = num(draft.advance);
  const half = draft.lines.some(l => fac ? num(l.rate) > 0 && String(l.desc || '').trim() && !num(l.area) && draft.lines.length > 1 : draft.mode === 'interior' && !num(l.h) !== !num(l.w));
  const problem = !draft.customer.trim() ? 'Add a customer name.' : half ? (fac ? 'A line is missing its Sq.ft.' : 'A line needs both Height and Width.')
    : c.subtotal <= 0 ? (fac ? 'Enter the Sq.ft and rate.' : 'Add at least one priced line.')
    : draft.lines.some(l => calc({ ...draft, lines:[l] }).subtotal > 0 && !String(l.desc || '').trim()) ? 'Every priced line needs a description.'
    : adv < 0 ? "Advance can't be negative." : adv > c.total + 0.01 ? 'Advance is more than the bill total.' : '';
  const ready = !problem;
  const no = pro ? db.settings.proPrefix + String(db.nextProNo).padStart(4, '0') : db.settings.prefix + String(db.nextNo).padStart(4, '0');
  const sub = 'px-2 pb-2 text-left text-[10px] font-bold uppercase tracking-[.12em] text-muted';
  // columns the client added or hid in Settings
  const hid = db.settings.hiddenColumns || [], xc = db.settings.customColumns || [];
  const showP = !hid.includes('pdesc'), showSize = draft.mode === 'item' && !hid.includes('size');
  // the order the admin chose in Settings; columns that do not apply to this bill type are left out
  const xmap = Object.fromEntries(xc.map(x => [x.key, x]));
  const seq = orderOf(xc, db.settings.columnOrder).filter(id => id === 'hw' ? sq : id === 'size' ? showSize : id === 'pdesc' ? showP : id === 'area' ? fac : id === 'qty' ? !fac : true);
  const heads = { desc:['Description', 'min-w-[210px]'], pdesc:['Product description', 'min-w-[190px]'], size:['Size', 'w-36'], qty:['Qty', 'w-20'], area:['Sq.ft', 'w-28'], rate:['Rate ₹', 'w-28'], amount:['Amount', 'w-32 text-right'] };
  const td = 'px-2 py-2.5';
  const cell = (id, l, i) => {
    if (xmap[id]) { const x = xmap[id]; return <td key={id} className={td}><input aria-label={`${x.label} line ${i + 1}`} inputMode={x.type === 'number' ? 'decimal' : undefined} maxLength={200} className={'input' + (x.type === 'number' ? ' text-right' : '')} value={(l.extra || {})[x.key] ?? ''} onChange={e => setExtra(i, x.key, e.target.value)} /></td>; }
    switch (id) {
      case 'desc': return <td key={id} className={td}><input aria-label={`Description line ${i + 1}`} list="descList" className="input" value={l.desc} onChange={e => setDesc(i, e.target.value)} placeholder="Pick or type" /></td>;
      case 'pdesc': return <td key={id} className={td}><input aria-label={`Product description line ${i + 1}`} className="input" value={l.pdesc || ''} onChange={e => setLine(i, { pdesc:e.target.value })} placeholder="e.g. Walnut laminate, gloss" /></td>;
      case 'hw': return [<td key="h" className={td}><input aria-label={`Height line ${i + 1}`} inputMode="decimal" className="input" value={l.h} onChange={e => setLine(i, { h:e.target.value })} /></td>,
                         <td key="w" className={td}><input aria-label={`Width line ${i + 1}`} inputMode="decimal" className="input" value={l.w} onChange={e => setLine(i, { w:e.target.value })} /></td>];
      case 'size': return <td key={id} className={td}><input aria-label={`Size line ${i + 1}`} className="input" value={l.size || ''} onChange={e => setLine(i, { size:e.target.value })} placeholder="e.g. 6 × 4 ft" /></td>;
      case 'qty': return <td key={id} className={td}><input aria-label={`Quantity line ${i + 1}`} inputMode="numeric" className="input" value={l.qty} onChange={e => setLine(i, { qty:e.target.value })} /></td>;
      case 'area': return <td key={id} className={td}><input aria-label={`Sq.ft line ${i + 1}`} inputMode="decimal" className="input" value={l.area ?? ''} onChange={e => setLine(i, { area:e.target.value.replace(/[^\d.]/g, '') })} /></td>;
      case 'rate': return <td key={id} className={td}><input aria-label={`Rate line ${i + 1}`} inputMode="decimal" className="input" value={l.rate} onChange={e => setLine(i, { rate:e.target.value })} /></td>;
      default: return <td key={id} className={td + ' text-right font-bold tabular-nums text-navy'}>{inr2(l.amount)}</td>;
    }
  };
  const setExtra = (i, key, v) => setDraft(d => ({ ...d, lines:d.lines.map((l, idx) => idx === i ? { ...l, extra:{ ...(l.extra || {}), [key]:v } } : l) }));

  return (
    <div className="space-y-5">
      <section className="card">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <div><span className="label">Document</span><Seg label="Document type" value={draft.docType} onChange={v => setDraft(d => ({ ...d, docType:v }))} options={[{ v:'invoice', label:'Tax invoice' }, { v:'proforma', label:'Proforma invoice' }]} /></div>
          <div><span className="label">Billing</span><Seg label="Bill type" value={draft.billType} onChange={v => setDraft(d => ({ ...d, billType:v }))} options={[{ v:'gst', label:'GST bill' }, { v:'nongst', label:'Non-GST bill' }]} /></div>
          <div><span className="label">Job type</span><Seg label="Job type" value={draft.mode} onChange={setMode} options={[{ v:'factory', label:'Factory job work' }, { v:'interior', label:'Interior job work' }]} /></div>
        </div>
        <p className="mt-3 text-xs text-muted">
          {pro ? 'Proforma: a quotation-style bill. It is not counted as revenue until you convert it to a tax invoice. ' : ''}
          {nong ? 'Non-GST bill: simple bill with no GST added. ' : 'GST bill: tax invoice with GST added. '}
          {fac ? 'Sq.ft × rate for cutting work, rate from the price list.' : 'Height × width (ft) × qty × rate. Leave height and width empty for a fixed price.'}
        </p>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <Field label="Customer"><input className="input" value={draft.customer} onChange={e => setDraft(d => ({ ...d, customer:e.target.value }))} placeholder="Customer or firm name" /></Field>
          <Field label="Invoice date"><input type="date" className="input" value={draft.date} onChange={e => setDraft(d => ({ ...d, date:e.target.value }))} /></Field>
          <Field label={pro ? 'Proforma no.' : 'Invoice no.'}><input className="input !text-muted" value={no} readOnly /></Field>
          <Field label="Customer address (optional)"><input className="input" value={draft.address} onChange={e => setDraft(d => ({ ...d, address:e.target.value }))} /></Field>
          <Field label="Customer phone / WhatsApp (optional)"><input className="input" inputMode="tel" value={draft.phone} onChange={e => setDraft(d => ({ ...d, phone:e.target.value }))} placeholder="Used to send the invoice on WhatsApp" /></Field>
          <Field label="Customer GSTIN (optional)"><input className="input" value={draft.gstin} onChange={e => setDraft(d => ({ ...d, gstin:e.target.value.toUpperCase() }))} /></Field>
        </div>
      </section>

      <section className="card" aria-labelledby="lines-h">
        <div className="mb-4 flex items-center justify-between"><h2 id="lines-h" className="h-title">Lines</h2><button onClick={addLine} className="btn btn-soft"><Icon name="plus" size={15} />Add line</button></div>
        <datalist id="descList">{list.map(it => <option key={it.name} value={it.name} />)}</datalist>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" style={{ minWidth:90 + seq.reduce((a, id) => a + (id === 'hw' ? 192 : xmap[id] ? 130 : { desc:210, pdesc:190, size:144, qty:80, area:84, rate:112, amount:128 }[id]), 0) }}>
            <thead>
              <tr className="border-b border-line">
                <th className={sub + ' w-8'}>#</th>
                {seq.map(id => id === 'hw' ? [<th key="h" className={sub + ' w-24'}>Height (ft)</th>, <th key="w" className={sub + ' w-24'}>Width (ft)</th>]
                  : xmap[id] ? <th key={id} className={sub + ' min-w-[130px]' + (xmap[id].type === 'number' ? ' text-right' : '')}>{xmap[id].label}</th>
                  : <th key={id} className={sub + ' ' + heads[id][1]}>{heads[id][0]}</th>)}
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {c.lines.map((l, i) => (
                <tr key={i} className="border-b border-line/60 align-middle">
                  <td className="px-2 py-2.5 text-muted">{i + 1}</td>
                  {seq.map(id => cell(id, l, i))}
                  <td className="px-2 py-2.5 text-right"><button aria-label={`Remove line ${i + 1}`} onClick={() => removeLine(i)} disabled={draft.lines.length === 1} className="grid h-8 w-8 place-items-center rounded-full text-rose-500 hover:bg-rose-50 disabled:opacity-25"><Icon name="trash" size={15} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <section className="card">
          <h2 className="h-title mb-4">Charges &amp; advance</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="GST %" hint={nong ? 'Not applied to non-GST bills' : undefined}><input inputMode="decimal" className="input" disabled={nong} value={nong ? 0 : draft.gst} onChange={e => setDraft(d => ({ ...d, gst:e.target.value }))} /></Field>
            <Field label="Offer %"><input inputMode="decimal" className="input" value={draft.offer} onChange={e => setDraft(d => ({ ...d, offer:e.target.value }))} /></Field>
            <Field label="Advance received ₹"><input inputMode="decimal" className="input" value={draft.advance} onChange={e => setDraft(d => ({ ...d, advance:e.target.value }))} /></Field>
            <Field label="Payment mode" hint="For the advance"><select className="input" value={draft.advanceMode || ''} onChange={e => setDraft(d => ({ ...d, advanceMode:e.target.value }))}><option value="">Not stated</option>{(db.settings.paymentModes || []).map(m => <option key={m}>{m}</option>)}</select></Field>
          </div>
          <p className="mt-4 text-xs text-muted">After you save, you can send the invoice to the client on WhatsApp straight away.</p>
        </section>
        <section className="card bg-gradient-to-br from-navy to-[#26385F] !text-white">
          <h2 className="mb-4 text-lg font-bold">Summary</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-white/65">Subtotal</dt><dd>{inr2(c.subtotal)}</dd></div>
            {draft.mode !== 'interior' && <div className="flex justify-between"><dt className="text-white/65">Total sq.ft</dt><dd>{c.sqft.toFixed(2)}</dd></div>}
            <div className="flex justify-between"><dt className="text-white/65">Offer ({c.offer}%)</dt><dd>− {inr2(c.discount)}</dd></div>
            {!nong && <><div className="flex justify-between"><dt className="text-white/65">Taxable value</dt><dd>{inr2(c.taxable)}</dd></div>
            <div className="flex justify-between"><dt className="text-white/65">GST @ {c.rate}%</dt><dd>{inr2(c.gst)}</dd></div></>}
            <div className="flex justify-between border-t border-white/15 pt-3 text-lg font-extrabold"><dt>Total</dt><dd className="gold-text">{inr2(c.total)}</dd></div>
            <div className="flex justify-between"><dt className="text-white/65">Balance after advance</dt><dd className="font-bold">{inr2(c.balance)}</dd></div>
          </dl>
          <button onClick={onSave} disabled={!ready} className="btn btn-gold mt-5 w-full !py-3.5 disabled:cursor-not-allowed disabled:opacity-40">{pro ? 'Save proforma' : 'Save invoice'}</button>
          {!ready && <p className="mt-2 text-center text-xs text-white/60">{problem}</p>}
        </section>
      </div>
    </div>
  );
}

/* ---------- collections / reminders ---------- */
function PhoneCell({ inv, onPatch }) {
  const [v, setV] = useState(inv.phone || '');
  useEffect(() => setV(inv.phone || ''), [inv.phone, inv.no]);
  return <input aria-label={`WhatsApp number for ${inv.customer}`} className={`input !py-1.5 !text-sm ${v && !validPhone(v) ? '!border-rose-400' : ''}`} inputMode="tel" value={v} placeholder="Add number" onChange={e => setV(e.target.value)} onBlur={() => v.trim() !== (inv.phone || '') && onPatch(inv.no, { phone:v.trim() })} />;
}
function CollectionsPage({ db, onRemind, onPatch, openInv }) {
  const [bucket, setBucket] = useState('all'), [q, setQ] = useState('');
  const all = useMemo(() => pendingList(db), [db]);
  const t = today();
  const rows = all.filter(x => (bucket === 'all' || (bucket === 'new' ? x.age <= 15 : bucket === 'mid' ? x.age > 15 && x.age <= 30 : x.age > 30)) && x.inv.customer.toLowerCase().includes(q.toLowerCase()));
  const old = all.filter(x => x.age > 30);
  const sentToday = sum(db.invoices, i => (i.reminders || []).filter(r => r.date === t).length);
  const ageTag = a => <Tag tone={a > 30 ? 'rose' : a > 15 ? 'amber' : 'slate'}>{a} day{a === 1 ? '' : 's'}</Tag>;
  return (
    <div className="space-y-6">
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatChip icon="wallet" tone="coral" label="Pending amount" value={inr(sum(all, x => x.c.balance))} sub={`Across ${all.length} invoice${all.length === 1 ? '' : 's'}`} />
        <StatChip icon="users" tone="navy" label="Customers owing" value={new Set(all.map(x => x.inv.customer)).size} sub="Unique customers" />
        <StatChip icon="bell" tone="gold" label="Over 30 days" value={old.length} sub={inr(sum(old, x => x.c.balance)) + ' overdue'} />
        <StatChip icon="chat" tone="teal" label="Reminders today" value={sentToday} sub="Sent via WhatsApp" />
      </div>
      <section className="card">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h2 className="h-title mr-2">Pending bills</h2>
          {[['all', 'All'], ['new', '0–15 days'], ['mid', '16–30 days'], ['old', '30+ days']].map(([v, l]) => <button key={v} aria-pressed={bucket === v} onClick={() => setBucket(v)} className={`chip ${bucket === v ? 'chip-on' : ''}`}>{l}</button>)}
          <label className="relative ml-auto min-w-[200px]"><span className="sr-only">Search customer</span><Icon name="search" size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search customer" className="input !pl-10" /></label>
        </div>
        {rows.length === 0 ? <EmptyState icon="check" title={all.length ? 'Nothing in this filter' : 'All paid up'} text={all.length ? 'Try another age filter.' : 'There are no pending bills. Nice work.'} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead><tr className="border-b border-line"><th className="th">Customer</th><th className="th">Invoice</th><th className="th">Age</th><th className="th text-right">Balance</th><th className="th">WhatsApp number</th><th className="th">Last reminder</th><th className="th"><span className="sr-only">Action</span></th></tr></thead>
              <tbody>
                {rows.map(({ inv, c, age }) => { const last = (inv.reminders || []).slice(-1)[0]; return (
                  <tr key={inv.no} className="border-b border-line/60 hover:bg-sand/50">
                    <td className="td font-semibold text-navy">{inv.customer}</td>
                    <td className="td"><button onClick={() => openInv(inv.no)} className="font-semibold text-gold-dark hover:underline">{inv.no}</button><div className="text-xs text-muted">{fmtDate(inv.date)}</div></td>
                    <td className="td">{ageTag(age)}</td>
                    <td className="td text-right font-bold text-rose-600">{inr(c.balance)}</td>
                    <td className="td min-w-[170px]"><PhoneCell inv={inv} onPatch={onPatch} /></td>
                    <td className="td text-muted">{last ? fmtShort(last.date) + (inv.reminders.length > 1 ? ` (${inv.reminders.length}×)` : '') : '—'}</td>
                    <td className="td text-right"><button onClick={() => onRemind(inv)} className="btn btn-wa !px-4 !py-2"><Icon name="chat" size={15} />Remind</button></td>
                  </tr>); })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
