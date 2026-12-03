"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { animated, useSpring } from "@react-spring/web";
import { AnimatePresence, motion } from "framer-motion";
import { useFormik } from "formik";
import { usePopper } from "react-popper";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { FiClipboard, FiCode, FiFilePlus, FiGlobe, FiSearch, FiShield, FiTrash2 } from "react-icons/fi";
import { canFormat, formatSnippet, SnippetCode } from "./snippet-code";

type Paste = { id: string; title: string; content: string; language: string; visibility: "public" | "unlisted"; createdAt: string; expiresAt: string | null };
type View = "editor" | "explore" | "api";
const languages = ["plaintext", "javascript", "typescript", "python", "json", "bash", "html", "css", "sql", "go", "rust"];
const fileExtensions: Record<string, string> = { plaintext: "txt", javascript: "js", typescript: "ts", python: "py", json: "json", bash: "sh", html: "html", css: "css", sql: "sql", go: "go", rust: "rs" };
type PasteForm = { title: string; content: string; language: string; visibility: "public" | "unlisted"; expiry: string };

function Tooltip({ label, children }: PropsWithChildren<{ label: string }>) {
  const [referenceElement, setReferenceElement] = useState<HTMLSpanElement | null>(null);
  const [popperElement, setPopperElement] = useState<HTMLSpanElement | null>(null);
  const { styles, attributes } = usePopper(referenceElement, popperElement, { placement: "top", modifiers: [{ name: "offset", options: { offset: [0, 7] } }] });
  return <span className="tooltip-anchor" ref={setReferenceElement}>{children}<span className="popper-tooltip" ref={setPopperElement} style={styles.popper} {...attributes.popper}>{label}</span></span>;
}

function timeLabel(value: string) {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 60) return `${minutes} мин назад`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} ч назад`;
  return `${Math.floor(minutes / 1440)} дн назад`;
}

export default function Home({ initialPasteId }: { initialPasteId?: string }) {
  const [view, setView] = useState<View>(initialPasteId ? "explore" : "editor");
  const [pastes, setPastes] = useState<Paste[]>([]);
  const [activePaste, setActivePaste] = useState<Paste | null>(null);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [deleteToken, setDeleteToken] = useState("");
  const [formatting, setFormatting] = useState(false);
  const editorHighlight = useRef<HTMLPreElement>(null);

  const loadPastes = useCallback(async (search = "") => {
    const params = new URLSearchParams({ limit: "30" });
    if (search.trim()) params.set("q", search.trim());
    const response = await fetch(`/api/pastes?${params}`);
    if (response.ok) setPastes(((await response.json()) as { pastes: Paste[] }).pastes);
  }, []);

  const formik = useFormik<PasteForm>({
    initialValues: { title: "", content: "", language: "typescript", visibility: "public", expiry: "7d" },
    validate: (values) => values.content.trim() ? {} : { content: "Добавь текст" },
    onSubmit: async (values) => {
      setNotice("");
      try {
        const response = await fetch("/api/pastes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
        const result = (await response.json()) as { paste?: Paste; deleteToken?: string; error?: string };
        if (!response.ok || !result.paste) throw new Error(result.error ?? "Не удалось сохранить.");
        setShareUrl(`${window.location.origin}/p/${result.paste.id}`);
        setDeleteToken(result.deleteToken ?? "");
        setActivePaste(result.paste);
        await loadPastes();
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Не удалось сохранить.");
      }
    },
  });
  const publishSpring = useSpring({ transform: formik.isSubmitting ? "scale(0.98)" : "scale(1)", config: { tension: 260, friction: 18 } });
  const activity = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    return { day: date.toISOString().slice(0, 10), count: pastes.filter((paste) => new Date(paste.createdAt).toDateString() === date.toDateString()).length };
  }), [pastes]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await fetch("/api/pastes?limit=30");
      if (response.ok) {
        const result = (await response.json()) as { pastes: Paste[] };
        if (!cancelled) setPastes(result.pastes);
      }
    })();
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (!initialPasteId) return;
    void fetch(`/api/pastes/${initialPasteId}`).then(async (response) => {
      if (!response.ok) throw new Error("Сниппет не найден или срок хранения истёк.");
      setActivePaste(((await response.json()) as { paste: Paste }).paste);
    }).catch((error: unknown) => setNotice(error instanceof Error ? error.message : "Не удалось загрузить сниппет."));
  }, [initialPasteId]);

  const editorRows = Math.max(12, formik.values.content.split("\n").length);

  async function formatDraft() {
    const { content, language } = formik.values;
    if (formatting || !content.trim() || !canFormat(language)) return;
    setFormatting(true);
    setNotice("");
    try {
      const formatted = await formatSnippet(content, language);
      await formik.setValues((current) => current.content === content && current.language === language
        ? { ...current, content: formatted }
        : current);
    } catch {
      setNotice("Не удалось отформатировать. Проверь синтаксис и выбранный язык.");
    } finally {
      setFormatting(false);
    }
  }

  function newPaste() { setView("editor"); setActivePaste(null); formik.resetForm(); setShareUrl(""); setDeleteToken(""); setNotice(""); }
  async function copy(value: string, label: string) {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      const field = document.createElement("textarea");
      field.value = value;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.left = "-9999px";
      document.body.appendChild(field);
      field.select();
      copied = document.execCommand("copy");
      field.remove();
    }
    setNotice(copied ? `${label} скопирован.` : "Копирование не удалось.");
  }
  async function deleteActivePaste() {
    if (!activePaste || !deleteToken) return;
    const response = await fetch(`/api/pastes/${activePaste.id}`, { method: "DELETE", headers: { "X-Delete-Token": deleteToken } });
    if (response.ok) { setNotice("Сниппет удалён."); setActivePaste(null); setDeleteToken(""); setShareUrl(""); await loadPastes(); }
    else setNotice("Токен удаления недействителен.");
  }

  const nav = <>
    <button className={`nav-item ${view === "editor" ? "nav-item-active" : ""}`} onClick={newPaste}><FiFilePlus size={17} /> Создать</button>
    <button className={`nav-item ${view === "explore" ? "nav-item-active" : ""}`} onClick={() => { setActivePaste(null); setDeleteToken(""); setShareUrl(""); setView("explore"); void loadPastes(query); }}><FiGlobe size={17} /> Общие</button>
    <button className={`nav-item ${view === "api" ? "nav-item-active" : ""}`} onClick={() => setView("api")}><FiCode size={17} /> API</button>
  </>;

  return <main className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={newPaste} aria-label="Sniproom — главная"><span className="brand-mark" /><span>sniproom</span></button>
      <nav className="header-nav" aria-label="Разделы">{nav}</nav>
    </header>
    <div className="workspace">
      <aside className="sidebar">

        <div className="sidebar-activity"><div className="sidebar-label">Недавние</div><div className="activity-sparkline" aria-label="Активность за неделю"><ResponsiveContainer width={76} height={28}><AreaChart data={activity}><Area type="monotone" dataKey="count" stroke="#58a6ff" fill="#58a6ff" fillOpacity={0.18} strokeWidth={2} isAnimationActive={false} /></AreaChart></ResponsiveContainer></div></div>
        <div className="recent-list">{pastes.slice(0, 6).map((paste) => <button key={paste.id} className="recent-item" onClick={() => { if (paste.id !== activePaste?.id) setDeleteToken(""); setShareUrl(""); setActivePaste(paste); setView("explore"); }}><span className="file-glyph">{paste.language.slice(0, 2)}</span><span className="recent-copy"><strong>{paste.title || "Без названия"}</strong><small>{paste.language} · {timeLabel(paste.createdAt)}</small></span></button>)}</div>
      </aside>
      <section className="main-panel">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div className="view-transition" key={view} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.16 }}>
        {view === "editor" && <>
          <div className="page-heading"><h1>Новый сниппет</h1></div>
          <form className="editor-card" onSubmit={formik.handleSubmit}>
            <div className="editor-toolbar"><span className="editor-file"><FiCode size={14} /> {formik.values.title.trim() || "untitled"}.{fileExtensions[formik.values.language] ?? "txt"}</span><div className="toolbar-right">{canFormat(formik.values.language) && <button className="format-button" type="button" disabled={formatting || formik.isSubmitting || !formik.values.content.trim()} onClick={() => void formatDraft()}>{formatting ? "Форматирую…" : "Форматировать"}</button>}<label className="select-label"><span className="sr-only">Язык</span><select name="language" value={formik.values.language} onChange={formik.handleChange}>{languages.map((item) => <option key={item}>{item}</option>)}</select></label></div></div>
            <div className="editor-meta"><label className="sr-only" htmlFor="paste-title">Название</label><input id="paste-title" name="title" maxLength={100} value={formik.values.title} onChange={formik.handleChange} placeholder="Название" /></div>
            <div className="code-area"><div className="line-rail" aria-hidden="true">{Array.from({ length: editorRows }, (_, i) => <span key={i}>{String(i + 1).padStart(2, "0")}</span>)}</div><div className="code-input"><pre ref={editorHighlight} aria-hidden="true"><SnippetCode content={formik.values.content} language={formik.values.language} /></pre><textarea rows={editorRows} wrap="off" onScroll={(event) => { if (editorHighlight.current) editorHighlight.current.scrollLeft = event.currentTarget.scrollLeft; }} aria-label="Текст сниппета" name="content" spellCheck={false} value={formik.values.content} onChange={formik.handleChange} onBlur={formik.handleBlur} placeholder="Вставить код…" /></div></div>
            {formik.submitCount > 0 && formik.errors.content && <p className="notice form-error" role="alert">{formik.errors.content}</p>}
            <div className="editor-footer"><div className="editor-options"><label><span>Доступ</span><select name="visibility" value={formik.values.visibility} onChange={formik.handleChange}><option value="public">Публичная</option><option value="unlisted">По ссылке</option></select></label><label><span>Срок</span><select name="expiry" value={formik.values.expiry} onChange={formik.handleChange}><option value="1h">1 час</option><option value="1d">1 день</option><option value="7d">7 дней</option><option value="30d">30 дней</option><option value="never">Не удалять</option></select></label></div><animated.button className="primary-button publish-button" type="submit" disabled={formik.isSubmitting} style={publishSpring}>{formik.isSubmitting ? "Сохраняю…" : "Опубликовать"}</animated.button></div>
          </form>
          {shareUrl && <div className="share-result"><code>{shareUrl}</code><Tooltip label="Копировать ссылку"><button className="copy-button" aria-label="Копировать ссылку" onClick={() => void copy(shareUrl, "Ссылка")}><FiClipboard size={15} /></button></Tooltip></div>}
          {shareUrl && deleteToken && <div className="delete-key-note"><span>Токен удаления: <code>{deleteToken}</code></span><Tooltip label="Копировать токен"><button aria-label="Копировать токен удаления" onClick={() => void copy(deleteToken, "Токен")}><FiClipboard size={14} /></button></Tooltip></div>}
          {notice && <p className="notice" role="status">{notice}</p>}
        </>}
        {view === "explore" && <>
          <div className="page-heading compact-heading"><h1>{activePaste ? activePaste.title || "Без названия" : "Общие"}</h1></div>
          {activePaste ? <article className="paste-view"><div className="paste-view-bar"><span className="language-chip">{activePaste.language}</span><div className="paste-actions"><Tooltip label="Копировать код"><button className="copy-button" aria-label="Копировать код" onClick={() => void copy(activePaste.content, "Код")}><FiClipboard size={15} /></button></Tooltip>{deleteToken && <Tooltip label="Удалить"><button className="icon-button danger-button" onClick={() => void deleteActivePaste()} aria-label="Удалить сниппет"><FiTrash2 size={16} /></button></Tooltip>}</div></div><pre><SnippetCode content={activePaste.content} language={activePaste.language} /></pre><div className="paste-view-foot"><span>{activePaste.id}</span><button onClick={() => { setActivePaste(null); setNotice(""); }}>Назад</button></div></article> : <><div className="search-row"><div className="search-box"><FiSearch size={17} /><input aria-label="Поиск сниппетов" placeholder="Поиск" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void loadPastes(query); }} /><button aria-label="Найти" onClick={() => void loadPastes(query)}><FiSearch size={16} /></button></div></div><div className="paste-grid">{pastes.map((paste) => <button className="paste-card" key={paste.id} onClick={() => { setDeleteToken(""); setShareUrl(""); setActivePaste(paste); }}><div className="paste-card-top"><span className="language-chip">{paste.language}</span><span>{timeLabel(paste.createdAt)}</span></div><strong>{paste.title || "Без названия"}</strong><code>{paste.content.slice(0, 170).replace(/\n/g, " ")}{paste.content.length > 170 ? "…" : ""}</code></button>)}</div>{pastes.length === 0 && <div className="empty-state"><strong>Пока пусто</strong><button className="primary-button" onClick={newPaste}>Создать</button></div>}</>}
          {notice && <p className="notice" role="status">{notice}</p>}
        </>}
        {view === "api" && <>
          <div className="page-heading compact-heading"><h1>API</h1></div>
          <div className="api-content"><div className="api-intro"><span className="method-pill">BASE URL</span><code>{typeof window !== "undefined" ? window.location.origin : "https://sniproom.chatgpt.site"}/api</code></div>
            <section className="api-block"><div><span className="method-pill method-get">GET</span><code>/pastes</code></div><p>?q=fetch&amp;limit=10</p><pre><code>curl &quot;{typeof window !== "undefined" ? window.location.origin : "https://sniproom.chatgpt.site"}/api/pastes?limit=10&quot;</code></pre></section>
            <section className="api-block"><div><span className="method-pill method-post">POST</span><code>/pastes</code></div><pre><code>{'curl -X POST ' + '"' + (typeof window !== "undefined" ? window.location.origin : "https://sniproom.chatgpt.site") + '/api/pastes" -H "Content-Type: application/json" -d \'{"title":"Пример","content":"console.log(1)","language":"javascript"}\''}</code></pre></section>
            <section className="api-block"><div><span className="method-pill method-get">GET</span><code>/pastes/:id</code></div></section>
            <section className="api-block"><div><span className="method-pill method-delete">DELETE</span><code>/pastes/:id</code></div><p>X-Delete-Token</p></section>
            <div className="api-limit"><FiShield size={16} /> 8 запросов/ч · 200 КБ</div>
          </div>
        </>}
          </motion.div>
        </AnimatePresence>
      </section>
    </div>
  </main>;
}
