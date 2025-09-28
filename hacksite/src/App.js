import React, { useMemo, useState, useEffect, useRef } from "react";

// =============================
// ToolTrack — single-file React demo (mocked API)
// Pages: Login, IssuedTools, ReturnTool, Controller
// NOTE: Styles are expected in a separate file: /styles.css (see bottom of this file for the CSS content to create)
// =============================

// ---- Shared helpers (mock API) ----
const MOCK_TOOLS = [
  // mock data
  { id: 1, category: "Отвёртка '-'", tool_id: 1001, status: "выдано", issuedAt: "2025-09-24 10:05" },
  { id: 2, category: "Отвёртка '+'", tool_id: 1002, status: "выдано", issuedAt: "2025-09-24 10:05" },
  { id: 3, category: "Коловорот", tool_id: 1003, status: "выдано", issuedAt: "2025-09-24 10:05" },
  { id: 4, category: "Пассатижи контровочные", tool_id: 1004, status: "выдано", issuedAt: "2025-09-24 10:05" },
  { id: 5, category: "Пассатижи", tool_id: 1005, status: "выдано", issuedAt: "2025-09-24 10:05" },
  { id: 6, category: "Шэрница", tool_id: 1006, status: "выдано", issuedAt: "2025-09-24 10:05" },
  { id: 7, category: "Разводной ключ", tool_id: 1007, status: "выдано", issuedAt: "2025-09-24 10:05" },
  { id: 8, category: "Открывашка для масла", tool_id: 1008, status: "выдано", issuedAt: "2025-09-24 10:05" },
  { id: 9, category: "Ключ рожковый/накидной 3/4", tool_id: 1009, status: "выдано", issuedAt: "2025-09-24 10:05" },
  { id: 10, category: "Бокорезы", tool_id: 1010, status: "выдано", issuedAt: "2025-09-24 10:05" },
  { id: 11, category: "Отвёртка на смещенный крест", tool_id: 1011, status: "выдано", issuedAt: "2025-09-24 10:05" },
];

function fakeRecognizeTools(file) {
  // mock data — emulate CV recognition result
  const recognized = MOCK_TOOLS.map(t => ({
    tool_id: t.tool_id,
    name: t.category,
    match: Math.round((0.6 + Math.random() * 0.4) * 100), // 60..100%
  }));
  // Random global match to demonstrate below/above threshold
  const overall = Math.round(70 + Math.random() * 30); // 70..100%
  return new Promise(resolve => setTimeout(() => resolve({ recognized, overall }), 1200));
}

// ---- Layout ----
function TopNav({ view, setView, session }) {
  return (
    <header className="tt-header">
      <div className="tt-brand">ToolTrack</div>
      <nav className="tt-nav">
        {!session && (
          <button className={`tt-link ${view === "login" ? "active" : ""}`} onClick={() => setView("login")}>Войти</button>
        )}
        {session && (
          <>
            <button className={`tt-link ${view === "issued" ? "active" : ""}`} onClick={() => setView("issued")}>Выданные</button>
            <button className={`tt-link ${view === "return" ? "active" : ""}`} onClick={() => setView("return")}>Сдача</button>
            <button className={`tt-link ${view === "controller" ? "active" : ""}`} onClick={() => setView("controller")}>Контролёр</button>
          </>
        )}
      </nav>
    </header>
  );
}

// ---- Pages ----
function LoginPage({ onLogin }) {
  const [login, setLogin] = useState("");
  const [pass, setPass] = useState("");
  function submit(e){
    e.preventDefault();
    // mock: accept any credentials
    onLogin({ session_id: Math.random().toString(36).slice(2), user: login || "engineer" });
  }
  return (
    <div className="tt-card tt-center">
      <h1>Авторизация</h1>
      <form onSubmit={submit} className="tt-form">
        <label>
          Логин
          <input value={login} onChange={e=>setLogin(e.target.value)} placeholder="ivanov" />
        </label>
        <label>
          Пароль
          <input type="password" value={pass} onChange={e=>setPass(e.target.value)} placeholder="••••••" />
        </label>
        <button type="submit" className="tt-btn primary">Войти</button>
      </form>
      <p className="tt-muted">* В демо авторизация проходит с любыми данными (mock).</p>
    </div>
  );
}

function IssuedToolsPage({ tools, onStartReturn }) {
  return (
    <div className="tt-card">
      <h2>Выданные инструменты</h2>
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
          {tools.map(t => (
            <tr key={t.id}>
              <td>{t.tool_id}</td>
              <td>{t.category}</td>
              <td>{t.issuedAt}</td>
              <td><span className={`tt-badge ${t.status === 'выдано' ? 'ok' : 'warn'}`}>{t.status}</span></td>
              <td>
                <button className="tt-btn" onClick={() => onStartReturn(t)}>Сдать</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="tt-muted">* Данные таблицы — mock ответ бэкенда.</p>
    </div>
  );
}

function ReturnToolPage({ threshold, setThreshold, queueForController, setQueueForController }) {
  const [file, setFile] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState(null); // { recognized: [...], overall: n }
  const inputRef = useRef();

  async function handleProcess(f){
    setProcessing(true);
    const r = await fakeRecognizeTools(f);
    setResult(r);
    setProcessing(false);
  }

  const above = result ? result.overall >= Math.round(threshold*100) : null;

  function confirmManual(){
    // mock: push request to controller queue
    const ticket = {
      id: Date.now(),
      engineer: "ivanov",
      overall: result?.overall ?? 0,
      createdAt: new Date().toLocaleString(),
      comment: "",
    };
    setQueueForController(prev => [ticket, ...prev]);
    alert("Отправлено контролёру на проверку.");
  }

  return (
    <div className="tt-card">
      <h2>Сдача инструмента</h2>
      <div className="tt-uploader">
        <input ref={inputRef} type="file" accept="image/*,video/*" onChange={(e)=>{
          const f = e.target.files?.[0];
          setFile(f||null);
          if (f) handleProcess(f);
        }}/>
        {file && <div className="tt-file">Выбран файл: <b>{file.name}</b></div>}
        <button className="tt-btn" onClick={()=>inputRef.current?.click()}>Выбрать фото/видео</button>
      </div>

      <div className="tt-threshold">
        <label>
          Порог авто-подтверждения: <b>{Math.round(threshold*100)}%</b>
          <input type="range" min={50} max={100} value={Math.round(threshold*100)} onChange={e=>setThreshold(+e.target.value/100)} />
        </label>
      </div>

      {processing && <div className="tt-progress">Идёт распознавание…</div>}

      {result && !processing && (
        <div className="tt-result">
          <div className="tt-overall">
            Совпадение с выданным набором: <b>{result.overall}%</b>{" "}
            {above ? <span className="tt-badge ok">выше порога</span> : <span className="tt-badge warn">ниже порога</span>}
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
                {result.recognized.map(r => (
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
              <button className="tt-btn primary" onClick={()=>alert("Сдача автоматически подтверждена (mock)")}>Подтвердить сдачу</button>
            </div>
          ) : (
            <div className="tt-actions">
              <div className="tt-warning">Ниже порога — требуется ручная проверка.</div>
              <button className="tt-btn danger" onClick={confirmManual}>Отправить контролёру</button>
            </div>
          )}
        </div>
      )}

      <p className="tt-muted">* Распознавание и проценты — имитация (mock). Замените на вызовы API.</p>
    </div>
  );
}

function ControllerPage({ queueForController, setQueueForController }) {
  const [notes, setNotes] = useState({});

  function act(id, status){
    setQueueForController(prev => prev.filter(t => t.id !== id));
    alert(`${status === 'accept' ? 'Принято' : 'Отклонено'} (mock)`);
  }

  return (
    <div className="tt-card">
      <h2>Интерфейс контролёра</h2>
      {queueForController.length === 0 ? (
        <div className="tt-empty">Нет заявок на проверку</div>
      ) : (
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
            {queueForController.map((t, idx) => (
              <tr key={t.id}>
                <td>{idx+1}</td>
                <td>{t.engineer}</td>
                <td>{t.overall}%</td>
                <td>{t.createdAt}</td>
                <td>
                  <input
                    className="tt-input"
                    value={notes[t.id] || ""}
                    onChange={e => setNotes(n => ({...n, [t.id]: e.target.value}))}
                    placeholder="Комментарий"
                  />
                </td>
                <td className="tt-actions-inline">
                  <button className="tt-btn" onClick={()=>act(t.id,'accept')}>Принять</button>
                  <button className="tt-btn danger" onClick={()=>act(t.id,'decline')}>Отклонить</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="tt-muted">* Очередь сформирована из ручных подтверждений инженеров (mock).</p>
    </div>
  );
}

// ---- Root App ----
export default function App(){
  const [view, setView] = useState("login");
  const [session, setSession] = useState(null); // { session_id, user }
  const [issuedTools, setIssuedTools] = useState(MOCK_TOOLS); // mock: data from backend
  const [threshold, setThreshold] = useState(0.9); // 90%
  const [queueForController, setQueueForController] = useState([]); // manual checks

  function handleLogin(sess){
    setSession(sess);
    setView("issued");
  }

  function onStartReturn(){
    setView("return");
  }

  return (
    <div className="tt-root">
      <TopNav view={view} setView={setView} session={session} />
      <main className="tt-main">
        {view === "login" && <LoginPage onLogin={handleLogin} />}
        {view === "issued" && <IssuedToolsPage tools={issuedTools} onStartReturn={onStartReturn} />}
        {view === "return" && (
          <ReturnToolPage
            threshold={threshold}
            setThreshold={setThreshold}
            queueForController={queueForController}
            setQueueForController={setQueueForController}
          />
        )}
        {view === "controller" && (
          <ControllerPage
            queueForController={queueForController}
            setQueueForController={setQueueForController}
          />
        )}
      </main>
      <footer className="tt-footer">
        <span>© 2025 ToolTrack • Демонстрация (React + CSS) • Mock API</span>
      </footer>
    </div>
  );
}
