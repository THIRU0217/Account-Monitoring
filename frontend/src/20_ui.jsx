/* =====================================================================
   UI primitives
   ===================================================================== */
const ICONS = {
  dashboard:<><rect x="3" y="3" width="7" height="9" rx="1.8"/><rect x="14" y="3" width="7" height="5" rx="1.8"/><rect x="14" y="12" width="7" height="9" rx="1.8"/><rect x="3" y="16" width="7" height="5" rx="1.8"/></>,
  target:<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.3"/></>,
  file:<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h6"/></>,
  plus:<path d="M12 5v14M5 12h14"/>,
  bell:<><path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7"/><path d="M10 20a2 2 0 0 0 4 0"/></>,
  trend:<><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></>,
  wallet:<><path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v11a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H5a2 2 0 0 1-2-1z"/><circle cx="16.5" cy="14" r="1"/></>,
  tag:<><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/></>,
  sliders:<><path d="M4 6h8M18 6h2M4 12h2M12 12h8M4 18h10M20 18h0"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></>,
  chat:<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>,
  lock:<><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></>,
  unlock:<><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/></>,
  download:<><path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/></>,
  search:<><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></>,
  x:<path d="M6 6l12 12M18 6L6 18"/>,
  menu:<path d="M4 7h16M4 12h16M4 17h16"/>,
  check:<path d="M5 12.5l4.5 4.5L19 7"/>,
  chevL:<path d="M15 6l-6 6 6 6"/>,
  chevR:<path d="M9 6l6 6-6 6"/>,
  calendar:<><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></>,
  users:<><circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M18.5 14.5A6 6 0 0 1 21 20"/></>,
  trash:<><path d="M4 7h16M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/></>,
  eye:<><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></>,
  refresh:<><path d="M20 11a8 8 0 0 0-14-4L4 9"/><path d="M4 4v5h5"/><path d="M4 13a8 8 0 0 0 14 4l2-2"/><path d="M20 20v-5h-5"/></>,
  spark:<><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 17l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/></>,
  receipt:<><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></>,
};
function Icon({ name, size = 18, className = '' }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{ICONS[name]}</svg>;
}

function Logo({ settings, size = 96 }) {
  const src = settings?.logo || DEFAULT_LOGO;
  return <img src={src} alt={`${settings?.company || 'MAS'} logo`} width={size} height={size} style={{ width:size, height:size }} className="rounded-full object-cover shadow-glow" />;
}

const Pill = ({ status }) => {
  const cls = { paid:'bg-emerald-50 text-emerald-700 ring-emerald-200', partial:'bg-amber-50 text-amber-700 ring-amber-200', unpaid:'bg-rose-50 text-rose-700 ring-rose-200' }[status];
  const dot = { paid:'bg-emerald-500', partial:'bg-amber-500', unpaid:'bg-rose-500' }[status];
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${cls}`}><i className={`h-1.5 w-1.5 rounded-full ${dot}`} />{STATUS_TEXT[status]}</span>;
};
const Tag = ({ tone = 'navy', children }) => {
  const cls = {
    navy:'bg-navy/[.07] text-navy ring-navy/10', amber:'bg-amber-50 text-amber-800 ring-amber-200',
    teal:'bg-teal-50 text-teal-800 ring-teal-200', violet:'bg-violet-50 text-violet-800 ring-violet-200',
    rose:'bg-rose-50 text-rose-700 ring-rose-200', gold:'bg-gold/15 text-gold-dark ring-gold/30', slate:'bg-slate-100 text-slate-600 ring-slate-200',
  }[tone];
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${cls}`}>{children}</span>;
};

function Seg({ value, onChange, options, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex gap-1 rounded-full bg-mist p-1">
      {options.map(o => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}
          className={`rounded-full px-4 py-2 text-sm font-semibold transition ${value === o.v ? 'bg-navy text-white shadow-sm' : 'text-muted hover:text-ink'}`}>{o.label}</button>
      ))}
    </div>
  );
}
const Field = ({ label, hint, children }) => (
  <label className="block"><span className="label">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}</label>
);

function ConfirmButton({ onConfirm, label = 'Delete', className = '', icon }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  return (
    <button type="button" onClick={() => armed ? onConfirm() : setArmed(true)} className={className + (armed ? ' !bg-rose-600 !text-white' : '')}>
      {icon && !armed && <Icon name={icon} size={15} />}{armed ? 'Click again to confirm' : label}
    </button>
  );
}

function Modal({ open, onClose, title, children, wide = false }) {
  useEffect(() => {
    if (!open) return;
    const h = e => { if (e.key === 'Escape') onClose && onClose(); };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return ReactDOM.createPortal(
    <div className="fixed inset-0 z-[70] grid place-items-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-navy/50" onClick={onClose} />
      <div className={`anim-pop relative max-h-[92vh] w-full overflow-auto rounded-2xl bg-white p-6 shadow-pop ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        {onClose && <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full bg-sand text-muted hover:text-ink"><Icon name="x" size={16} /></button>}
        {children}
      </div>
    </div>, document.body
  );
}
function Drawer({ open, onClose, children, label }) {
  useEffect(() => {
    if (!open) return;
    const h = e => { if (e.key === 'Escape') onClose && onClose(); };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return ReactDOM.createPortal(
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={label}>
      <div className="absolute inset-0 bg-navy/40" onClick={onClose} />
      <aside className="anim-slide absolute inset-y-0 right-0 flex w-full max-w-[480px] flex-col overflow-y-auto bg-white shadow-pop">{children}</aside>
    </div>, document.body
  );
}

/* ---------- charts ---------- */
let chartReady = false;
function setupChart() {
  if (chartReady || !window.Chart) return;
  chartReady = true;
  Chart.defaults.font.family = "'Plus Jakarta Sans', system-ui, sans-serif";
  Chart.defaults.font.size = 12;
  Chart.defaults.color = '#5A6070';
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.boxWidth = 8;
  Chart.defaults.plugins.legend.labels.boxHeight = 8;
  Chart.defaults.plugins.legend.labels.padding = 18;
  Chart.defaults.plugins.tooltip.backgroundColor = '#111B2E';
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 10;
  Chart.defaults.plugins.tooltip.titleFont = { weight:'700' };
}
function ChartCanvas({ config, height = 260, label }) {
  const ref = useRef(null), chart = useRef(null);
  const sig = JSON.stringify(config);
  useEffect(() => {
    if (!window.Chart || !ref.current) return;
    setupChart();
    if (chart.current) chart.current.destroy();
    chart.current = new window.Chart(ref.current, config);
    return () => { if (chart.current) { chart.current.destroy(); chart.current = null; } };
  }, [sig]);
  if (!window.Chart) return <p className="text-sm text-muted">Chart library not available.</p>;
  return <div style={{ height }} role="img" aria-label={label}><canvas ref={ref} /></div>;
}
const COLORS = { navy:'#1B2B4B', gold:'#C9A96E', goldDark:'#9A7432', teal:'#0F9C8E', coral:'#E8604C', violet:'#6D5BD0', emerald:'#12A36A', amber:'#E8A33D', sky:'#3B9BD6' };
const moneyTick = v => inrShort(v);
const moneyTip = ctx => ` ${ctx.dataset.label}: ${inr(ctx.parsed.y ?? ctx.parsed)}`;

/* ---------- progress ---------- */
function Ring({ pct, size = 132, stroke = 13, color = '#C9A96E', track = 'rgba(17,27,46,.08)', children }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct || 0));
  return (
    <div className="relative grid place-items-center" style={{ width:size, height:size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p / 100)} style={{ transition:'stroke-dashoffset .8s ease' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
function Bar({ pct, color = 'bg-navy', className = '' }) {
  return <div className={`h-2.5 overflow-hidden rounded-full bg-navy/[.07] ${className}`}><div className={`h-full rounded-full ${color}`} style={{ width:`${Math.max(0, Math.min(100, pct || 0))}%`, transition:'width .6s ease' }} /></div>;
}

/* ---------- date range picker (week / month / quarter / year / custom) ---------- */
function RangePicker({ range, setRange, fyStart }) {
  const types = [['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year'], ['custom', 'Custom']];
  const t = today();
  const setType = ty => {
    if (ty === 'custom') return setRange({ type:'custom', start:range.start, end:range.end });
    const anchor = range.start <= t && range.end >= t ? t : range.start;
    setRange(rangeFor(ty, anchor, fyStart));
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div role="radiogroup" aria-label="Duration" className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-full border border-line bg-white p-1 shadow-card sm:gap-1">
        {types.map(([v, l]) => (
          <button key={v} role="radio" aria-checked={range.type === v} onClick={() => setType(v)}
            className={`rounded-full px-2.5 py-1.5 text-sm font-semibold transition sm:px-3.5 ${range.type === v ? 'bg-navy text-white shadow-sm' : 'text-muted hover:text-ink'}`}>{l}</button>
        ))}
      </div>
      {range.type !== 'custom' ? (
        <>
          <div className="inline-flex items-center gap-1 rounded-full border border-line bg-white p-1 shadow-card">
            <button aria-label="Previous period" onClick={() => setRange(shiftRange(range, -1, fyStart))} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-sand hover:text-ink"><Icon name="chevL" size={16} /></button>
            <span className="min-w-[150px] px-1 text-center text-sm font-bold text-navy">{rangeLabel(range, fyStart)}</span>
            <button aria-label="Next period" onClick={() => setRange(shiftRange(range, 1, fyStart))} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-sand hover:text-ink"><Icon name="chevR" size={16} /></button>
          </div>
          <label className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-sm text-muted shadow-card">
            <Icon name="calendar" size={15} /><span className="sr-only">Jump to date</span>
            <input type="date" value={range.start} onChange={e => e.target.value && setRange(rangeFor(range.type, e.target.value, fyStart))} className="bg-transparent text-sm font-medium text-ink outline-none" />
          </label>
        </>
      ) : (
        <div className="inline-flex max-w-full flex-wrap items-center gap-2 rounded-2xl border border-line bg-white px-4 py-1.5 shadow-card sm:rounded-full">
          <Icon name="calendar" size={15} className="text-muted" />
          <label className="flex items-center gap-2 text-xs font-semibold text-muted">From
            <input type="date" value={range.start} onChange={e => { const v = e.target.value; if (v) setRange({ type:'custom', start:v, end:range.end < v ? v : range.end }); }} className="rounded-lg bg-sand px-2 py-1 text-sm font-medium text-ink outline-none focus:ring-2 focus:ring-gold/40" />
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold text-muted">To
            <input type="date" value={range.end} min={range.start} onChange={e => { const v = e.target.value; if (v) setRange({ type:'custom', start:range.start, end:v < range.start ? range.start : v }); }} className="rounded-lg bg-sand px-2 py-1 text-sm font-medium text-ink outline-none focus:ring-2 focus:ring-gold/40" />
          </label>
          <span className="text-xs text-muted">{rangeDays(range)} days</span>
        </div>
      )}
    </div>
  );
}

function StatChip({ icon, tone, label, value, sub }) {
  const bg = { navy:'from-navy to-[#2A3F6E] text-gold-light', teal:'from-teal-600 to-teal-400 text-white', coral:'from-rose-500 to-orange-400 text-white', gold:'from-gold-dark to-gold text-white', violet:'from-violet-600 to-indigo-400 text-white', sky:'from-sky-600 to-sky-400 text-white' }[tone];
  return (
    <div className="card relative overflow-hidden !p-4 sm:!p-6">
      <div className={`mb-3 grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br sm:mb-4 sm:h-11 sm:w-11 sm:rounded-2xl ${bg}`}><Icon name={icon} size={20} /></div>
      <p className="text-[11px] font-bold uppercase tracking-[.14em] text-muted">{label}</p>
      <div className="mt-1.5 text-[22px] font-extrabold leading-tight tracking-tight text-navy sm:text-[28px]">{value}</div>
      {sub && <div className="mt-1.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}
const EmptyState = ({ icon = 'file', title, text, children }) => (
  <div className="grid place-items-center px-6 py-12 text-center">
    <div className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-gold/15 text-gold-dark"><Icon name={icon} size={24} /></div>
    <p className="font-bold text-navy">{title}</p>
    {text && <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>}
    {children && <div className="mt-4">{children}</div>}
  </div>
);
