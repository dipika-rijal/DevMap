import { useState } from "react";
import { SendIcon } from "../icons";
import type { AnalysisState, ChatMessage, ModuleId } from "../types";

export function ChatPanel({
  analysis,
  projectName,
  contextModule,
  messages,
  onAsk,
  onClear,
  onOpenModule,
  onOpenFile,
  onHide,
  standalone = false,
}: {
  analysis: AnalysisState;
  projectName: string;
  contextModule?: ModuleId;
  messages: ChatMessage[];
  onAsk: (question: string) => void;
  onClear: () => void;
  onOpenModule: (id: ModuleId) => void;
  onOpenFile: (path: string) => void;
  onHide?: () => void;
  standalone?: boolean;
}) {
  const [input, setInput] = useState("");
  const activeMod = contextModule && analysis.moduleData[contextModule] ? contextModule : analysis.moduleIds[0];

  const suggestions = activeMod
    ? [
        "Where does the app start?",
        `What depends on ${activeMod}?`,
        `What could break if I change ${activeMod}?`,
      ]
    : ["Where does the app start?", "Which modules look unused?", "Are there circular dependencies?"];

  const submit = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onAsk(trimmed);
    setInput("");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      {!standalone && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 16px",
            borderBottom: "1px solid var(--line)",
            flexShrink: 0,
          }}
        >
          <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 14.5 }}>
            Ask AI
          </span>
          {onHide && (
            <button
              onClick={onHide}
              style={{ fontSize: 13, color: "var(--muted)" }}
              aria-label="Hide Ask AI panel"
            >
              Hide
            </button>
          )}
        </div>
      )}

      <div style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
        {messages.length === 0 ? (
          <div>
            <p style={{ fontWeight: 600, margin: "0 0 4px" }}>Ask about {projectName}</p>
            <p style={{ color: "var(--muted)", fontSize: 13.5, margin: 0 }}>
              I answer from the map, so every structural answer is measured from the code, not guessed.
            </p>
          </div>
        ) : (
          messages.map((msg) =>
            msg.role === "user" ? (
              <div
                key={msg.id}
                style={{
                  alignSelf: "flex-end",
                  background: "var(--ink)",
                  color: "var(--paper)",
                  padding: "8px 14px",
                  borderRadius: 12,
                  maxWidth: "85%",
                  fontSize: 14,
                }}
              >
                {msg.text}
              </div>
            ) : (
              <div
                key={msg.id}
                className={msg.tone === "ai" ? "rule-ai" : "rule-fact"}
                style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "flex-start" }}
              >
                <p style={{ margin: 0, fontSize: 14 }}>{msg.text}</p>
                {msg.pills && msg.pills.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {msg.pills.map((p) => (
                      <button
                        key={`${p.kind}-${p.value}`}
                        className="pill-btn"
                        onClick={() => (p.kind === "module" ? onOpenModule(p.value) : onOpenFile(p.value))}
                      >
                        <span className="mono" style={{ fontSize: 12 }}>{p.label}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  {msg.tag && (
                    <span className={`pill ${msg.tone === "ai" ? "pill-ai" : "pill-fact"}`}>
                      {msg.tag}
                    </span>
                  )}
                  {msg.validation && msg.validation.summary.total > 0 && (
                    <span
                      className={`pill ${msg.validation.summary.status === "contradicted" ? "pill-ai" : "pill-fact"}`}
                      title={msg.validation.claims.map((c) => `${c.status}: ${c.evidence}`).join("\n")}
                    >
                      {msg.validation.summary.status} ({msg.validation.summary.supported}/{msg.validation.summary.total} supported
                      {msg.validation.summary.contradicted > 0 ? `, ${msg.validation.summary.contradicted} contradicted` : ""})
                    </span>
                  )}
                </div>
              </div>
            ),
          )
        )}
      </div>

      <div style={{ padding: "12px 16px", borderTop: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: 10, flexShrink: 0 }}>
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }}>
          {suggestions.map((s) => (
            <button key={s} className="pill-btn" style={{ flexShrink: 0 }} onClick={() => submit(s)}>
              {s}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(input);
          }}
          style={{ display: "flex", gap: 8, alignItems: "flex-end" }}
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit(input);
              }
            }}
            placeholder={activeMod ? `Ask about ${activeMod}...` : "Ask a structural question..."}
            aria-label="Ask a structural question"
            rows={2}
            style={{
              flex: 1,
              resize: "none",
              border: "1px solid var(--line)",
              borderRadius: 8,
              padding: "8px 10px",
              background: "var(--paper)",
              fontSize: 13.5,
            }}
          />
          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: 38, height: 38, padding: 0 }}
            aria-label="Send question"
            disabled={!input.trim()}
          >
            <SendIcon />
          </button>
        </form>
        {messages.length > 0 && (
          <button
            onClick={onClear}
            style={{
              alignSelf: "flex-start",
              fontSize: 12.5,
              color: "var(--muted)",
              textDecoration: "underline",
            }}
          >
            Clear conversation
          </button>
        )}
      </div>
    </div>
  );
}
