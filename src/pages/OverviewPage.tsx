import type { AnalysisState, ModuleId } from "../types";

export function OverviewPage({
  projectName,
  analysis,
  onOpenModule,
  onAskQuestion,
}: {
  projectName: string;
  analysis: AnalysisState;
  onOpenModule: (id: ModuleId) => void;
  onAskQuestion: (question: string) => void;
}) {
  const entryList = [...analysis.entryModules].sort();
  const topDepended = [...analysis.moduleIds]
    .map((id) => ({ id, count: analysis.moduleData[id].usedBy.length }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
    .slice(0, 3);

  const firstModule = analysis.readingOrder[0] ?? analysis.moduleIds[0];
  const suggestions = [
    "Where does the app start?",
    "Which modules look unused?",
    firstModule ? `What depends on ${firstModule}?` : "Are there circular dependencies?",
  ];

  return (
    <div className="page-container" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div>
        <h1>{projectName}</h1>
        <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>
          A quick picture of the project, measured from the code.
        </p>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 40, padding: "4px 0" }}>
        {[
          { value: analysis.moduleIds.length, label: "modules" },
          { value: analysis.totalFiles, label: "files" },
          { value: analysis.graphEdges.length, label: "links" },
          { value: analysis.totalFunctions + analysis.totalClasses, label: "functions and classes" },
        ].map((stat) => (
          <div key={stat.label}>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 30, fontWeight: 700, lineHeight: 1.1 }}>
              {stat.value}
            </div>
            <div style={{ color: "var(--muted)", fontSize: 13.5, marginTop: 2 }}>{stat.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, alignItems: "start" }}>
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <h2>Start here</h2>
          <div className="rule-fact" style={{ fontSize: 14 }}>
            {entryList.length > 0 ? (
              <>
                Execution starts in <strong>{entryList.join(", ")}</strong>, so read that first.
              </>
            ) : (
              <>No <span className="mono">__main__</span> block was found; modules are ordered by dependency depth.</>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            {analysis.readingOrder.map((id, idx) => {
              const mod = analysis.moduleData[id];
              return (
                <button
                  key={id}
                  onClick={() => onOpenModule(id)}
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: 16,
                    padding: "11px 8px",
                    borderTop: "1px solid var(--line)",
                    textAlign: "left",
                    borderRadius: 6,
                  }}
                >
                  <span style={{ color: "var(--muted)", fontSize: 13, width: 18, flexShrink: 0 }}>
                    {idx + 1}
                  </span>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14.5 }}>{id}</div>
                    <div style={{ color: "var(--muted)", fontSize: 13 }}>
                      {mod.files.length} {mod.files.length === 1 ? "file" : "files"} · {mod.lineCount} lines
                      {mod.isEntry ? " · starts here" : mod.isPossiblyUnused ? " · possibly unused" : ""}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <h2>Worth knowing</h2>

          {topDepended.map((item) => (
            <div className="rule-fact" key={item.id} style={{ fontSize: 14 }}>
              <strong>{item.id}</strong> is used by {item.count}{" "}
              {item.count === 1 ? "module" : "modules"}. Changes here affect the most code.
            </div>
          ))}

          {analysis.possiblyUnused.length > 0 && (
            <div className="rule-fact" style={{ fontSize: 14 }}>
              <strong>Possibly unused:</strong> {analysis.possiblyUnused.join(", ")}. Dynamic imports
              aren&apos;t detected, so check before deleting.
            </div>
          )}

          <div className="rule-ai" style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start" }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>Plain-language summaries</div>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: 13.5 }}>
              Coming with the local model. Each sentence will be checked against this map first.
            </p>
            <span className="pill pill-ai">AI · not generated yet</span>
          </div>

          <div style={{ paddingTop: 4 }}>
            <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 8 }}>Ask DevMap</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {suggestions.map((q) => (
                <button key={q} className="pill-btn" onClick={() => onAskQuestion(q)}>
                  {q}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
