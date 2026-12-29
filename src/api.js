// Обращения к серверу.
// Аноним определяется случайным номером браузера (создаётся один раз и хранится в браузере).
// Вошедший пользователь определяется защищённым cookie, которое ставит сервер.

const KEY = "calm_user_id";
let memoryId = null;

// База для API. В вебе — пусто (Vite-прокси на /api).
// В Android-сборке Capacitor пропишите VITE_API_BASE=https://your-server.example
// в .env.production перед `npm run build`.
const API_BASE = (import.meta.env?.VITE_API_BASE || "").replace(/\/$/, "");
const url = (path) => `${API_BASE}${path}`;

export function makeId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function getUserId() {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = makeId();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    // хранилище браузера недоступно: номер живёт только до закрытия вкладки
    if (!memoryId) memoryId = makeId();
    return memoryId;
  }
}

async function request(method, path, body) {
  const res = await fetch(url(path), {
    method,
    credentials: API_BASE ? "include" : "same-origin",
    headers: {
      "Content-Type": "application/json",
      "X-User-Id": getUserId(),
      "X-Requested-With": "calm",
      // отключает интерстициальную страницу бесплатного ngrok
      "ngrok-skip-browser-warning": "true",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let message = "Ошибка "+res.status;
    try {
      const data = await res.json();
      if (typeof data.error==="string"&&/[а-яё]/i.test(data.error)&&res.status<500) message = data.error;
    } catch {
      /* ответ не JSON */
    }
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  if (!res.headers.get("content-type")?.includes("application/json")) {
    throw new Error("Сервер вернул страницу вместо данных. Проверьте, что запущен обновлённый сервер Calm и адрес API указан верно.");
  }
  return res.json();
}

// результаты тестов
export const saveResult = (slug, answers) => request("POST", "/api/results", { slug, answers });
export const fetchResults = () => request("GET", "/api/results");
export const telegramStatus = () => request("GET","/api/journal/telegram");
export const disconnectTelegram = account => request("DELETE","/api/journal/telegram",{account});
export const connectTelegram = async (code,pin) => {
  const {token}=await journalUnlock(pin,false);
  try { await request("POST","/api/journal/telegram",{token,code,zone:timeZone()}); }
  finally { await journalLock(token).catch(()=>{}); }
};
export const books=(token,path,fields={})=>request("POST","/api/journal/books/"+path,{...fields,token});
export const journalStatus = () => request("GET", "/api/journal/status");
export const journalUnlock = (pin, setup) => request("POST", `/api/journal/${setup ? "setup" : "unlock"}`, { pin });
export const journalResetPin = (pin, password) => request("POST", "/api/journal/reset-pin", { pin, password });
export const journalLock = (token) => request("POST", "/api/journal/lock", { token });
export const journalEntries = (token, month) => request("POST", "/api/journal/entries", { token, month });
export const journalPhrases = (token, month) => request("POST", "/api/journal/phrases", { token, month });
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export const dailyVisit = () => request("POST", "/api/daily/visit", { timeZone: timeZone() });
export const dailyPhrase = () => request("POST", "/api/daily/phrase", { timeZone: timeZone() });
export const dailyStats = () => request("POST", "/api/daily/stats", { timeZone: timeZone() });
export const journalSave = (token, day, mood, note, previous) => request("POST", "/api/journal/entry", { token, day, mood, note, previous });
export const journalDelete = (token, day, previous) => request("POST", "/api/journal/delete", { token, day, previous });
export const deleteResult = (id) => request("DELETE", `/api/results/${id}`);
export const deleteAllResults = () => request("DELETE", "/api/results");

// аккаунт
export const fetchMe = () => request("GET", "/api/auth/me");
export function club(user, path, body, method = body === undefined ? "GET" : "POST") {
  const query = path.includes("?") ? "&" : "?";
  return request(method, "/api/club/" + path + query + "account=" + (user?.id ?? 0), body);
}
export const register = (email, password, name, saveFrom) => request("POST", "/api/auth/register", { email, password, name, saveFrom });
export const login = (email, password, saveFrom) => request("POST", "/api/auth/login", { email, password, saveFrom });
export const deviceAccounts=(action,user,id)=>request("POST","/api/auth/accounts/"+action,{from:user?.id??0,id});
export const logout = () => request("POST", "/api/auth/logout");
export const forgotPassword = (email) => request("POST", "/api/auth/forgot", { email });
export const resetPassword = (token, password) => request("POST", "/api/auth/reset", { token, password });
export const verifyEmail = (token) => request("POST", "/api/auth/verify", { token });
export const resendVerification = () => request("POST", "/api/auth/resend");
export const updateProfile = (name) => request("PATCH", "/api/auth/profile", { name });
export const changePassword = (current, next) => request("POST", "/api/auth/password", { current, next });
export const deleteAccount = (password) => request("DELETE", "/api/auth/account", { password });

// Квалм — ИИ-помощник
export const chatAsk = (accountId, chatId, message) => request("POST", "/api/chat", { accountId, chatId, message });
export const fetchChats = (accountId) => request("GET", `/api/chat/conversations?accountId=${accountId}`);
export const removeChat = (accountId, id) => request("DELETE", `/api/chat/conversations/${encodeURIComponent(id)}?accountId=${accountId}`);
export const chatStatus = () => request("GET", "/api/chat/status");

export const fetchTopics = (before) => request("GET", `/api/forum/topics${before ? `?before=${before}` : ""}`);
export const fetchTopic = (id, after) => request("GET", `/api/forum/topics/${encodeURIComponent(id)}${after ? `?after=${after}` : ""}`);
export const publishTopic = (title, body) => request("POST", "/api/forum/topics", { title, body });
export const publishReply = (id, body, parentId) => request("POST", `/api/forum/topics/${encodeURIComponent(id)}/replies`, { body, parentId });
