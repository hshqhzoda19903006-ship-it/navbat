// backend/main.py ning Netlify Functions uchun nusxasi.
// Ma'lumotlar Netlify Blobs'da bitta JSON hujjat sifatida saqlanadi.
import { getStore } from '@netlify/blobs';
import { createHash, pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const pbkdf2Async = promisify(pbkdf2);
const SESSION_DAYS = 7;
const PASSWORD_ITERATIONS = 310_000;
const KEY = 'db';
const SERVICES = {
  bank: { name: 'Bank xizmatlari', prefix: 'B', wait: 8 },
  clinic: { name: 'Klinika qabuli', prefix: 'K', wait: 12 },
  public: { name: 'Davlat xizmatlari', prefix: 'D', wait: 10 },
};

class ApiError extends Error {
  constructor(status, detail) { super(detail); this.status = status; }
}

const emptyDb = () => ({ users: [], sessions: [], tickets: [], nextUserId: 1, nextTicketId: 1 });
const nowIso = () => new Date().toISOString();
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const publicUser = ({ id, name, email, role }) => ({ id, name, email, role });
const publicTicket = ({ userId, ...ticket }) => ticket;
const same = (a, b) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));

async function hashPassword(password, salt = randomBytes(16).toString('hex'), iterations = PASSWORD_ITERATIONS) {
  const digest = (await pbkdf2Async(password, salt, iterations, 32, 'sha256')).toString('hex');
  return `pbkdf2_sha256$${iterations}$${salt}$${digest}`;
}

async function verifyPassword(password, stored) {
  const [, iterations, salt] = stored.split('$');
  return same(await hashPassword(password, salt, Number(iterations)), stored);
}

async function load(store) {
  const entry = await store.getWithMetadata(KEY, { type: 'json' });
  return entry ? { db: entry.data, etag: entry.etag } : { db: emptyDb(), etag: null };
}

// Bir vaqtda kelgan so'rovlar bir-birining yozuvini o'chirmasligi uchun:
// hujjat o'zgarib qolgan bo'lsa, qaytadan o'qib, amalni takrorlaymiz.
async function mutate(store, change) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const { db, etag } = await load(store);
    const result = change(db);
    const { modified } = await store.setJSON(KEY, db, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (modified) return result;
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 100 * (attempt + 1)));
  }
  throw new ApiError(503, 'Server band. Qayta urinib ko‘ring');
}

function createSession(db, userId) {
  const token = randomBytes(32).toString('base64url');
  db.sessions = db.sessions.filter((session) => session.expiresAt > nowIso());
  db.sessions.push({
    userId,
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString(),
  });
  return token;
}

function addUser(db, name, email, passwordHash, role) {
  const user = { id: db.nextUserId++, name, email, passwordHash, role, createdAt: nowIso() };
  db.users.push(user);
  return user;
}

function text(value, min, max, label) {
  if (typeof value !== 'string' || value.length < min || value.length > max) {
    throw new ApiError(422, `${label}: ${min} tadan ${max} tagacha belgi bo‘lsin`);
  }
  return value;
}

function emailOf(value) {
  const email = text(value, 5, 254, 'Elektron pochta').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new ApiError(422, 'Elektron pochta manzili formati noto‘g‘ri');
  }
  return email;
}

// Boshqaruvchi Netlify muhit o'zgaruvchilari orqali beriladi.
function adminConfig(env) {
  const email = (env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = env.ADMIN_PASSWORD || '';
  return { email, password: password.length >= 8 ? password : '' };
}

function authenticate(db, request) {
  const header = request.headers.get('authorization') || '';
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new ApiError(401, 'Avval tizimga kiring');
  const tokenHash = sha256(token);
  const session = db.sessions.find((item) => item.tokenHash === tokenHash && item.expiresAt > nowIso());
  const user = session && db.users.find((item) => item.id === session.userId);
  if (!user) throw new ApiError(401, 'Sessiya tugagan. Qayta kiring');
  return { user, tokenHash };
}

function requireAdmin(db, request) {
  if (authenticate(db, request).user.role !== 'admin') {
    throw new ApiError(403, 'Bu amalni faqat boshqaruvchi bajarishi mumkin');
  }
}

export function createHandler(store, env = process.env) {
  async function route(request) {
    const path = new URL(request.url).pathname.replace(/\/$/, '');
    const action = `${request.method} ${path}`;
    const body = ['POST', 'PATCH'].includes(request.method)
      ? (await request.json().catch(() => null)) || {}
      : {};
    const admin = adminConfig(env);

    if (action === 'GET /api/health') return [200, { status: 'ok' }];

    if (action === 'POST /api/auth/register') {
      const name = text(body.name, 2, 80, 'Ism').trim();
      if (name.length < 2) throw new ApiError(422, 'Ism kamida 2 ta belgidan iborat bo‘lsin');
      const email = emailOf(body.email);
      const passwordHash = await hashPassword(text(body.password, 8, 128, 'Parol'));
      return [201, await mutate(store, (db) => {
        if (email === admin.email || db.users.some((user) => user.email === email)) {
          throw new ApiError(409, 'Bu elektron pochta manzili bilan hisob mavjud');
        }
        const user = addUser(db, name, email, passwordHash, 'user');
        return { token: createSession(db, user.id), user: publicUser(user) };
      })];
    }

    if (action === 'POST /api/auth/login') {
      const email = emailOf(body.email);
      const password = text(body.password, 1, 128, 'Parol');
      const wrong = new ApiError(401, 'Elektron pochta manzili yoki parol noto‘g‘ri');
      const isAdminEmail = Boolean(admin.password) && email === admin.email;
      let passwordHash = null;
      if (isAdminEmail) {
        if (!same(password, admin.password)) throw wrong;
      } else {
        const found = (await load(store)).db.users.find((user) => user.email === email);
        // Eski admin hisobi ADMIN_EMAIL o'zgargandan keyin kira olmaydi.
        if (!found?.passwordHash || found.role === 'admin') throw wrong;
        if (!(await verifyPassword(password, found.passwordHash))) throw wrong;
        passwordHash = found.passwordHash;
      }
      return [200, await mutate(store, (db) => {
        let user = db.users.find((item) => item.email === email);
        if (isAdminEmail) {
          user ||= addUser(db, 'Boshqaruvchi', email, null, 'admin');
          Object.assign(user, { role: 'admin', passwordHash: null });
        } else if (user?.passwordHash !== passwordHash) {
          throw wrong;
        }
        return { token: createSession(db, user.id), user: publicUser(user) };
      })];
    }

    if (action === 'GET /api/auth/me') {
      return [200, publicUser(authenticate((await load(store)).db, request).user)];
    }

    if (action === 'POST /api/auth/logout') {
      return [200, await mutate(store, (db) => {
        const { tokenHash } = authenticate(db, request);
        db.sessions = db.sessions.filter((session) => session.tokenHash !== tokenHash);
        return { status: 'ok' };
      })];
    }

    if (action === 'GET /api/state') {
      const { db } = await load(store);
      const { user } = authenticate(db, request);
      const isAdmin = user.role === 'admin';
      const tickets = isAdmin ? db.tickets : db.tickets.filter((t) => ['waiting', 'called'].includes(t.status));
      const mine = isAdmin ? [] : db.tickets.filter((t) => t.userId === user.id);
      return [200, {
        tickets: tickets.map(publicTicket),
        myTickets: mine.map(publicTicket),
        services: SERVICES,
        user: publicUser(user),
      }];
    }

    if (action === 'POST /api/tickets') {
      return [201, await mutate(store, (db) => {
        const { user } = authenticate(db, request);
        if (!Object.hasOwn(SERVICES, body.service)) throw new ApiError(422, 'Xizmat turi noto‘g‘ri');
        const today = nowIso().slice(0, 10);
        const count = db.tickets.filter((t) => t.service === body.service && t.createdAt.startsWith(today)).length;
        const ticket = {
          id: db.nextTicketId++,
          number: `${SERVICES[body.service].prefix}-${String(count + 1).padStart(3, '0')}`,
          service: body.service,
          status: 'waiting',
          createdAt: nowIso(),
          calledAt: null,
          finishedAt: null,
          userId: user.id,
        };
        db.tickets.push(ticket);
        return publicTicket(ticket);
      })];
    }

    if (action === 'POST /api/tickets/call-next') {
      return [200, await mutate(store, (db) => {
        requireAdmin(db, request);
        if (db.tickets.some((t) => t.status === 'called')) {
          throw new ApiError(409, 'Avval joriy mijozga xizmatni yakunlang');
        }
        const ticket = db.tickets.find((t) => t.status === 'waiting');
        if (!ticket) throw new ApiError(404, 'Kutish navbatida mijoz yo‘q');
        Object.assign(ticket, { status: 'called', calledAt: nowIso() });
        return publicTicket(ticket);
      })];
    }

    const match = path.match(/^\/api\/tickets\/(\d+)$/);
    if (request.method === 'PATCH' && match) {
      return [200, await mutate(store, (db) => {
        requireAdmin(db, request);
        if (!['done', 'skipped'].includes(body.status)) throw new ApiError(422, 'Holat noto‘g‘ri');
        const ticket = db.tickets.find((t) => t.id === Number(match[1]) && t.status === 'called');
        if (!ticket) throw new ApiError(404, 'Faol navbat topilmadi');
        Object.assign(ticket, { status: body.status, finishedAt: nowIso() });
        return publicTicket(ticket);
      })];
    }

    throw new ApiError(404, 'Topilmadi');
  }

  return async (request) => {
    try {
      const [status, data] = await route(request);
      return Response.json(data, { status });
    } catch (error) {
      if (error instanceof ApiError) return Response.json({ detail: error.message }, { status: error.status });
      console.error(error);
      return Response.json({ detail: 'Serverda xatolik' }, { status: 500 });
    }
  };
}

export default (request) => createHandler(getStore({ name: 'navbat', consistency: 'strong' }))(request);

export const config = { path: '/api/*' };
