import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Send,
  Sparkles,
  Settings,
  Trash2,
  Copy,
  Check,
  Eye,
  EyeOff,
  Square,
  Download,
  Maximize2,
  X,
  KeyRound,
  Database,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import {
  buildSenseiSystemInstruction,
  buildSuggestedPrompts,
  getInventoryContextSummary,
} from "../engine/chatContextBuilder.js";
import {
  CHAT_MODELS,
  loadChatSettings,
  probeChatBackend,
  saveChatSettings,
  sendChatMessage,
} from "../engine/chatClient.js";
import { celestiaSticker } from "./CelestiaDecor.jsx";

function historyStorageKey(profileId) {
  return `gensensei_chat_history_${profileId || "default"}`;
}

function loadHistory(profileId) {
  try {
    const raw = localStorage.getItem(historyStorageKey(profileId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-60) : [];
  } catch {
    return [];
  }
}

function saveHistory(profileId, messages) {
  try {
    localStorage.setItem(historyStorageKey(profileId), JSON.stringify(messages.slice(-60)));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Lightweight, XSS-safe Markdown renderer (pure React elements, no innerHTML).
 */
function renderInline(text, keyPrefix = "i") {
  const parts = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;
  let idx = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(<strong key={`${keyPrefix}-b-${idx}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code key={`${keyPrefix}-c-${idx}`} className="sensei-inline-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(<em key={`${keyPrefix}-e-${idx}`}>{token.slice(1, -1)}</em>);
    }
    lastIndex = regex.lastIndex;
    idx += 1;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

function MarkdownMessage({ text }) {
  const blocks = useMemo(() => {
    const lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Fenced code block
      if (line.trim().startsWith("```")) {
        const lang = line.trim().slice(3).trim();
        const codeLines = [];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i += 1;
        }
        i += 1;
        out.push({ type: "code", lang, text: codeLines.join("\n") });
        continue;
      }

      // Markdown table
      if (
        line.includes("|") &&
        i + 1 < lines.length &&
        /^\s*\|?[\s:-]+\|[\s|:-]+\s*$/.test(lines[i + 1])
      ) {
        const parseRow = (r) =>
          r
            .trim()
            .replace(/^\||\|$/g, "")
            .split("|")
            .map((c) => c.trim());
        const headers = parseRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
          rows.push(parseRow(lines[i]));
          i += 1;
        }
        out.push({ type: "table", headers, rows });
        continue;
      }

      // Heading
      const hMatch = line.match(/^(#{1,4})\s+(.*)$/);
      if (hMatch) {
        out.push({ type: "heading", level: hMatch[1].length, text: hMatch[2] });
        i += 1;
        continue;
      }

      // Unordered list
      if (/^\s*[-*•]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*[-*•]\s+/, ""));
          i += 1;
        }
        out.push({ type: "ul", items });
        continue;
      }

      // Ordered list
      if (/^\s*\d+[.)]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ""));
          i += 1;
        }
        out.push({ type: "ol", items });
        continue;
      }

      // Horizontal rule
      if (/^\s*---+\s*$/.test(line)) {
        out.push({ type: "hr" });
        i += 1;
        continue;
      }

      // Blank line
      if (!line.trim()) {
        i += 1;
        continue;
      }

      // Paragraph
      const pLines = [line];
      i += 1;
      while (
        i < lines.length &&
        lines[i].trim() &&
        !lines[i].trim().startsWith("```") &&
        !/^(#{1,4})\s+/.test(lines[i]) &&
        !/^\s*[-*•]\s+/.test(lines[i]) &&
        !/^\s*\d+[.)]\s+/.test(lines[i]) &&
        !/^\s*---+\s*$/.test(lines[i])
      ) {
        pLines.push(lines[i]);
        i += 1;
      }
      out.push({ type: "p", text: pLines.join("\n") });
    }
    return out;
  }, [text]);

  return (
    <div className="sensei-md">
      {blocks.map((b, idx) => {
        if (b.type === "heading") {
          const Tag = b.level <= 2 ? "h4" : "h5";
          return (
            <Tag key={idx} className="sensei-md-heading">
              {renderInline(b.text, `h${idx}`)}
            </Tag>
          );
        }
        if (b.type === "ul") {
          return (
            <ul key={idx} className="sensei-md-list">
              {b.items.map((it, j) => (
                <li key={j}>{renderInline(it, `ul${idx}-${j}`)}</li>
              ))}
            </ul>
          );
        }
        if (b.type === "ol") {
          return (
            <ol key={idx} className="sensei-md-list">
              {b.items.map((it, j) => (
                <li key={j}>{renderInline(it, `ol${idx}-${j}`)}</li>
              ))}
            </ol>
          );
        }
        if (b.type === "table") {
          return (
            <div key={idx} className="sensei-md-table-wrap">
              <table className="sensei-md-table">
                <thead>
                  <tr>
                    {b.headers.map((h, j) => (
                      <th key={j}>{renderInline(h, `th${idx}-${j}`)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((r, rIdx) => (
                    <tr key={rIdx}>
                      {r.map((cell, cIdx) => (
                        <td key={cIdx}>{renderInline(cell, `td${idx}-${rIdx}-${cIdx}`)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (b.type === "code") {
          return (
            <pre key={idx} className="sensei-md-code">
              <code>{b.text}</code>
            </pre>
          );
        }
        if (b.type === "hr") {
          return <hr key={idx} className="sensei-md-hr" />;
        }
        return (
          <p key={idx} className="sensei-md-p">
            {renderInline(b.text, `p${idx}`)}
          </p>
        );
      })}
    </div>
  );
}

export default function SenseiChatbot({
  mode = "page", // "page" | "drawer"
  gameData,
  userProfile,
  profileState,
  onOpenChar,
  onExpandToPage,
  onCloseDrawer,
}) {
  const activeProfileId = profileState?.activeId || "default";
  const activeProfileName =
    profileState?.profiles?.find((p) => p.id === activeProfileId)?.name || "Main Account";

  const [messages, setMessages] = useState(() => loadHistory(activeProfileId));
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState(() => loadChatSettings());
  const [showSettings, setShowSettings] = useState(false);
  const [showContext, setShowContext] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [backendStatus, setBackendStatus] = useState({
    checked: false,
    available: true,
    configured: false,
    provider: "none",
    model: "gemini-helium",
  });

  const abortRef = useRef(null);
  const endRef = useRef(null);
  const textareaRef = useRef(null);

  // Sync messages when user switches profiles
  useEffect(() => {
    setMessages(loadHistory(activeProfileId));
    setError("");
  }, [activeProfileId]);

  useEffect(() => {
    saveHistory(activeProfileId, messages);
  }, [activeProfileId, messages]);

  useEffect(() => {
    saveChatSettings(settings);
  }, [settings]);

  useEffect(() => {
    let alive = true;
    probeChatBackend().then((st) => {
      if (!alive) return;
      setBackendStatus({ checked: true, ...st });
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  const summary = useMemo(
    () => getInventoryContextSummary({ userProfile, gameData }),
    [userProfile, gameData]
  );

  const suggestedPrompts = useMemo(
    () => buildSuggestedPrompts({ userProfile, gameData }),
    [userProfile, gameData]
  );

  const previewContext = useMemo(() => {
    if (!showContext) return "";
    const recentUserText = messages
      .filter((m) => m.role === "user")
      .slice(-2)
      .map((m) => m.text)
      .join(" ");
    return buildSenseiSystemInstruction({
      userProfile,
      gameData,
      profileName: activeProfileName,
      queryText: `${recentUserText} ${input}`.trim(),
      options: {
        includeSubstats: settings.includeSubstats,
        includeSpareGear: settings.includeSpareGear,
        includeMaterials: settings.includeMaterials,
        includeGameRefs: settings.includeGameRefs,
        respectBlacklist: settings.respectBlacklist,
      },
    });
  }, [showContext, userProfile, gameData, activeProfileName, messages, input, settings]);

  const hasReadyKey = backendStatus.configured || Boolean(settings.apiKey.trim());

  const handleRecheckBackend = async () => {
    const st = await probeChatBackend();
    setBackendStatus({ checked: true, ...st });
  };

  const handleSend = async (overrideText = null) => {
    const text = String(overrideText ?? input).trim();
    if (!text || sending) return;
    setError("");

    if (!hasReadyKey) {
      setShowSettings(true);
      setError(
        "Connect Gemini first: set GEMINI_API_KEY on the server or paste your own free Google AI Studio key below."
      );
      return;
    }

    const userMsg = {
      id: `u_${Date.now()}`,
      role: "user",
      text,
      ts: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setSending(true);

    // Build fresh inventory + query-aware reference context every turn so roster edits apply instantly
    const queryWindow = nextHistory
      .slice(-4)
      .map((m) => m.text)
      .join(" ");
    const systemInstruction = buildSenseiSystemInstruction({
      userProfile,
      gameData,
      profileName: activeProfileName,
      queryText: queryWindow,
      options: {
        includeSubstats: settings.includeSubstats,
        includeSpareGear: settings.includeSpareGear,
        includeMaterials: settings.includeMaterials,
        includeGameRefs: settings.includeGameRefs,
        respectBlacklist: settings.respectBlacklist,
      },
    });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await sendChatMessage({
        messages: nextHistory,
        systemInstruction,
        model: settings.model || backendStatus.model || "gemini-helium",
        apiKey: settings.apiKey,
        preferOwnKey: Boolean(settings.apiKey.trim() && !backendStatus.configured),
        backendAvailable: backendStatus.available,
        signal: controller.signal,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "assistant",
          text: res.reply,
          model: res.model,
          fallbackFrom: res.fallbackFrom || null,
          keySource: res.keySource,
          ts: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      if (err?.name === "AbortError") {
        setError("Generation stopped.");
      } else {
        setError(err?.message || "Failed to reach Gemini.");
      }
    } finally {
      abortRef.current = null;
      setSending(false);
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleCopy = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1400);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleExportMd = () => {
    if (!messages.length) return;
    const body = [
      `# GenSensei AI Chat — ${activeProfileName}`,
      `_Exported ${new Date().toLocaleString()}_`,
      "",
      ...messages.map((m) => `### ${m.role === "assistant" ? "GenSensei" : "You"}\n\n${m.text}\n`),
    ].join("\n");
    const blob = new Blob([body], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gensensei_chat_${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClear = () => {
    if (sending) abortRef.current?.abort();
    setMessages([]);
    setError("");
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const ownedPreviewChars = useMemo(() => {
    return Object.entries(userProfile?.ownedCharacters || {})
      .filter(([, e]) => e?.owned)
      .slice(0, 8)
      .map(([cid]) => gameData?.characters?.[cid])
      .filter(Boolean);
  }, [userProfile, gameData]);

  const statusLabel = backendStatus.configured
    ? `Server Ready (${backendStatus.model})`
    : settings.apiKey.trim()
    ? `Your API Key (${settings.model})`
    : "Setup Required";

  return (
    <div className={`sensei-chat-root ${mode === "drawer" ? "is-drawer" : "is-page"}`}>
      {/* Header */}
      <div className={mode === "drawer" ? "sensei-drawer-header" : "page-header"} style={mode === "page" ? { marginBottom: 14 } : undefined}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <img
            src={celestiaSticker}
            alt="GenSensei AI"
            style={{ width: mode === "drawer" ? 32 : 42, height: mode === "drawer" ? 32 : 42, borderRadius: 10, objectFit: "cover", border: "1px solid var(--border-gold)", flexShrink: 0 }}
          />
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: mode === "drawer" ? 15.5 : 22, fontFamily: "Cinzel, Georgia, serif", color: "var(--gold)", lineHeight: 1.15 }}>
              AI Sensei Chat
            </h2>
            <div className="muted" style={{ fontSize: mode === "drawer" ? 11.5 : 13, marginTop: 2 }}>
              Powered by Gemini · Sees every character, build &amp; inventory item in <strong>{activeProfileName}</strong>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span
            className={`badge ${hasReadyKey ? "badge-ready" : "badge-underbuilt"}`}
            style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 4 }}
            title="Gemini API connection status"
          >
            {hasReadyKey ? <CheckCircle2 size={11} /> : <AlertCircle size={11} />}
            {statusLabel}
          </span>
          <button
            type="button"
            className={`btn btn-sm ${showContext ? "btn-primary" : ""}`}
            onClick={() => {
              setShowContext((v) => !v);
              setShowSettings(false);
            }}
            title="Inspect the exact roster and inventory context sent to Gemini"
          >
            <Database size={13} /> {mode === "page" && "Context"}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${showSettings ? "btn-primary" : ""}`}
            onClick={() => {
              setShowSettings((v) => !v);
              setShowContext(false);
            }}
            title="Configure Gemini model, context toggles, or API key"
          >
            <Settings size={13} /> {mode === "page" && "Settings"}
          </button>
          {messages.length > 0 && mode === "page" && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleExportMd}
              title="Download conversation as Markdown"
            >
              <Download size={13} /> Export
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              className="btn btn-sm danger-btn"
              onClick={handleClear}
              title="Clear chat history for this profile"
            >
              <Trash2 size={13} /> {mode === "page" && "Clear"}
            </button>
          )}
          {mode === "drawer" && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onExpandToPage}
                title="Open full AI Sensei Chat tab"
              >
                <Maximize2 size={13} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onCloseDrawer}
                title="Close chat drawer"
              >
                <X size={13} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Inventory Context Strip */}
      <div className="sensei-context-strip">
        <span className="sensei-ctx-pill"><strong>{summary.ownedCharacters}</strong> chars</span>
        <span className="sensei-ctx-pill"><strong>{summary.equippedArtifacts}</strong> equipped arts</span>
        <span className="sensei-ctx-pill"><strong>{summary.spareWeapons}</strong> spare weapons</span>
        <span className="sensei-ctx-pill"><strong>{summary.spareArtifacts}</strong> spare arts</span>
        {summary.materialsCount > 0 && (
          <span className="sensei-ctx-pill"><strong>{summary.materialsCount}</strong> mats</span>
        )}
        <span className="sensei-ctx-pill"><strong>{summary.wlCount}</strong> WL · <strong>{summary.wishCount}</strong> Wish · <strong>{summary.blCount}</strong> BL</span>
        {mode === "page" && ownedPreviewChars.length > 0 && onOpenChar && (
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
            {ownedPreviewChars.map((ch) => (
              <button
                key={ch.id}
                type="button"
                className="sensei-char-chip"
                onClick={() => onOpenChar(ch, "mybuild")}
                title={`Inspect ${ch.name}'s build`}
              >
                <img src={ch.portraitUrl || ch.game8IconUrl} alt="" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Settings Drawer */}
      {showSettings && (
        <div className="card sensei-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 8, flexWrap: "wrap" }}>
            <strong style={{ color: "var(--gold)", display: "flex", alignItems: "center", gap: 6, fontSize: 13.5 }}>
              <KeyRound size={14} /> Gemini Connection &amp; Context Settings
            </strong>
            <button type="button" className="btn btn-sm" onClick={handleRecheckBackend}>
              <RefreshCw size={11} /> Re-check Server
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: mode === "drawer" ? "1fr" : "1fr 1fr", gap: 12 }}>
            <div className="field">
              <label>Model</label>
              <select
                className="select"
                value={settings.model}
                onChange={(e) => setSettings((s) => ({ ...s, model: e.target.value }))}
              >
                {CHAT_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} — {m.desc}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>
                Personal Gemini API Key {backendStatus.configured ? "(Optional override)" : "(Required unless server key is set)"}
              </label>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="input"
                  type={showKey ? "text" : "password"}
                  placeholder="AIza... (stored only in this browser)"
                  value={settings.apiKey}
                  onChange={(e) => setSettings((s) => ({ ...s, apiKey: e.target.value }))}
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowKey((v) => !v)}
                  title={showKey ? "Hide API key" : "Show API key"}
                >
                  {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </div>
              <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
                {backendStatus.configured
                  ? "This host already has GEMINI_API_KEY configured server-side. Leave blank to use it."
                  : "Get a free key at aistudio.google.com. For public deployments, set GEMINI_API_KEY as a server environment variable instead."}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)", fontSize: 12.5 }}>
            {[
              ["includeSubstats", "Include artifact substats"],
              ["includeSpareGear", "Include spare weapons & artifacts"],
              ["includeMaterials", "Include material inventory"],
              ["includeGameRefs", "Auto-inject game DB build/boss refs"],
              ["respectBlacklist", "Respect Blacklist"],
            ].map(([key, label]) => (
              <label key={key} style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={Boolean(settings[key])}
                  onChange={(e) => setSettings((s) => ({ ...s, [key]: e.target.checked }))}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Inspect Context Drawer */}
      {showContext && (
        <div className="card sensei-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <strong style={{ color: "var(--gold)", fontSize: 13.5 }}>
              Live Context Sent to Gemini ({previewContext.length.toLocaleString()} chars · ~{Math.ceil(previewContext.length / 4).toLocaleString()} tokens)
            </strong>
            <button type="button" className="btn btn-sm" onClick={() => setShowContext(false)}>Close</button>
          </div>
          <pre className="sensei-context-pre">{previewContext}</pre>
        </div>
      )}

      {/* Chat Messages Area */}
      <div className="sensei-messages card">
        {messages.length === 0 ? (
          <div className="sensei-empty">
            <img src={celestiaSticker} alt="" style={{ width: 62, height: 62, borderRadius: 16, objectFit: "cover", border: "1px solid var(--border-gold)", marginBottom: 10 }} />
            <h3 style={{ margin: "0 0 6px", color: "var(--gold)" }}>Ask GenSensei About Your Account</h3>
            <p className="muted" style={{ maxWidth: 520, margin: "0 auto 16px", fontSize: 13.5 }}>
              I have live context of your {summary.ownedCharacters} owned characters, equipped gear, builds, spare inventory, lists, and pull budget. Every edit you make updates my advice immediately.
            </p>
            <div className="sensei-prompts-grid">
              {suggestedPrompts.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="sensei-prompt-btn"
                  onClick={() => handleSend(p)}
                  disabled={sending}
                >
                  <Sparkles size={13} style={{ color: "var(--gold)", flexShrink: 0 }} />
                  <span>{p}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="sensei-thread">
            {messages.map((m) => (
              <div key={m.id} className={`sensei-msg ${m.role === "user" ? "is-user" : "is-assistant"}`}>
                <div className="sensei-msg-meta">
                  <strong>{m.role === "user" ? "You" : "GenSensei"}</strong>
                  {m.model && (
                    <span className="muted" style={{ fontSize: 10.5 }}>
                      {m.model}
                      {m.fallbackFrom ? ` (fallback from ${m.fallbackFrom})` : ""}
                    </span>
                  )}
                  {m.role === "assistant" && (
                    <button
                      type="button"
                      className="sensei-copy-btn"
                      onClick={() => handleCopy(m.id, m.text)}
                      title="Copy reply"
                    >
                      {copiedId === m.id ? <Check size={11} /> : <Copy size={11} />}
                    </button>
                  )}
                </div>
                <div className="sensei-msg-bubble">
                  {m.role === "assistant" ? <MarkdownMessage text={m.text} /> : <div className="sensei-user-text">{m.text}</div>}
                </div>
              </div>
            ))}
            {sending && (
              <div className="sensei-msg is-assistant">
                <div className="sensei-msg-meta">
                  <strong>GenSensei</strong>
                  <span className="muted" style={{ fontSize: 10.5 }}>Analyzing your inventory...</span>
                </div>
                <div className="sensei-msg-bubble sensei-typing">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* Error Banner */}
      {error && (
        <div className="sensei-error">
          <AlertCircle size={14} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {/* Composer */}
      <form
        className="sensei-composer card"
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
      >
        <textarea
          ref={textareaRef}
          className="sensei-textarea"
          rows={mode === "drawer" ? 2 : 2}
          placeholder="Ask about builds, Abyss teams, spare artifact swaps, upgrades, or pull advice..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={sending}
        />
        <div className="sensei-composer-actions">
          <span className="muted" style={{ fontSize: 11 }}>
            Enter to send · Shift+Enter for new line
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            {sending ? (
              <button type="button" className="btn btn-sm danger-btn" onClick={handleStop}>
                <Square size={12} /> Stop
              </button>
            ) : (
              <button type="submit" className="btn btn-sm btn-primary" disabled={!input.trim()}>
                <Send size={12} /> Send
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
