import { useCallback, useEffect, useMemo, useState } from 'react';

// Netlify'da API shu domenning o'zida (/api/*), lokalda esa Python serverida.
const API = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '');
const SERVICES = [
  { id: 'bank', name: 'Bank xizmatlari', desc: 'To‘lovlar, karta va hisoblar', icon: '▤', wait: 8 },
  { id: 'clinic', name: 'Klinika qabuli', desc: 'Shifokor qabuli va tahlillar', icon: '✚', wait: 12 },
  { id: 'public', name: 'Davlat xizmatlari', desc: 'Hujjatlar va ma’lumotnomalar', icon: '▣', wait: 10 },
];

async function request(path, options = {}, token = '') {
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.detail || 'Server bilan bog‘lanib bo‘lmadi');
    error.status = response.status;
    throw error;
  }
  return data;
}

function serviceOf(id) { return SERVICES.find((service) => service.id === id) || SERVICES[0]; }
function timeOf(value) {
  return value ? new Date(value).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }) : '';
}

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('navbat-auth-token') || '');
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [tickets, setTickets] = useState([]);
  const [myTickets, setMyTickets] = useState([]);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);

  const clearAuth = useCallback(() => {
    localStorage.removeItem('navbat-auth-token');
    setToken('');
    setUser(null);
    setTickets([]);
    setMyTickets([]);
  }, []);

  useEffect(() => {
    if (!token) {
      setAuthChecking(false);
      return;
    }
    request('/api/auth/me', {}, token)
      .then(setUser)
      .catch(() => clearAuth())
      .finally(() => setAuthChecking(false));
  }, []);

  const refresh = useCallback(async () => {
    if (!token || !user) return;
    try {
      const data = await request('/api/state', {}, token);
      setTickets(data.tickets);
      setMyTickets(data.myTickets || []);
      setError('');
    } catch (exception) {
      if (exception.status === 401) clearAuth();
      setError(exception.status ? exception.message : 'Serverga ulanib bo‘lmadi.');
    }
  }, [token, user, clearAuth]);

  useEffect(() => {
    if (!user) return undefined;
    refresh();
    const timer = window.setInterval(refresh, 4000);
    return () => window.clearInterval(timer);
  }, [refresh, user]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const waiting = useMemo(() => tickets.filter((ticket) => ticket.status === 'waiting'), [tickets]);
  const active = useMemo(() => tickets.filter((ticket) => ticket.status === 'called'), [tickets]);
  const doneCount = tickets.filter((ticket) => ticket.status === 'done').length;
  const ownTicket = [...myTickets].reverse().find((ticket) => ['waiting', 'called'].includes(ticket.status));
  const aheadCount = ownTicket ? waiting.filter((ticket) => ticket.id < ownTicket.id).length : 0;
  const isAdmin = user?.role === 'admin';

  function acceptAuth(data) {
    localStorage.setItem('navbat-auth-token', data.token);
    setToken(data.token);
    setUser(data.user);
    setError('');
  }

  async function logout() {
    try { await request('/api/auth/logout', { method: 'POST' }, token); } catch { /* local logout still works */ }
    clearAuth();
  }

  async function perform(action, successMessage) {
    setBusy(true);
    try {
      await action();
      await refresh();
      setToast(successMessage);
    } catch (exception) {
      if (exception.status === 401) clearAuth();
      setToast(exception.message);
    } finally {
      setBusy(false);
    }
  }

  function takeTicket() {
    if (!selected) return;
    perform(() => request('/api/tickets', {
      method: 'POST', body: JSON.stringify({ service: selected }),
    }, token), 'Elektron navbat olindi');
  }

  function callNext() {
    perform(() => request('/api/tickets/call-next', { method: 'POST' }, token), 'Keyingi mijoz chaqirildi');
  }

  function finish(status) {
    const current = active[0];
    if (!current) return;
    perform(() => request(`/api/tickets/${current.id}`, {
      method: 'PATCH', body: JSON.stringify({ status }),
    }, token), status === 'done' ? 'Xizmat yakunlandi' : 'Navbat o‘tkazib yuborildi');
  }

  if (authChecking) return <div className="auth-loading">Navbat tizimi yuklanmoqda…</div>;
  if (!user) return <AuthScreen onAuthenticated={acceptAuth} />;

  const pageTitle = isAdmin ? 'Boshqaruv paneli' : 'Mijozlar uchun';
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="Navbat bosh sahifa"><span className="brand-mark">n</span><span>navbat<span className="brand-dot">.</span></span></a>
        <div className="branch-label">FILIAL</div>
        <div className="branch"><span className="branch-icon">⌖</span><span><b>Markaziy filial</b><small>Toshkent shahri</small></span><span className="chevron">⌄</span></div>
        <div className="side-label">SHAXSIY KABINET</div>
        <nav className="nav-list" aria-label="Asosiy navigatsiya">
          <div className="nav-item active"><span className="nav-icon">{isAdmin ? '▤' : '▦'}</span>{pageTitle}<span className="nav-count">{isAdmin ? waiting.length : '•'}</span></div>
        </nav>
        <div className="sidebar-bottom"><div className="online"><span /> {error ? 'Serverda xatolik' : 'Tizim faol'}</div><div className="help-card"><div className="help-icon">✳</div><b>Yordam kerakmi?</b><p>Navbat tizimi haqida savollaringiz bormi?</p><a href="mailto:yordam@navbat.uz">Biz bilan bog‘laning <span>↗</span></a></div><div className="user-row"><div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div><span><b>{user.name}</b><small>{isAdmin ? 'Boshqaruvchi' : 'Foydalanuvchi'}</small></span><button onClick={logout} aria-label="Tizimdan chiqish" title="Tizimdan chiqish">↪</button></div></div>
      </aside>

      <main className="main-content">
        <header className="topbar"><div className="breadcrumb">Bosh sahifa <span>/</span> <b>{pageTitle}</b></div><div className="top-actions"><span className="today">{new Date().toLocaleDateString('uz-UZ', { weekday: 'short', day: 'numeric', month: 'short' })}</span><span className={`role-pill ${isAdmin ? 'admin' : ''}`}>{isAdmin ? 'BOSHQARUVCHI' : 'FOYDALANUVCHI'}</span><button className="logout-button" onClick={logout}>Chiqish</button></div></header>
        <section className="page-heading"><div><div className="eyebrow"><span className="pulse" /> NAVBAT BOSHQARUVI</div><h1>{isAdmin ? `Xush kelibsiz, ${user.name}` : <>Xush kelibsiz <span className="wave">✦</span></>}</h1><p>{isAdmin ? 'Navbatlarni boshqaring va xizmat jarayonini kuzating.' : 'Xizmat turini tanlang va elektron navbat oling.'}</p></div><div className="heading-meta"><span className="meta-dot" /> Bugun ochiq <span className="meta-divider" /><b>09:00 — 18:00</b></div></section>
        {error && <div className="api-error" role="alert">{error} <button onClick={refresh}>Qayta urinish</button></div>}

        <section className={`stats-grid ${isAdmin ? '' : 'user-stats-grid'}`} aria-label="Navbat statistikasi">
          <article className="stat-card"><div className="stat-top"><span>Hozir xizmatda</span><span className="stat-icon green">↗</span></div><div className="stat-value">{active.length}</div><div className="stat-foot"><span className="live-dot" /> Operatorlar faol</div></article>
          <article className="stat-card"><div className="stat-top"><span>Kutayotganlar</span><span className="stat-icon yellow">◷</span></div><div className="stat-value">{waiting.length}</div><div className="stat-foot"><span className="foot-muted">Barcha xizmatlar bo‘yicha</span></div></article>
          <article className="stat-card"><div className="stat-top"><span>O‘rtacha kutish</span><span className="stat-icon blue">◴</span></div><div className="stat-value">{waiting.length ? Math.max(5, waiting.length * 7) : 0}<small> daq</small></div><div className="stat-foot"><span className="trend">↘</span> Xizmat tezligi yaxshi</div></article>
          {isAdmin && <article className="stat-card"><div className="stat-top"><span>Xizmat yakunlangan</span><span className="stat-icon violet">✓</span></div><div className="stat-value">{doneCount}</div><div className="stat-foot"><span className="foot-muted">Yakunlangan navbatlar</span></div></article>}
        </section>

        {!isAdmin ? <section className="content-grid">
          <article className="panel service-panel"><div className="panel-heading"><div><div className="section-kicker">BOSHLASH</div><h2>Xizmat turini tanlang</h2><p>Sizga kerakli xizmatni tanlab, navbat oling.</p></div><span className="step-tag">1 / 2</span></div>
            <div className="service-list">{SERVICES.map((service) => { const count = waiting.filter((ticket) => ticket.service === service.id).length; return <button type="button" key={service.id} className={`service-option ${selected === service.id ? 'selected' : ''}`} onClick={() => setSelected(service.id)} aria-pressed={selected === service.id}><span className="service-icon">{service.icon}</span><span className="service-info"><b>{service.name}</b><small>{service.desc}</small></span><span className="service-wait"><b>{count ? count * 7 : service.wait} daq</b>kutish vaqti</span><span className="radio" /></button>; })}</div>
            <div className="service-bottom"><div className="secure-note"><span>♧</span> {selected ? `Tanlangan xizmat: ${serviceOf(selected).name}` : 'Avval xizmat turini tanlang'}</div><button className="primary-button" onClick={takeTicket} disabled={!selected || busy || Boolean(error)}>Navbat olish <span>→</span></button></div>
          </article>
          <div className="right-column"><TicketPanel ticket={ownTicket} ahead={aheadCount} /><ServingPanel active={active} /></div>
        </section> : <section className="panel operator-panel"><div className="panel-heading"><div><div className="section-kicker">BOSHQARUVCHI ISH JOYI</div><h2>Navbatlarni boshqarish</h2><p>Keyingi mijozni chaqiring yoki joriy xizmatni yakunlang.</p></div><span className="operator-status"><span /> Boshqarish huquqi faol</span></div><div className="operator-layout">
          <div className="operator-current"><div className="operator-card-label">JORIY MIJOZ</div><div className="current-number">{active[0]?.number || '—'}</div><div className="current-service">{active[0] ? serviceOf(active[0].service).name : 'Hozir mijoz chaqirilmagan'}</div><div className="current-actions"><button className="secondary-button" disabled={!active.length || busy} onClick={() => finish('skipped')}>O‘tkazib yuborish</button><button className="primary-button" disabled={!active.length || busy} onClick={() => finish('done')}>Yakunlash <span>✓</span></button></div></div>
          <div className="operator-queue"><div className="queue-header"><div><b>Kutish ro‘yxati</b><small>Navbatda {waiting.length} kishi</small></div><button className="primary-button call-button" disabled={!waiting.length || busy || Boolean(error)} onClick={callNext}>Keyingisini chaqirish <span>→</span></button></div><div className="queue-list">{waiting.length ? waiting.map((ticket, index) => <div className="queue-row" key={ticket.id}><span className="queue-badge">{ticket.number}</span><span className="queue-details"><b>{serviceOf(ticket.service).name}</b><small>{index === 0 ? 'Keyingi mijoz' : `${index * 7} daqiqa kutmoqda`}</small></span><span className="queue-time">{timeOf(ticket.createdAt)}</span></div>) : <div className="queue-empty">Kutish ro‘yxati bo‘sh. Yangi navbatlar shu yerda ko‘rinadi.</div>}</div></div>
        </div></section>}
        <footer className="page-footer"><span>© 2026 Navbat platformasi</span><span>Oddiy navbat. Yaxshi xizmat. <b>♥</b></span></footer>
      </main>
      {toast && <div className="toast show" role="status">{toast}</div>}
    </div>
  );
}

function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const path = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body = mode === 'register' ? { name, email, password } : { email, password };
      onAuthenticated(await request(path, { method: 'POST', body: JSON.stringify(body) }));
    } catch (exception) {
      setError(exception.message);
    } finally {
      setBusy(false);
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
  }

  return <main className="auth-page"><div className="auth-brand"><span className="brand-mark">n</span><span>navbat<span className="brand-dot">.</span></span></div><div className="auth-layout"><section className="auth-intro"><div className="eyebrow"><span className="pulse" /> ELEKTRON NAVBAT TIZIMI</div><h1>Navbat kutish<br />endi osonroq.</h1><p>Hisobingizga kiring, xizmatni tanlang va navbatingizni kuzatib boring.</p><div className="auth-points"><div><span>✓</span> Elektron navbat olish</div><div><span>✓</span> Navbat holatini kuzatish</div><div><span>✓</span> Xavfsiz shaxsiy kabinet</div></div></section><section className="auth-card"><div className="auth-tabs"><button className={mode === 'login' ? 'active' : ''} onClick={() => switchMode('login')}>Kirish</button><button className={mode === 'register' ? 'active' : ''} onClick={() => switchMode('register')}>Ro‘yxatdan o‘tish</button></div><div className="auth-card-heading"><h2>{mode === 'login' ? 'Xush kelibsiz' : 'Hisob yarating'}</h2><p>{mode === 'login' ? 'Davom etish uchun hisobingizga kiring.' : 'Yangi foydalanuvchi hisobini oching.'}</p></div><form onSubmit={submit} className="auth-form">{mode === 'register' && <label>Ism familiya<input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={80} required placeholder="Masalan, Ali Valiyev" /></label>}<label>Elektron pochta<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="name@example.com" /></label><label>Parol<input type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} minLength={mode === 'register' ? 8 : 1} maxLength={128} required placeholder={mode === 'register' ? 'Kamida 8 ta belgi' : 'Parolingiz'} /></label>{error && <div className="auth-error" role="alert">{error}</div>}<button className="primary-button auth-submit" disabled={busy}>{busy ? 'Kutilmoqda…' : mode === 'login' ? 'Hisobga kirish' : 'Hisob yaratish'}<span>→</span></button></form><p className="auth-footnote">Boshqaruvchi hisobi tizim egasi tomonidan yaratiladi.</p></section></div><div className="auth-copyright">© 2026 Navbat platformasi</div></main>;
}

function TicketPanel({ ticket, ahead }) {
  return <article className="panel ticket-panel"><div className="panel-heading compact"><div><div className="section-kicker">SIZNING NAVBATINGIZ</div><h2>{ticket ? (ticket.status === 'called' ? 'Navbatingiz chaqirildi' : 'Navbat raqamingiz') : 'Hali navbat olmadingiz'}</h2></div><span className="ticket-symbol">▧</span></div>{ticket ? <div className="ticket-result"><div className="ticket-number">{ticket.number}</div><div className="ticket-service">{serviceOf(ticket.service).name}</div><div className="ticket-progress"><div><span>Oldingizda</span><b>{ticket.status === 'called' ? 0 : ahead} kishi</b></div><div><span>Taxminiy kutish</span><b>{ticket.status === 'called' ? 'Hozir' : `${ahead * 7} daqiqa`}</b></div></div><div className="ticket-callout"><span className="callout-dot" />{ticket.status === 'called' ? 'Sizni operator kutmoqda' : 'Navbatda turibsiz'}</div></div> : <div className="ticket-empty"><div className="empty-illustration"><span>⌁</span><i>•</i></div><b>Navbat raqamingiz shu yerda</b><p>Xizmat turini tanlab navbat oling.</p></div>}</article>;
}

function ServingPanel({ active }) {
  return <article className="panel now-serving"><div className="now-head"><div><div className="section-kicker">HOZIR CHAQIRILMOQDA</div><h2>Navbat monitori</h2></div><span className="live-label"><span /> LIVE</span></div><div className="serving-list">{active.length ? active.map((ticket, index) => <div className={`serving-row ${index === 0 ? 'current' : ''}`} key={ticket.id}><span className="serving-number">{ticket.number}</span><span className="serving-service">{serviceOf(ticket.service).name}</span><span className="serving-desk">Oyna {index + 1}</span><span className="serving-state">Chaqirildi</span></div>) : <div className="serving-empty">Hozircha chaqirilgan mijoz yo‘q</div>}</div><div className="monitor-footer"><span className="monitor-waves">▥</span> Ma’lumotlar avtomatik yangilanadi <span className="refresh-icon">↻</span></div></article>;
}
