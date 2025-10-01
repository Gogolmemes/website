import React, { useMemo, useState, useEffect, useRef } from "react";

/**
 * ToolTrack — React single-file app wired to a REAL backend API.
 *
 * How to point it to your backend:
 * - Set env var VITE_API_URL (Vite) or REACT_APP_API_URL (Create React App) to your API base.
 *   Example: http://127.0.0.1:8000/api
 * - Adjust `ENDPOINTS` below if your paths differ (see Swagger).
 *
 * This file replaces the mocked logic from the previous demo and
 * uses fetch() with Bearer tokens, multipart uploads, and robust error handling.
 */

// =============================
// Config
// =============================
// --- helper: достать username из сохранённой сессии ---
function getCurrentToken() {
  try {
    const raw = localStorage.getItem("tt_session");
    if (!raw) return null;
    const s = JSON.parse(raw);
    // поддержим варианты: {token}, {key}, {auth:{token}}, {user:{token}}
    return s?.token || s?.key || s?.auth?.token || s?.user?.token || null;
  } catch {
    return null;
  }
}

function getCurrentUsername() {
  try {
    const raw = localStorage.getItem("tt_session");
    if (!raw) return null;
    const s = JSON.parse(raw);
    // поддержим варианты: {user:{username}} | {user:{login}} | {username}
    return s?.user?.username || s?.user?.login || s?.username || null;
  } catch {
    return null;
  }
}



const API_BASE =
  (typeof import.meta !== "undefined" &&
    import.meta.env &&
    import.meta.env.VITE_API_URL) ||
  (typeof process !== "undefined" &&
    process.env &&
    process.env.REACT_APP_API_URL) ||
  "http://127.0.0.1:8000/api"; // fallback

// Centralized endpoints — tweak to match your Swagger (openapi) schema.
const ENDPOINTS = {
  login: "/auth/login/", // POST {username, password}
  issuedTools: "/tools/issued-tools/", // GET список инструментов
  recognize: "/cv/recognize/", // если такой эндпоинт есть
  confirmReturn: "/returns/confirm/", // если такой эндпоинт есть
  manualCheckCreate: "/controller/queue/",
  controllerQueue: "/controller/queue/",
  controllerAccept: (id) => `/controller/queue/${id}/accept/`,
  controllerDecline: (id) => `/controller/queue/${id}/decline/`,
};

function getCookie(name) {
  let cookieValue = null;
  if (document.cookie && document.cookie !== "") {
    const cookies = document.cookie.split(";");
    for (let i = 0; i < cookies.length; i++) {
      const cookie = cookies[i].trim();
      if (cookie.substring(0, name.length + 1) === name + "=") {
        cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
        break;
      }
    }
  }
  return cookieValue;
}


// =============================
// API Client
// =============================

async function apiFetch(
  path,
  { method = "GET", token, body, isFormData = false, signal } = {}
) {
  // безопасная склейка URL
  const base = (API_BASE || "").replace(/\/+$/, "");
  const p = (path || "").startsWith("/") ? path : `/${path}`;
  let url = `${base}${p}`;

  // токен из аргумента или из localStorage
  let finalToken = token;
  if (!finalToken) {
    try {
      const raw = localStorage.getItem("tt_session");
      if (raw) {
        const s = JSON.parse(raw);
        finalToken =
          s?.token || s?.key || s?.auth?.token || s?.user?.token || null;
      }
    } catch {}
  }

  const headers = {};
  if (finalToken) headers["Authorization"] = `Token ${finalToken}`;
  if (!isFormData) headers["Content-Type"] = "application/json";

  // (если использовал CSRF — оставь как было)
  if (method !== "GET" && !isFormData && typeof getCookie === "function") {
    const csrftoken = getCookie("csrftoken");
    if (csrftoken) headers["X-CSRFToken"] = csrftoken;
  }

  // username — всегда
  const getCurrentUsername = () => {
    try {
      const raw = localStorage.getItem("tt_session");
      if (!raw) return null;
      const s = JSON.parse(raw);
      return s?.user?.username || s?.user?.login || s?.username || null;
    } catch {
      return null;
    }
  };
  const username = getCurrentUsername();

  let finalBody;
  if (method === "GET") {
    if (username) {
      url +=
        (url.includes("?") ? "&" : "?") +
        "username=" +
        encodeURIComponent(username);
    }
  } else if (isFormData) {
    if (body && username && typeof body.append === "function")
      body.append("username", username);
    finalBody = body;
  } else {
    finalBody = body
      ? { ...body, username }
      : username
      ? { username }
      : undefined;
  }

  const res = await fetch(url, {
    method,
    headers,
    body: isFormData
      ? finalBody
      : finalBody
      ? JSON.stringify(finalBody)
      : undefined,
    signal,
  });

  const ct = res.headers.get("content-type") || "";
  const isJson = ct.includes("application/json");
  const data = isJson ? await res.json().catch(() => ({})) : await res.text();

  if (!res.ok) {
    const msg =
      (isJson && (data?.detail || data?.message)) ||
      res.statusText ||
      "Request failed";
    const err = new Error(msg);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}





const api = {
  async login(username, password) {
    try {
      const data = await apiFetch(ENDPOINTS.login, {
        method: "POST",
        body: { username, password },
      });

      // Твой backend всегда возвращает {"token": "..."}
      const access = data.token;
      const user = data.user || { username };

      if (!access) throw new Error("Login response missing token");
      return { token: access, user };
    } catch (e) {
      // fallback: /login (если бэкенд вдруг поменяется)
      if (String(ENDPOINTS.login) !== "/login") {
        const data = await apiFetch("/login", {
          method: "POST",
          body: { username, password },
        });
        const access = data.token || data.access_token || data.access;
        const user = data.user || { username };
        if (!access) throw new Error("Login response missing token");
        return { token: access, user };
      }
      throw e;
    }
  },

  async getIssuedTools(token) {
    const data = await apiFetch(ENDPOINTS.issuedTools, { token });
    // Map API items to UI schema
    const items = Array.isArray(data) ? data : data.items || data.results || [];
    return items.map((t, idx) => ({
      id: t.id ?? idx + 1,
      tool_id: t.tool_id ?? t.code ?? t.uid ?? t.id ?? idx + 1000,
      category: t.category ?? t.name ?? t.title ?? `Инструмент #${idx + 1}`,
      issuedAt:
        t.issuedAt ?? t.issued_at ?? t.assigned_at ?? t.created_at ?? "",
      status: t.status ?? (t.returned ? "сдано" : "выдано"),
    }));
  },

  async recognize(file, token, abortSignal) {
    const fd = new FormData();
    fd.append("file", file);
    // Some backends expect "image" or "video", try to be generous:
    fd.append("kind", file.type.startsWith("video/") ? "video" : "image");
    const data = await apiFetch(ENDPOINTS.recognize, {
      method: "POST",
      token,
      body: fd,
      isFormData: true,
      signal: abortSignal,
    });
    // Normalize output
    const items = data.items || data.recognized || data.tools || [];
    const overall = Math.round(data.overall ?? data.score ?? data.match ?? 0);
    return {
      overall,
      recognized: items.map((r, i) => ({
        tool_id: r.tool_id ?? r.id ?? r.code ?? i + 1000,
        name: r.name ?? r.category ?? `Инструмент #${i + 1}`,
        match: Math.round(
          (r.match ?? r.score ?? r.confidence ?? 0) *
            (r.match > 1 || r.score > 1 || r.confidence > 1 ? 1 : 100)
        ),
      })),
    };
  },

  async confirmReturn(payload, token) {
    // payload: {overall, items:[{tool_id, match}]}
    const data = await apiFetch(ENDPOINTS.confirmReturn, {
      method: "POST",
      token,
      body: payload,
    });
    return data;
  },

  async createManualCheck(payload, token) {
    // payload: {overall, items, engineer, comment}
    const data = await apiFetch(ENDPOINTS.manualCheckCreate, {
      method: "POST",
      token,
      body: payload,
    });
    return data;
  },

  async getControllerQueue(token) {
    const data = await apiFetch(ENDPOINTS.controllerQueue, { token });
    return Array.isArray(data) ? data : data.items || data.results || [];
  },

  async controllerAct(id, action, token) {
    const path =
      action === "accept"
        ? ENDPOINTS.controllerAccept(id)
        : ENDPOINTS.controllerDecline(id);
    const data = await apiFetch(path, { method: "POST", token });
    return data;
  },
};

// =============================
// UI Helpers
// =============================

function useLocalStorage(key, initial) {
  const [v, setV] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {}
  }, [key, v]);
  return [v, setV];
}

function toast(msg) {
  window.alert(msg);
}

// =============================
// Layout
// =============================

function TopNav({ view, setView, session, onLogout }) {
  return (
    <header className="tt-header">
      <div className="tt-brand">ToolTrack</div>
      <nav className="tt-nav">
        {!session && (
          <button
            className={`tt-link ${view === "login" ? "active" : ""}`}
            onClick={() => setView("login")}
          >
            Войти
          </button>
        )}
        {session && (
          <>
            <button
              className={`tt-link ${view === "issued" ? "active" : ""}`}
              onClick={() => setView("issued")}
            >
              Выданные
            </button>
            <button
              className={`tt-link ${view === "return" ? "active" : ""}`}
              onClick={() => setView("return")}
            >
              Сдача
            </button>
            <button
              className={`tt-link ${view === "controller" ? "active" : ""}`}
              onClick={() => setView("controller")}
            >
              Контролёр
            </button>
            <button className="tt-link" onClick={onLogout}>
              Выйти
            </button>
          </>
        )}
      </nav>
    </header>
  );
}

// =============================
// Pages
// =============================

function LoginPage({ onLogin }) {
  const [login, setLogin] = useState("");
  const [pass, setPass] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const { token, user } = await api.login(login, pass);
      onLogin({ token, user });
    } catch (e) {
      toast(`Не удалось войти: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="tt-card tt-center">
      <h1>Авторизация</h1>
      <form onSubmit={submit} className="tt-form">
        <label>
          Логин
          <input
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            placeholder="ivanov"
          />
        </label>
        <label>
          Пароль
          <input
            type="password"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            placeholder="••••••"
          />
        </label>
        <button type="submit" className="tt-btn primary" disabled={loading}>
          {loading ? "Входим…" : "Войти"}
        </button>
      </form>
      <p className="tt-muted">
        API: <code>{API_BASE}</code>
      </p>
    </div>
  );
}

function IssuedToolsPage({ session, onStartReturn }) {
  // 1) Берём токен и username из пропсов ИЛИ из localStorage (фолбэк)
  const ls = (() => {
    try {
      return JSON.parse(localStorage.getItem("tt_session") || "{}");
    } catch {
      return {};
    }
  })();
  const token =
    session?.token ||
    ls?.token ||
    ls?.key ||
    ls?.auth?.token ||
    ls?.user?.token ||
    null;

  const username =
    session?.user?.username ||
    session?.user?.login ||
    ls?.user?.username ||
    ls?.user?.login ||
    ls?.username ||
    null;

  const [tools, setTools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    // 2) Если токена ещё нет — ничего не делаем (иначе будет 403)
    if (!token) return;

    let alive = true;

    (async () => {
      setLoading(true);
      setError("");
      try {
        // 3) Запрашиваем список (apiFetch сам подставит Authorization и username)
        const data = await api.getIssuedTools(
          token /* username не нужен, его добавит apiFetch */
        );
        if (!alive) return;
        setTools(data);
      } catch (e) {
        if (!alive) return;
        setError(e.message || "Ошибка загрузки");
      } finally {
        if (!alive) return;
        setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [token]); // ← важное условие: делаем запрос только когда появился токен

  return (
    <div className="tt-card">
      <h2>Выданные инструменты</h2>

      {!token && <div className="tt-progress">Ожидаю токен авторизации…</div>}

      {token && loading && <div className="tt-progress">Загрузка…</div>}

      {token && !loading && error && (
        <div className="tt-warning">Ошибка: {error}</div>
      )}

      {token && !loading && !error && (
        <table className="tt-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Название</th>
              <th>Время выдачи</th>
              <th>Статус</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {tools.map((t) => (
              <tr key={t.id}>
                <td>{t.tool_id}</td>
                <td>{t.category}</td>
                <td>{t.issuedAt}</td>
                <td>
                  <span
                    className={`tt-badge ${
                      t.status === "выдано" ? "ok" : "warn"
                    }`}
                  >
                    {t.status}
                  </span>
                </td>
                <td>
                  <button className="tt-btn" onClick={() => onStartReturn?.(t)}>
                    Сдать
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function ReturnToolPage({ token, engineer, threshold, setThreshold }) {
  const [file, setFile] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState(null); // { recognized: [...], overall: n }
  const [error, setError] = useState("");
  const inputRef = useRef();

  async function handleProcess(f) {
    setProcessing(true);
    setError("");
    setResult(null);
    const ctrl = new AbortController();
    try {
      const r = await api.recognize(f, token, ctrl.signal);
      setResult(r);
    } catch (e) {
      setError(e.message || "Ошибка распознавания");
    } finally {
      setProcessing(false);
    }
  }

  const above = result ? result.overall >= Math.round(threshold * 100) : null;

  async function confirmAuto() {
    try {
      const payload = {
        overall: result?.overall ?? 0,
        items: (result?.recognized || []).map((x) => ({
          tool_id: x.tool_id,
          match: x.match,
        })),
      };
      await api.confirmReturn(payload, token);
      toast("Сдача автоматически подтверждена.");
      setResult(null);
      setFile(null);
    } catch (e) {
      toast(`Не удалось подтвердить сдачу: ${e.message}`);
    }
  }

  async function confirmManual() {
    try {
      const payload = {
        overall: result?.overall ?? 0,
        items: (result?.recognized || []).map((x) => ({
          tool_id: x.tool_id,
          match: x.match,
        })),
        engineer: engineer || "unknown",
        comment: "",
      };
      await api.createManualCheck(payload, token);
      toast("Отправлено контролёру на проверку.");
      setResult(null);
      setFile(null);
    } catch (e) {
      toast(`Не удалось отправить контролёру: ${e.message}`);
    }
  }

  return (
    <div className="tt-card">
      <h2>Сдача инструмента</h2>
      <div className="tt-uploader">
        <input
          ref={inputRef}
          type="file"
          accept="image/*,video/*"
          onChange={(e) => {
            const f = e.target.files?.[0];
            setFile(f || null);
            if (f) handleProcess(f);
          }}
        />
        {file && (
          <div className="tt-file">
            Выбран файл: <b>{file.name}</b>
          </div>
        )}
        <button className="tt-btn" onClick={() => inputRef.current?.click()}>
          Выбрать фото/видео
        </button>
      </div>

      <div className="tt-threshold">
        <label>
          Порог авто-подтверждения: <b>{Math.round(threshold * 100)}%</b>
          <input
            type="range"
            min={50}
            max={100}
            value={Math.round(threshold * 100)}
            onChange={(e) => setThreshold(+e.target.value / 100)}
          />
        </label>
      </div>

      {processing && <div className="tt-progress">Идёт распознавание…</div>}
      {error && <div className="tt-warning">Ошибка: {error}</div>}

      {result && !processing && !error && (
        <div className="tt-result">
          <div className="tt-overall">
            Совпадение с выданным набором: <b>{result.overall}%</b>{" "}
            {above ? (
              <span className="tt-badge ok">выше порога</span>
            ) : (
              <span className="tt-badge warn">ниже порога</span>
            )}
          </div>
          <details className="tt-details">
            <summary>Детализация по инструментам</summary>
            <table className="tt-table small">
              <thead>
                <tr>
                  <th>tool_id</th>
                  <th>Название</th>
                  <th>Совпадение</th>
                </tr>
              </thead>
              <tbody>
                {result.recognized.map((r) => (
                  <tr key={r.tool_id}>
                    <td>{r.tool_id}</td>
                    <td>{r.name}</td>
                    <td>{r.match}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>

          {above ? (
            <div className="tt-actions">
              <button className="tt-btn primary" onClick={confirmAuto}>
                Подтвердить сдачу
              </button>
            </div>
          ) : (
            <div className="tt-actions">
              <div className="tt-warning">
                Ниже порога — требуется ручная проверка.
              </div>
              <button className="tt-btn danger" onClick={confirmManual}>
                Отправить контролёру
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ControllerPage({ token }) {
  const [queue, setQueue] = useState([]);
  const [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function refresh() {
    setError("");
    try {
      const data = await api.getControllerQueue(token);
      setQueue(data);
    } catch (e) {
      setError(e.message || "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let alive = true;
    (async () => {
      await refresh();
      // Optional polling each 15s
      const id = setInterval(() => {
        if (alive) refresh();
      }, 15000);
      return () => clearInterval(id);
    })();
    return () => {
      alive = false;
    };
  }, [token]);

  async function act(row, action) {
    try {
      await api.controllerAct(row.id, action, token);
      setQueue((prev) => prev.filter((t) => t.id !== row.id));
      toast(action === "accept" ? "Принято" : "Отклонено");
    } catch (e) {
      toast(`Не удалось выполнить действие: ${e.message}`);
    }
  }

  return (
    <div className="tt-card">
      <h2>Интерфейс контролёра</h2>
      {loading && <div className="tt-progress">Загружаем…</div>}
      {error && <div className="tt-warning">Ошибка: {error}</div>}
      {!loading && !error && queue.length === 0 && (
        <div className="tt-empty">Нет заявок на проверку</div>
      )}
      {!loading && !error && queue.length > 0 && (
        <table className="tt-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Инженер</th>
              <th>Совпадение</th>
              <th>Создано</th>
              <th>Комментарий</th>
              <th>Действие</th>
            </tr>
          </thead>
          <tbody>
            {queue.map((t, idx) => (
              <tr key={t.id}>
                <td>{idx + 1}</td>
                <td>{t.engineer ?? t.user ?? "-"}</td>
                <td>{Math.round(t.overall ?? t.match ?? t.score ?? 0)}%</td>
                <td>{t.createdAt ?? t.created_at ?? "-"}</td>
                <td>
                  <input
                    className="tt-input"
                    value={notes[t.id] || ""}
                    onChange={(e) =>
                      setNotes((n) => ({ ...n, [t.id]: e.target.value }))
                    }
                    placeholder="Комментарий"
                  />
                </td>
                <td className="tt-actions-inline">
                  <button className="tt-btn" onClick={() => act(t, "accept")}>
                    Принять
                  </button>
                  <button
                    className="tt-btn danger"
                    onClick={() => act(t, "decline")}
                  >
                    Отклонить
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// =============================
// Root App
// =============================

export default function App() {
  const [view, setView] = useState("login");
  const [session, setSession] = useLocalStorage("tt_session", null); // { token, user }
  const [threshold, setThreshold] = useLocalStorage("tt_threshold", 0.9); // 90%

  function handleLogin(sess) {
    setSession(sess);

    // 👇 добавь это
    localStorage.setItem(
      "tt_session",
      JSON.stringify({
        ...sess,
        username: sess?.user?.username, // продублировали имя пользователя
        key: sess?.token, // продублировали токен под альтернативным именем
      })
    );

    setView("issued");
  }

  function onLogout() {
    setSession(null);
    setView("login");
  }

  function onStartReturn() {
    setView("return");
  }

  return (
    <div className="tt-root">
      <TopNav
        view={view}
        setView={setView}
        session={session}
        onLogout={onLogout}
      />
      <main className="tt-main">
        {view === "login" && <LoginPage onLogin={handleLogin} />}
        {view === "issued" && session && (
          <IssuedToolsPage
            token={session.token}
            onStartReturn={onStartReturn}
          />
        )}
        {view === "return" && session && (
          <ReturnToolPage
            token={session.token}
            engineer={
              session.user?.username || session.user?.login || "engineer"
            }
            threshold={threshold}
            setThreshold={setThreshold}
          />
        )}
        {view === "controller" && session && (
          <ControllerPage token={session.token} />
        )}
      </main>
      <footer className="tt-footer">
        <span>
          © 2025 ToolTrack • React + fetch • API: <code>{API_BASE}</code>
        </span>
      </footer>
    </div>
  );
}
