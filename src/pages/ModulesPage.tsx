import type { AnalysisState, ModuleId } from "../types";

export function ModulesPage({
  analysis,
  selectedModule,
  onSelectModule,
  onOpenFile,
  onAskQuestion,
}: {
  analysis: AnalysisState;
  selectedModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  onOpenFile: (path: string) => void;
  onAskQuestion: (question: string) => void;
}) {
  const mod = analysis.moduleData[selectedModule] ?? analysis.moduleData[analysis.moduleIds[0]];
  if (!mod) return null;

  return (
    <div className="page-container" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div>
        <h1>Modules</h1>
        <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>
          Inspect each module&apos;s files, imports, and dependents.
        </p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "240px 1fr", gap: 20, alignItems: "start" }}>
        <aside className="card" style={{ padding: 8, display: "flex", flexDirection: "column", gap: 2 }}>
          {analysis.moduleIds.map((id) => {
            const m = analysis.moduleData[id];
            const active = id === mod.id;
            return (
              <button
                key={id}
                onClick={() => onSelectModule(id)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "9px 12px",
                  borderRadius: 8,
                  textAlign: "left",
                  background: active ? "var(--ink)" : "transparent",
                  color: active ? "var(--paper)" : "var(--ink)",
                  fontWeight: active ? 600 : 400,
                  fontSize: 14,
                }}
              >
                <span>{id}</span>
                <span style={{ fontSize: 12, opacity: 0.75 }}>{m.files.length}</span>
              </button>
            );
          })}
        </aside>

        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h2 style={{ fontSize: 24 }}>{mod.id}</h2>
            {mod.isEntry && <span className="pill pill-fact">Entry point</span>}
            {mod.isPossiblyUnused && <span className="pill pill-bad">Possibly unused</span>}
          </div>

          <div className="rule-fact" style={{ fontSize: 14.5 }}>
            {mod.files.length} {mod.files.length === 1 ? "file" : "files"}, {mod.lineCount} lines,{" "}
            {mod.functionCount} functions, {mod.classCount} classes.
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--muted)", marginBottom: 8 }}>
                Imports
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {mod.imports.length === 0 ? (
                  <span style={{ color: "var(--muted)", fontSize: 13.5 }}>None</span>
                ) : (
                  mod.imports.map((imp) => (
                    <button key={imp} className="pill-btn" onClick={() => onSelectModule(imp)}>
                      {imp}
                    </button>
                  ))
                )}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--muted)", marginBottom: 8 }}>
                Used by
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {mod.usedBy.length === 0 ? (
                  <span style={{ color: "var(--muted)", fontSize: 13.5 }}>None</span>
                ) : (
                  mod.usedBy.map((u) => (
                    <button key={u} className="pill-btn" onClick={() => onSelectModule(u)}>
                      {u}
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          <div>
            <h3 style={{ marginBottom: 8 }}>Files</h3>
            <div style={{ border: "1px solid var(--line)", borderRadius: 8, overflow: "hidden" }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>File</th>
                    <th>Lines</th>
                    <th>Functions</th>
                    <th>Classes</th>
                  </tr>
                </thead>
                <tbody>
                  {mod.files.map((f) => (
                    <tr key={f.path}>
                      <td>
                        <button
                          className="mono"
                          style={{ color: "var(--fact)", textDecoration: "underline", textAlign: "left" }}
                          onClick={() => onOpenFile(f.path)}
                        >
                          {f.path}
                        </button>
                      </td>
                      <td>{f.line_count}</td>
                      <td>{f.functions.length}</td>
                      <td>{f.classes.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rule-ai" style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start" }}>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: 13.5 }}>
              Plain-language module summary will appear here once the local model is connected.
            </p>
            <span className="pill pill-ai">AI · not generated yet</span>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              className="btn btn-primary"
              onClick={() => onAskQuestion(`Explain ${mod.id}`)}
            >
              Ask AI about this module
            </button>
            <button
              className="btn btn-ghost"
              onClick={() => onAskQuestion(`What could break if I change ${mod.id}?`)}
            >
              What could break?
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
