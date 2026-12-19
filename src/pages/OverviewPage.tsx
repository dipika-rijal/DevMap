import type { AnalysisState, ModuleId, ModuleSummaryEntry } from "../types";

function formatEntryList(entries: string[]): string {
  if (entries.length === 0) return "";
  if (entries.length === 1) return entries[0];
  if (entries.length === 2) return `${entries[0]} and ${entries[1]}`;
  return `${entries.slice(0, -1).join(", ")}, and ${entries[entries.length - 1]}`;
}

function basename(filePath: string): string {
  const parts = filePath.split("/");
  return parts[parts.length - 1] || filePath;
}

export function OverviewPage({
  projectName,
  analysis,
  summaries,
  onOpenModule,
  onOpenSummaries,
}: {
  projectName: string;
  analysis: AnalysisState;
  summaries: Record<ModuleId, ModuleSummaryEntry>;
  onOpenModule: (id: ModuleId) => void;
  onOpenSummaries: () => void;
}) {
  const entryList = [...analysis.entryModules].sort(
    (a, b) => analysis.readingOrder.indexOf(a) - analysis.readingOrder.indexOf(b),
  );
  const topDepended = [...analysis.moduleIds]
    .map((id) => ({ id, count: analysis.moduleData[id].usedBy.length }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
    .slice(0, 3);
  const maxDepended = topDepended[0]?.count || 1;

  const totalModules = analysis.moduleIds.length;
  const doneSummaries = analysis.moduleIds.filter((id) => summaries[id]?.status === "done").length;
  const verifiedClaims = analysis.moduleIds.reduce(
    (sum, id) => sum + (summaries[id]?.validation?.summary.supported ?? 0),
    0,
  );

  return (
    <div className="page-container" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div>
        <h1>{projectName}</h1>
        <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>
          A quick picture of the project, measured from the code.
        </p>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 16,
        }}
      >
        {[
          { value: totalModules, label: "modules" },
          { value: analysis.totalFiles, label: "files" },
          { value: analysis.graphEdges.length, label: "links" },
          { value: analysis.totalFunctions + analysis.totalClasses, label: "functions and classes" },
        ].map((stat) => (
          <div
            key={stat.label}
            className="card"
            style={{
              padding: "18px 20px",
              borderTop: "2.5px solid var(--fact)",
              boxShadow: "0 1px 3px rgba(15, 23, 29, 0.04)",
            }}
          >
            <div style={{ fontFamily: "var(--font-display)", fontSize: 30, fontWeight: 700, lineHeight: 1.1 }}>
              {stat.value}
            </div>
            <div style={{ color: "var(--muted)", fontSize: 13.5, marginTop: 4 }}>{stat.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, alignItems: "start" }}>
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <h2>Start here</h2>

          <div
            style={{
              background: "var(--fact-bg)",
              color: "var(--ink)",
              padding: "12px 14px",
              borderRadius: 10,
              fontSize: 13.5,
              lineHeight: 1.45,
            }}
          >
            {entryList.length > 0 ? (
              <>
                Execution starts in <strong>{formatEntryList(entryList)}</strong>, so read{" "}
                {entryList.length === 1 ? "that" : "those"} first.
              </>
            ) : (
              <>No <span className="mono">__main__</span> block was found; modules are ordered by dependency depth.</>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            {analysis.readingOrder.map((id, idx) => {
              const mod = analysis.moduleData[id];
              const subtitle =
                mod.isEntry && mod.entryFiles.length === 1
                  ? `${basename(mod.entryFiles[0])} · ${mod.lineCount} lines`
                  : `${mod.files.length} ${mod.files.length === 1 ? "file" : "files"} · ${mod.lineCount} lines`;

              return (
                <button
                  key={id}
                  onClick={() => onOpenModule(id)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "12px 8px",
                    borderTop: idx === 0 ? "none" : "1px solid var(--line)",
                    textAlign: "left",
                    borderRadius: 6,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
                    <span
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: "50%",
                        background: "var(--subtle-bg)",
                        border: "1px solid var(--line)",
                        color: "var(--muted)",
                        fontSize: 12.5,
                        fontWeight: 600,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {idx + 1}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14.5 }}>{id}</div>
                      <div style={{ color: "var(--muted)", fontSize: 12.5, marginTop: 1 }}>{subtitle}</div>
                    </div>
                  </div>

                  {mod.isEntry && (
                    <span
                      style={{
                        background: "var(--fact-bg)",
                        color: "var(--fact)",
                        border: "1px solid var(--fact)",
                        borderRadius: 999,
                        padding: "3px 12px",
                        fontSize: 12,
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      starts here
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <h2>Worth knowing</h2>
            <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: 13 }}>
              Changes here ripple the furthest
            </p>
          </div>

          {topDepended.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {topDepended.map((item) => {
                const pct = Math.max(12, Math.round((item.count / maxDepended) * 100));
                return (
                  <button
                    key={item.id}
                    onClick={() => onOpenModule(item.id)}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "minmax(64px, 90px) 1fr auto",
                      alignItems: "center",
                      gap: 12,
                      textAlign: "left",
                      padding: "2px 0",
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis" }}>
                      {item.id}
                    </span>
                    <div
                      style={{
                        height: 8,
                        borderRadius: 999,
                        background: "var(--line)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: "100%",
                          borderRadius: 999,
                          background: "var(--fact)",
                        }}
                      />
                    </div>
                    <span style={{ color: "var(--muted)", fontSize: 13, whiteSpace: "nowrap" }}>
                      {item.count} {item.count === 1 ? "module" : "modules"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {analysis.possiblyUnused.length > 0 && (
            <div
              style={{
                border: "1px dashed var(--bad)",
                background: "var(--bad-bg)",
                borderRadius: 10,
                padding: "12px 14px",
                fontSize: 13.5,
                lineHeight: 1.45,
              }}
            >
              <strong style={{ color: "var(--bad)" }}>Possibly unused:</strong>{" "}
              {analysis.possiblyUnused.join(", ")}. Dynamic imports are not detected, so check before deleting.
            </div>
          )}

          <button
            onClick={onOpenSummaries}
            style={{
              border: "1px dashed var(--ai)",
              background: "var(--ai-bg)",
              borderRadius: 10,
              padding: "12px 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              textAlign: "left",
              fontSize: 13.5,
            }}
          >
            <span>
              <strong style={{ color: "var(--ai)" }}>AI summaries:</strong> {doneSummaries} of {totalModules} ready
            </span>
            <span
              style={{
                border: "1px solid var(--ai)",
                color: "var(--ai)",
                background: "var(--surface)",
                borderRadius: 999,
                padding: "3px 10px",
                fontSize: 12,
                fontWeight: 600,
                whiteSpace: "nowrap",
              }}
            >
              {verifiedClaims} {verifiedClaims === 1 ? "claim" : "claims"} verified
            </span>
          </button>
        </section>
      </div>
    </div>
  );
}
