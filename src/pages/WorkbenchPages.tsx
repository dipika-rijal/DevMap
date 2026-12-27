import { useEffect, useMemo, useState } from "react";
import { LOCAL_MODELS, SKIPPED_FOLDERS } from "../analysis";
import { ChatPanel } from "../components/ChatPanel";
import type { UpdaterStatus } from "../vite-env";
import type {
  AnalysisState,
  ChatMessage,
  CodeSize,
  ModuleId,
  ModuleSummaryEntry,
  RecentProject,
  SettingsState,
  ThemeMode,
} from "../types";

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* 7. Links */
export function LinksPage({
  analysis,
  onOpenModule,
}: {
  analysis: AnalysisState;
  onOpenModule: (id: ModuleId) => void;
}) {
  const [filter, setFilter] = useState("");
  const [sortBy, setSortBy] = useState<"module" | "imports" | "usedBy">("module");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const toggleSort = (col: "module" | "imports" | "usedBy") => {
    if (sortBy === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortBy(col);
      setSortDir(col === "module" ? "asc" : "desc");
    }
  };

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = analysis.moduleIds
      .map((id) => analysis.moduleData[id])
      .filter(
        (m) =>
          !q ||
          m.id.toLowerCase().includes(q) ||
          m.imports.some((i) => i.toLowerCase().includes(q)) ||
          m.usedBy.some((u) => u.toLowerCase().includes(q)),
      );

    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === "module") cmp = a.id.localeCompare(b.id);
      else if (sortBy === "imports") cmp = a.imports.length - b.imports.length;
      else cmp = a.usedBy.length - b.usedBy.length;
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [analysis, filter, sortBy, sortDir]);

  const sortMark = (col: "module" | "imports" | "usedBy") =>
    sortBy === col ? (sortDir === "asc" ? " ↑" : " ↓") : "";

  return (
    <div className="page-container" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div>
        <h1>Links</h1>
        <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>
          Every module and its direct import connections, measured from the code.
        </p>
      </div>

      <input
        className="input"
        style={{ maxWidth: 340 }}
        placeholder="Filter modules or links..."
        aria-label="Filter modules or links"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />

      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>
                <button onClick={() => toggleSort("module")} style={{ fontWeight: 600 }}>
                  Module{sortMark("module")}
                </button>
              </th>
              <th>
                <button onClick={() => toggleSort("imports")} style={{ fontWeight: 600 }}>
                  Imports{sortMark("imports")}
                </button>
              </th>
              <th>
                <button onClick={() => toggleSort("usedBy")} style={{ fontWeight: 600 }}>
                  Used by{sortMark("usedBy")}
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td>
                  <button
                    style={{ fontWeight: 600, color: "var(--fact)" }}
                    onClick={() => onOpenModule(m.id)}
                  >
                    {m.id}
                  </button>
                </td>
                <td>
                  {m.imports.length === 0 ? (
                    <span style={{ color: "var(--muted)" }}>None</span>
                  ) : (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {m.imports.map((imp) => (
                        <button key={imp} className="pill-btn" onClick={() => onOpenModule(imp)}>
                          {imp}
                        </button>
                      ))}
                    </div>
                  )}
                </td>
                <td>
                  {m.usedBy.length === 0 ? (
                    <span style={{ color: "var(--muted)" }}>None</span>
                  ) : (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {m.usedBy.map((u) => (
                        <button key={u} className="pill-btn" onClick={() => onOpenModule(u)}>
                          {u}
                        </button>
                      ))}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* 8. Symbols */
export function SymbolsPage({
  analysis,
  onOpenFile,
}: {
  analysis: AnalysisState;
  onOpenFile: (path: string) => void;
}) {
  const [tab, setTab] = useState<"all" | "function" | "class">("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return analysis.symbols.filter((s) => {
      if (tab !== "all" && s.kind !== tab) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.file.toLowerCase().includes(q);
    });
  }, [analysis.symbols, tab, query]);

  return (
    <div className="page-container" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div>
        <h1>Functions and classes</h1>
        <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>
          {analysis.totalFunctions} functions and {analysis.totalClasses} classes across the project.
        </p>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", gap: 8 }}>
          {(
            [
              ["all", "All"],
              ["function", "Functions"],
              ["class", "Classes"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              className={`pill-btn ${tab === key ? "active" : ""}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <input
          className="input"
          style={{ width: 280 }}
          placeholder="Search symbol or file..."
          aria-label="Search symbol or file"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Kind</th>
              <th>File</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={3} style={{ color: "var(--muted)" }}>
                  No matching symbols.
                </td>
              </tr>
            ) : (
              filtered.map((s, idx) => (
                <tr key={`${s.file}-${s.kind}-${s.name}-${idx}`}>
                  <td className="mono" style={{ fontWeight: 500 }}>
                    {s.name}
                  </td>
                  <td>
                    <span className="pill">{s.kind}</span>
                  </td>
                  <td>
                    <button
                      className="mono"
                      style={{ color: "var(--fact)", textDecoration: "underline", textAlign: "left" }}
                      onClick={() => onOpenFile(s.file)}
                    >
                      {s.file}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* 9. Health */
export function HealthPage({ analysis }: { analysis: AnalysisState }) {
  const entries = [...analysis.entryModules].sort();
  const topUsed = [...analysis.moduleIds]
    .map((id) => analysis.moduleData[id])
    .filter((m) => m.usedBy.length > 0)
    .sort((a, b) => b.usedBy.length - a.usedBy.length || a.id.localeCompare(b.id))
    .slice(0, 3);
  const largest = [...analysis.moduleIds]
    .map((id) => analysis.moduleData[id])
    .sort((a, b) => b.lineCount - a.lineCount || a.id.localeCompare(b.id))
    .slice(0, 3);

  return (
    <div className="page-container" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div>
        <h1>Project health</h1>
        <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>
          Things worth a look before you change anything. All measured from the code.
        </p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <h2>Entry points</h2>
          {entries.length === 0 ? (
            <div className="rule-fact" style={{ fontSize: 14 }}>
              No <span className="mono">__main__</span> blocks detected.
            </div>
          ) : (
            entries.map((id) => {
              const files = analysis.moduleData[id].entryFiles;
              return (
                <div className="rule-fact" key={id} style={{ fontSize: 14.5 }}>
                  <strong>{id}</strong> contains {files.join(", ") || "an entry point"}.
                </div>
              );
            })
          )}
        </section>

        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <h2>Possibly unused</h2>
          {analysis.possiblyUnused.length === 0 ? (
            <div className="rule-fact" style={{ fontSize: 14.5 }}>
              Every non-entry module is imported somewhere.
            </div>
          ) : (
            <>
              {analysis.possiblyUnused.map((id) => (
                <div className="rule-bad" key={id} style={{ fontSize: 14.5, color: "var(--bad)" }}>
                  <strong>{id}</strong> isn&apos;t imported and doesn&apos;t start the app.
                </div>
              ))}
              <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
                Dynamic imports aren&apos;t detected, so check before deleting.
              </p>
            </>
          )}
        </section>

        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <h2>Circular dependencies</h2>
          {analysis.sccs.length === 0 ? (
            <div className="rule-fact" style={{ fontSize: 14.5 }}>
              None found between modules.
            </div>
          ) : (
            analysis.sccs.map((group, idx) => (
              <div className="rule-bad" key={idx} style={{ fontSize: 14.5, color: "var(--bad)" }}>
                Cycle between: <strong>{group.join(", ")}</strong>
              </div>
            ))
          )}
        </section>

        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <h2>Where changes ripple most</h2>
          {topUsed.length === 0 ? (
            <div className="rule-fact" style={{ fontSize: 14 }}>No cross-module imports found.</div>
          ) : (
            topUsed.map((m) => (
              <div className="rule-fact" key={m.id} style={{ fontSize: 14.5 }}>
                <strong>{m.id}</strong> is used by {m.usedBy.length}{" "}
                {m.usedBy.length === 1 ? "module" : "modules"}.
              </div>
            ))
          )}

          <h3 style={{ marginTop: 4 }}>Largest modules</h3>
          {largest.map((m) => (
            <div className="rule-fact" key={m.id} style={{ fontSize: 14.5 }}>
              <strong>{m.id}</strong>, {m.lineCount} lines.
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

/* 10. Summaries */
function SummaryText({ text }: { text: string }) {
  return (
    <div style={{ marginTop: 12, fontSize: 13.5, lineHeight: 1.55 }}>
      {text.split("\n").map((line, index) => {
        const trimmed = line.trim();
        const heading = trimmed.replace(/^#+\s*|\*\*/g, "").replace(/:$/, "");
        if (!trimmed) return null;
        if (/^(Files|Connections|Module overview|Flow|Per file)$/i.test(heading)) {
          return <div key={index} style={{ fontWeight: 700, margin: "10px 0 4px" }}>{heading}</div>;
        }
        return <div key={index} style={{ marginBottom: 4, overflowWrap: "anywhere" }}>{trimmed.replace(/^[-*]\s+/, "• ")}</div>;
      })}
    </div>
  );
}

export function SummariesPage({
  analysis,
  model,
  summaries,
  generating,
  onGenerateAll,
  onGenerateOne,
  onOpenModule,
}: {
  analysis: AnalysisState;
  model: string;
  summaries: Record<ModuleId, ModuleSummaryEntry>;
  generating: boolean;
  onGenerateAll: () => void;
  onGenerateOne: (moduleId: ModuleId) => void;
  onOpenModule: (id: ModuleId) => void;
}) {
  const total = analysis.moduleIds.length;
  const doneCount = analysis.moduleIds.filter((id) => summaries[id]?.status === "done").length;

  return (
    <div className="page-container" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1>Summaries</h1>
          <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>
            Plain-language explanations generated locally with <span className="mono">{model}</span> and verified against the static map.
          </p>
        </div>
        <button
          className="btn btn-primary"
          disabled={generating || total === 0}
          onClick={onGenerateAll}
        >
          {generating
            ? `Generating (${doneCount}/${total})...`
            : doneCount > 0
              ? "Regenerate summaries"
              : "Generate summaries"}
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}>
        <section className="card">
          <div className="rule-fact">
            <div style={{ fontWeight: 700, fontSize: 14.5 }}>1. Static analysis done</div>
            <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "var(--muted)" }}>
              {total} modules and {analysis.graphEdges.length} links measured.
            </p>
          </div>
        </section>
        <section className="card">
          <div className="rule-ai">
            <div style={{ fontWeight: 700, fontSize: 14.5 }}>
              {generating
                ? `2. Generating with ${model}...`
                : doneCount > 0
                  ? `2. ${doneCount} of ${total} summaries ready`
                  : `2. Ready for ${model}`}
            </div>
            <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "var(--muted)" }}>
              {doneCount > 0
                ? "Generated locally with graph-grounded fallback if Ollama is offline."
                : "Click Generate summaries to explain each module."}
            </p>
          </div>
        </section>
        <section className="card">
          <div className="rule-fact">
            <div style={{ fontWeight: 700, fontSize: 14.5 }}>3. Check against the map</div>
            <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "var(--muted)" }}>
              Every AI claim is cross-checked against symbols and imports before display.
            </p>
          </div>
        </section>
      </div>

      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Module</th>
              <th>Files</th>
              <th>Summary &amp; status</th>
              <th style={{ width: 140 }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {analysis.moduleIds.map((id) => {
              const entry = summaries[id];
              const isRunning = entry?.status === "generating";
              return (
                <tr key={id}>
                  <td style={{ fontWeight: 600, verticalAlign: "top" }}>
                    <button
                      className="btn btn-ghost btn-sm"
                      style={{ padding: "2px 6px", fontWeight: 600 }}
                      onClick={() => onOpenModule(id)}
                    >
                      {id}
                    </button>
                  </td>
                  <td style={{ verticalAlign: "top" }}>{analysis.moduleData[id].files.length}</td>
                  <td style={{ verticalAlign: "top" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      {isRunning ? (
                        <span className="pill pill-ai">Generating...</span>
                      ) : entry?.status === "done" ? (
                        <span className={`pill ${entry.tone === "fact" ? "pill-fact" : "pill-ai"}`}>
                          {entry.tag || "Generated"}
                        </span>
                      ) : entry?.status === "error" ? (
                        <span className="pill pill-warn">Error</span>
                      ) : (
                        <span className="pill pill-ai">AI · not generated yet</span>
                      )}
                      {entry?.validation && entry.validation.summary.total > 0 && (
                        <span className="pill pill-fact">
                          {entry.validation.summary.supported}/{entry.validation.summary.total} claims verified
                        </span>
                      )}
                    </div>
                    {entry?.text && <SummaryText text={entry.text} />}
                    {entry?.error && (
                      <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "var(--bad)" }}>
                        {entry.error}
                      </p>
                    )}
                  </td>
                  <td style={{ verticalAlign: "top" }}>
                    <button
                      className="btn btn-ghost btn-sm"
                      disabled={generating || isRunning}
                      onClick={() => onGenerateOne(id)}
                    >
                      {isRunning ? "Running..." : entry?.status === "done" ? "Regenerate" : "Generate"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* 11. Ask AI Page */
export function AskAiPage({
  analysis,
  projectName,
  contextModule,
  messages,
  onAsk,
  onClear,
  onOpenModule,
  onOpenFile,
}: {
  analysis: AnalysisState;
  projectName: string;
  contextModule?: ModuleId;
  messages: ChatMessage[];
  onAsk: (question: string) => void;
  onClear: () => void;
  onOpenModule: (id: ModuleId) => void;
  onOpenFile: (path: string) => void;
}) {
  return (
    <div className="page-container" style={{ maxWidth: 780, height: "100%", display: "flex", flexDirection: "column", gap: 16 }}>
      <div>
        <h1>Ask AI</h1>
        <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>
          Structural questions are answered directly from the code map.
        </p>
      </div>
      <div className="card" style={{ flex: 1, minHeight: 420, padding: 0, overflow: "hidden" }}>
        <ChatPanel
          analysis={analysis}
          projectName={projectName}
          contextModule={contextModule}
          messages={messages}
          onAsk={onAsk}
          onClear={onClear}
          onOpenModule={onOpenModule}
          onOpenFile={onOpenFile}
          standalone
        />
      </div>
    </div>
  );
}

/* 12. Export */
export function ExportPage({
  projectName,
  analysis,
}: {
  projectName: string;
  analysis: AnalysisState;
}) {
  const safeName = projectName.toLowerCase().replace(/[^a-z0-9_-]+/g, "-") || "devmap";

  const exportMarkdown = () => {
    const lines: string[] = [
      `# ${projectName} — DevMap Report`,
      "",
      `- Modules: ${analysis.moduleIds.length}`,
      `- Files: ${analysis.totalFiles}`,
      `- Links: ${analysis.graphEdges.length}`,
      `- Functions & classes: ${analysis.totalFunctions + analysis.totalClasses}`,
      "",
      "## Modules",
      "",
      ...analysis.moduleIds.map((id) => {
        const m = analysis.moduleData[id];
        return `- **${id}** (${m.files.length} files, ${m.lineCount} lines) — imports: ${m.imports.join(", ") || "none"}; used by: ${m.usedBy.join(", ") || "none"}`;
      }),
      "",
      "## Dependency diagram",
      "",
      "```mermaid",
      "flowchart LR",
      ...analysis.moduleIds.map((id) => `  ${id.replace(/[^a-zA-Z0-9_]/g, "_")}["${id}"]`),
      ...analysis.graphEdges.map(
        (e) =>
          `  ${e.from.replace(/[^a-zA-Z0-9_]/g, "_")} --> ${e.to.replace(/[^a-zA-Z0-9_]/g, "_")}`,
      ),
      "```",
    ];
    downloadBlob(`${safeName}-report.md`, lines.join("\n"), "text/markdown;charset=utf-8");
  };

  const exportSvg = () => {
    const BOX_W = 156;
    const BOX_H = 60;
    const edges = analysis.graphEdges
      .map((e) => {
        const f = analysis.layoutPositions[e.from];
        const t = analysis.layoutPositions[e.to];
        if (!f || !t) return "";
        return `<line x1="${f.x + BOX_W}" y1="${f.y + BOX_H / 2}" x2="${t.x}" y2="${t.y + BOX_H / 2}" stroke="#56646F" stroke-width="1.5" />`;
      })
      .join("\n  ");

    const nodes = analysis.moduleIds
      .map((id) => {
        const p = analysis.layoutPositions[id];
        const m = analysis.moduleData[id];
        const stroke = m.isEntry ? "#0E7C74" : "#D5DCE1";
        const sw = m.isEntry ? 2.5 : 1.25;
        return `<g transform="translate(${p.x},${p.y})">
    <rect width="${BOX_W}" height="${BOX_H}" rx="9" fill="#FFFFFF" stroke="${stroke}" stroke-width="${sw}" />
    <text x="14" y="26" font-family="sans-serif" font-size="13.5" font-weight="600" fill="#15212B">${id}</text>
    <text x="14" y="44" font-family="sans-serif" font-size="11.5" fill="#56646F">${m.files.length} files</text>
  </g>`;
      })
      .join("\n  ");

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${analysis.layoutWidth}" height="${analysis.layoutHeight}" viewBox="0 0 ${analysis.layoutWidth} ${analysis.layoutHeight}">
  <rect width="100%" height="100%" fill="#EEF1F3" />
  ${edges}
  ${nodes}
</svg>`;
    downloadBlob(`${safeName}-map.svg`, svg, "image/svg+xml;charset=utf-8");
  };

  const exportJson = () => {
    downloadBlob(`${safeName}-graph.json`, JSON.stringify(analysis.raw, null, 2), "application/json");
  };

  return (
    <div className="page-container" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div>
        <h1>Export</h1>
        <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>
          Save reports and diagrams locally. Everything is generated on your computer.
        </p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20 }}>
        <section className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16 }}>
          <div>
            <h2>Markdown report</h2>
            <p style={{ color: "var(--muted)", fontSize: 14 }}>
              Modules, import links, and a Mermaid diagram ready for documentation.
            </p>
          </div>
          <button className="btn btn-primary" onClick={exportMarkdown}>
            Download .md
          </button>
        </section>

        <section className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16 }}>
          <div>
            <h2>Map as SVG image</h2>
            <p style={{ color: "var(--muted)", fontSize: 14 }}>
              Crisp vector diagram of the module dependency layout.
            </p>
          </div>
          <button className="btn btn-primary" onClick={exportSvg}>
            Download .svg
          </button>
        </section>

        <section className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16 }}>
          <div>
            <h2>Graph data JSON</h2>
            <p style={{ color: "var(--muted)", fontSize: 14 }}>
              Raw static analysis nodes, edges, entry points, and file hashes.
            </p>
          </div>
          <button className="btn btn-primary" onClick={exportJson}>
            Download .json
          </button>
        </section>
      </div>
    </div>
  );
}

/* 13. Projects */
export function ProjectsPage({
  currentPath,
  recentProjects,
  onReanalyse,
  onRemove,
  onOpenNewFolder,
  onBackToStart,
}: {
  currentPath: string | null;
  recentProjects: RecentProject[];
  onReanalyse: (path: string, name: string) => void;
  onRemove: (path: string) => void;
  onOpenNewFolder: () => void;
  onBackToStart: () => void;
}) {
  return (
    <div className="page-container" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1>Projects</h1>
          <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>
            Recent projects saved locally in this browser profile.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-ghost" onClick={onBackToStart}>
            Back to start
          </button>
          <button className="btn btn-primary" onClick={onOpenNewFolder}>
            Open another folder
          </button>
        </div>
      </div>

      {recentProjects.length === 0 ? (
        <section className="card">
          <p style={{ margin: 0, color: "var(--muted)" }}>No recent projects saved yet.</p>
        </section>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {recentProjects.map((p) => {
            const isOpen = currentPath === p.path;
            return (
              <section
                key={p.path}
                className="card"
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <strong style={{ fontSize: 16 }}>{p.name}</strong>
                    {isOpen && <span className="pill pill-fact">Open now</span>}
                  </div>
                  <div className="mono" style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4 }}>
                    {p.path}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => onReanalyse(p.path, p.name)}>
                    Re-analyse
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => onRemove(p.path)}>
                    Remove
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* 14. Settings */
export function SettingsPage({
  settings,
  onChange,
}: {
  settings: SettingsState;
  onChange: (next: SettingsState) => void;
}) {
  const [appVersion, setAppVersion] = useState<string>("1.0.0");
  const [feedUrl, setFeedUrl] = useState<string>(() => {
    try {
      return localStorage.getItem("devmap.updateFeedUrl.v1") ?? "";
    } catch {
      return "";
    }
  });
  const [defaultUpdateSource, setDefaultUpdateSource] = useState("");
  const [updaterStatus, setUpdaterStatus] = useState<UpdaterStatus>({ state: "idle" });

  useEffect(() => {
    const updater = window.devmap?.updater;
    if (!updater) return;
    updater.getVersion().then(setAppVersion).catch(() => {});
    updater.getStatus?.().then(setUpdaterStatus).catch(() => {});
    updater.getDefaultSource?.().then(setDefaultUpdateSource).catch(() => {});
    return updater.onStatus(setUpdaterStatus);
  }, []);

  const saveFeedUrl = (val: string) => {
    setFeedUrl(val);
    try {
      localStorage.setItem("devmap.updateFeedUrl.v1", val);
    } catch {
      // ignore
    }
  };

  return (
    <div className="page-container" style={{ maxWidth: 760, display: "flex", flexDirection: "column", gap: 24 }}>
      <div>
        <h1>Settings</h1>
        <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>
          Preferences are saved locally on this computer.
        </p>
      </div>

      <section className="card" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div>
          <h3 style={{ marginBottom: 8 }}>Theme</h3>
          <div style={{ display: "flex", gap: 8 }}>
            {(
              [
                ["system", "System"],
                ["light", "Light"],
                ["dark", "Dark"],
              ] as [ThemeMode, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                className={`pill-btn ${settings.theme === val ? "active" : ""}`}
                onClick={() => onChange({ ...settings, theme: val })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h3 style={{ marginBottom: 8 }}>Code text size</h3>
          <div style={{ display: "flex", gap: 8 }}>
            {(
              [
                ["small", "Small"],
                ["medium", "Medium"],
                ["large", "Large"],
              ] as [CodeSize, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                className={`pill-btn ${settings.codeSize === val ? "active" : ""}`}
                onClick={() => onChange({ ...settings, codeSize: val })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="settings-model" style={{ display: "block", fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 14.5, marginBottom: 8 }}>
            Local model
          </label>
          <select
            id="settings-model"
            className="select"
            style={{ width: 280 }}
            value={settings.model}
            onChange={(e) => onChange({ ...settings, model: e.target.value })}
          >
            {LOCAL_MODELS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h3>Privacy</h3>
        <div className="rule-fact" style={{ fontSize: 14 }}>
          Working offline — nothing leaves this computer.
        </div>
        <div className="rule-fact" style={{ fontSize: 14 }}>
          Read-only — DevMap never edits or executes your project files.
        </div>
        <div className="rule-fact" style={{ fontSize: 14 }}>
          Zero network telemetry or analytics.
        </div>
      </section>

      <section className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h3>App updates</h3>
        <div style={{ fontSize: 13.5, color: "var(--muted)" }}>
          Installed version: <span className="mono">{appVersion}</span>
        </div>
        <div>
          <label htmlFor="update-feed-url" style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
            Update folder or server URL (optional)
          </label>
          <input
            id="update-feed-url"
            className="input mono"
            style={{ width: "100%", maxWidth: 460, fontSize: 12.5 }}
            placeholder={defaultUpdateSource || "dist-electron folder or http://localhost:8080/updates"}
            value={feedUrl}
            onChange={(e) => saveFeedUrl(e.target.value)}
          />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            className="btn btn-primary btn-sm"
            disabled={!window.devmap?.updater || updaterStatus.state === "checking" || updaterStatus.state === "downloading"}
            onClick={() => window.devmap?.updater?.checkForUpdates(feedUrl)}
          >
            {updaterStatus.state === "checking" ? "Checking..." : "Check for updates"}
          </button>
          {updaterStatus.state === "available" && (
            <button
              className="btn btn-teal btn-sm"
              onClick={() => window.devmap?.updater?.downloadUpdate()}
            >
              Download v{updaterStatus.version}
            </button>
          )}
          {updaterStatus.state === "downloaded" && (
            <button
              className="btn btn-teal btn-sm"
              onClick={() => window.devmap?.updater?.installUpdate()}
            >
              Restart and install v{updaterStatus.version}
            </button>
          )}
        </div>
        {updaterStatus.state === "not-available" && (
          <div className="rule-fact" style={{ fontSize: 13.5 }}>
            You are on the latest version ({updaterStatus.version}).
          </div>
        )}
        {updaterStatus.state === "downloading" && (
          <div className="rule-fact" style={{ fontSize: 13.5 }}>
            Downloading update: {updaterStatus.percent}%
          </div>
        )}
        {updaterStatus.state === "downloaded" && (
          <div className="rule-fact" style={{ fontSize: 13.5 }}>
            Update v{updaterStatus.version} is ready to install.
          </div>
        )}
        {updaterStatus.state === "error" && (
          <div className="rule-bad" style={{ fontSize: 13.5, color: "var(--bad)" }}>
            {updaterStatus.message}
          </div>
        )}
      </section>

      <section className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h3>Skipped folders</h3>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {SKIPPED_FOLDERS.map((f) => (
            <span key={f} className="pill mono" style={{ fontSize: 12 }}>
              {f}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}

/* 15. Help */
export function HelpPage() {
  return (
    <div className="page-container" style={{ maxWidth: 780, display: "flex", flexDirection: "column", gap: 20 }}>
      <div>
        <h1>Help</h1>
        <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>
          How to orient yourself in a new codebase with DevMap.
        </p>
      </div>

      <section className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2>Your first five minutes</h2>
        <ol style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 }}>
          <li>Check Overview to see where execution starts and which modules are central.</li>
          <li>Open Map to see how modules import one another left to right.</li>
          <li>Click into Modules or Explorer to read the entry files read-only.</li>
          <li>Use Ask AI for quick structural questions like what could break if you edit a module.</li>
        </ol>
      </section>

      <section className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2>Keyboard shortcuts</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 14 }}>
          <div><span className="keycap">Ctrl K</span> or <span className="keycap">Ctrl P</span> — Open search palette</div>
          <div><span className="keycap">Ctrl J</span> — Toggle the Ask AI side panel</div>
          <div><span className="keycap">Esc</span> — Close search palette</div>
        </div>
      </section>

      <section className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h2>Colour legend</h2>
        <div className="rule-fact" style={{ fontSize: 14 }}>
          <strong>Solid teal</strong> — Measured directly from static analysis of your code.
        </div>
        <div className="rule-ai" style={{ fontSize: 14 }}>
          <strong>Dashed amber</strong> — AI summary or model-dependent feature.
        </div>
        <div className="rule-bad" style={{ fontSize: 14, color: "var(--bad)" }}>
          <strong>Dashed red</strong> — Not confirmed, possibly unused, or circular dependency.
        </div>
      </section>

      <section className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h2>Limitations</h2>
        <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
          DevMap currently analyses Python source files using static AST parsing. Dynamic imports
          (such as <span className="mono">importlib.import_module</span>) and runtime reflection are
          not resolved, so verify before removing any module flagged as possibly unused.
        </p>
      </section>
    </div>
  );
}
