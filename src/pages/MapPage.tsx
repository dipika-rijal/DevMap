import { useEffect, useMemo, useRef, useState } from "react";
import { getTransitiveDependents } from "../analysis";
import type { AnalysisState, ModuleId } from "../types";

type MapFilter = "all" | "entry" | "around";

function basename(filePath: string): string {
  const parts = filePath.split("/");
  return parts[parts.length - 1] || filePath;
}

export function MapPage({
  analysis,
  selectedModule,
  onSelectModule,
  onOpenModuleDetails,
  onAskQuestion,
}: {
  analysis: AnalysisState;
  selectedModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  onOpenModuleDetails: (id: ModuleId) => void;
  onAskQuestion: (question: string) => void;
}) {
  const [filter, setFilter] = useState<MapFilter>("all");
  const [zoom, setZoom] = useState(1);
  const containerRef = useRef<HTMLDivElement>(null);

  // Auto-fit on open / analysis change
  useEffect(() => {
    const el = containerRef.current;
    if (!el || analysis.layoutWidth <= 0) return;
    const available = el.clientWidth - 24;
    const fit = Math.min(1, Math.max(0.45, Math.floor((available / analysis.layoutWidth) * 100) / 100));
    setZoom(fit);
  }, [analysis]);

  const activeModule = analysis.moduleData[selectedModule] ?? analysis.moduleData[analysis.moduleIds[0]];

  const visibleModules = useMemo(() => {
    if (filter === "all") return new Set(analysis.moduleIds);
    if (filter === "entry") return new Set(analysis.entryModules);
    return new Set<ModuleId>([activeModule.id, ...activeModule.imports, ...activeModule.usedBy]);
  }, [filter, analysis, activeModule]);

  const transitiveCount = useMemo(
    () => (activeModule ? getTransitiveDependents(analysis, activeModule.id).length : 0),
    [analysis, activeModule],
  );

  const BOX_W = 156;
  const BOX_H = 60;

  return (
    <div className="page-container" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", gap: 8 }}>
          {(
            [
              ["all", "Everything"],
              ["entry", "Entry points"],
              ["around", "Around selection"],
            ] as [MapFilter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              className={`pill-btn ${filter === key ? "active" : ""}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            className="pill-btn"
            aria-label="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.4, Math.round((z - 0.1) * 10) / 10))}
          >
            -
          </button>
          <span className="pill" style={{ minWidth: 58, justifyContent: "center", background: "var(--surface)" }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            className="pill-btn"
            aria-label="Zoom in"
            onClick={() => setZoom((z) => Math.min(1.5, Math.round((z + 0.1) * 10) / 10))}
          >
            +
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 310px", gap: 20, alignItems: "start" }}>
        <section className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            className="map-canvas-wrap"
            ref={containerRef}
            style={{
              backgroundImage: "radial-gradient(var(--line) 1px, transparent 1px)",
              backgroundSize: "18px 18px",
              backgroundColor: "var(--subtle-bg)",
              borderRadius: 10,
              padding: 8,
            }}
          >
            <svg
              width={analysis.layoutWidth * zoom}
              height={analysis.layoutHeight * zoom}
              viewBox={`0 0 ${analysis.layoutWidth} ${analysis.layoutHeight}`}
              role="group"
              aria-label="Module dependency map"
              style={{ display: "block" }}
            >
              <defs>
                <marker id="map-arrow-grey" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0 1 L7 4 L0 7 Z" fill="var(--muted)" />
                </marker>
                <marker id="map-arrow-teal" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0 1 L7 4 L0 7 Z" fill="var(--fact)" />
                </marker>
                <marker id="map-arrow-red" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0 1 L7 4 L0 7 Z" fill="var(--bad)" />
                </marker>
              </defs>

              <g>
                {analysis.graphEdges.map((edge) => {
                  const fromPos = analysis.layoutPositions[edge.from];
                  const toPos = analysis.layoutPositions[edge.to];
                  const fromMod = analysis.moduleData[edge.from];
                  const toMod = analysis.moduleData[edge.to];
                  if (!fromPos || !toPos || !fromMod || !toMod) return null;

                  const visible = visibleModules.has(edge.from) && visibleModules.has(edge.to);
                  const isUnusedEdge = fromMod.isPossiblyUnused || toMod.isPossiblyUnused;
                  const isStartupEdge = fromMod.isEntry && !isUnusedEdge;
                  const isSelectedEdge = edge.from === activeModule.id || edge.to === activeModule.id;

                  const startX = fromPos.x + BOX_W;
                  const startY = fromPos.y + BOX_H / 2;
                  const endX = toPos.x;
                  const endY = toPos.y + BOX_H / 2;
                  const dx = Math.max(40, Math.abs(endX - startX) * 0.45);
                  const pathD =
                    endX >= startX
                      ? `M ${startX} ${startY} C ${startX + dx} ${startY}, ${endX - dx} ${endY}, ${endX} ${endY}`
                      : `M ${fromPos.x + BOX_W / 2} ${fromPos.y} C ${fromPos.x + BOX_W / 2} ${fromPos.y - 45}, ${toPos.x + BOX_W / 2} ${toPos.y - 45}, ${toPos.x + BOX_W / 2} ${toPos.y}`;

                  const stroke = isUnusedEdge
                    ? "var(--bad)"
                    : isStartupEdge
                      ? "var(--fact)"
                      : "var(--muted)";
                  const markerEnd = isUnusedEdge
                    ? "url(#map-arrow-red)"
                    : isStartupEdge
                      ? "url(#map-arrow-teal)"
                      : "url(#map-arrow-grey)";

                  return (
                    <path
                      key={`${edge.from}->${edge.to}`}
                      d={pathD}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isStartupEdge || isSelectedEdge ? 1.8 : 1.2}
                      strokeDasharray={isUnusedEdge ? "5 4" : undefined}
                      opacity={visible ? (isStartupEdge || isUnusedEdge || isSelectedEdge ? 0.95 : 0.6) : 0.12}
                      markerEnd={markerEnd}
                    />
                  );
                })}
              </g>

              <g>
                {analysis.moduleIds.map((id) => {
                  const pos = analysis.layoutPositions[id];
                  const mod = analysis.moduleData[id];
                  const isSelected = id === activeModule.id;
                  const isCoreHub = mod.usedBy.length >= 3;
                  const isUnused = mod.isPossiblyUnused;
                  const visible = visibleModules.has(id);

                  const fill = isCoreHub
                    ? "var(--ink)"
                    : mod.isEntry
                      ? "var(--fact-bg)"
                      : isUnused
                        ? "var(--bad-bg)"
                        : "var(--surface)";
                  const stroke = isSelected
                    ? "var(--ink)"
                    : isCoreHub
                      ? "var(--ink)"
                      : mod.isEntry
                        ? "var(--fact)"
                        : isUnused
                          ? "var(--bad)"
                          : "var(--line)";
                  const titleColor = isCoreHub
                    ? "var(--paper)"
                    : isUnused
                      ? "var(--bad)"
                      : "var(--ink)";
                  const subColor = isCoreHub
                    ? "var(--paper)"
                    : isUnused
                      ? "var(--bad)"
                      : "var(--muted)";

                  const subtitle =
                    mod.isEntry && mod.entryFiles.length === 1
                      ? basename(mod.entryFiles[0])
                      : `${mod.files.length} ${mod.files.length === 1 ? "file" : "files"}`;

                  return (
                    <g
                      key={id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      role="button"
                      tabIndex={0}
                      aria-label={`${id} module, ${mod.files.length} files`}
                      aria-pressed={isSelected}
                      onClick={() => onSelectModule(id)}
                      onDoubleClick={() => onOpenModuleDetails(id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectModule(id);
                        }
                      }}
                      style={{ cursor: "pointer", opacity: visible ? 1 : 0.2 }}
                    >
                      <rect
                        width={BOX_W}
                        height={BOX_H}
                        rx={10}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSelected ? 2.5 : mod.isEntry ? 1.5 : 1.25}
                        strokeDasharray={isUnused && !isSelected ? "4 3" : undefined}
                      />
                      <text
                        x={14}
                        y={27}
                        fill={titleColor}
                        fontFamily="var(--font-sans)"
                        fontSize={13.5}
                        fontWeight={600}
                      >
                        {id.length > 16 ? `${id.slice(0, 15)}…` : id}
                      </text>
                      <text
                        x={14}
                        y={45}
                        fill={subColor}
                        opacity={isCoreHub ? 0.85 : 1}
                        fontFamily="var(--font-sans)"
                        fontSize={11.5}
                      >
                        {subtitle}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 16,
              padding: "4px 6px",
              fontSize: 12.5,
              color: "var(--muted)",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 9, height: 9, borderRadius: 2, background: "var(--fact)", display: "inline-block" }} />
              entry point
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 9, height: 9, borderRadius: 2, background: "var(--ink)", display: "inline-block" }} />
              core hub
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 9, height: 9, borderRadius: 2, background: "var(--bad)", display: "inline-block" }} />
              possibly unused
            </span>
            <span>teal lines: start-up path</span>
          </div>
        </section>

        {activeModule && (
          <aside className="card" style={{ display: "flex", flexDirection: "column", gap: 14, padding: 20 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <h2 style={{ margin: 0 }}>{activeModule.id}</h2>
              {activeModule.usedBy.length >= 3 ? (
                <span
                  style={{
                    border: "1px dashed var(--ai)",
                    background: "var(--ai-bg)",
                    color: "var(--ai)",
                    borderRadius: 999,
                    padding: "2px 10px",
                    fontSize: 12,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                  }}
                >
                  high impact
                </span>
              ) : activeModule.isEntry ? (
                <span className="pill pill-fact">entry point</span>
              ) : activeModule.isPossiblyUnused ? (
                <span className="pill pill-bad">possibly unused</span>
              ) : null}
            </div>

            <div style={{ color: "var(--muted)", fontSize: 13 }}>
              {activeModule.files.length} {activeModule.files.length === 1 ? "file" : "files"} ·{" "}
              {activeModule.lineCount} lines · {activeModule.classCount}{" "}
              {activeModule.classCount === 1 ? "class" : "classes"}
            </div>

            <div>
              <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.04em", color: "var(--muted)", marginBottom: 6 }}>
                IMPORTS
              </div>
              {activeModule.imports.length === 0 ? (
                <div style={{ color: "var(--muted)", fontSize: 13.5 }}>None</div>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {activeModule.imports.map((imp) => (
                    <button key={imp} className="pill-btn" style={{ padding: "4px 10px", fontSize: 12.5 }} onClick={() => onSelectModule(imp)}>
                      {imp}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.04em", color: "var(--muted)", marginBottom: 6 }}>
                USED BY ({activeModule.usedBy.length})
              </div>
              {activeModule.usedBy.length === 0 ? (
                <div style={{ color: "var(--muted)", fontSize: 13.5 }}>None</div>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {activeModule.usedBy.map((dep) => (
                    <button key={dep} className="pill-btn" style={{ padding: "4px 10px", fontSize: 12.5 }} onClick={() => onSelectModule(dep)}>
                      {dep}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div
              style={{
                background: "var(--ai-bg)",
                color: "var(--ai)",
                borderRadius: 8,
                padding: "10px 12px",
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              Editing {activeModule.id} can affect {transitiveCount} {transitiveCount === 1 ? "module" : "modules"}.
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button
                className="btn btn-primary"
                style={{ width: "100%" }}
                onClick={() => onOpenModuleDetails(activeModule.id)}
              >
                Open module details
              </button>
              <button
                className="btn btn-ghost"
                style={{ width: "100%" }}
                onClick={() => onAskQuestion(`What could break if I change ${activeModule.id}?`)}
              >
                What could break?
              </button>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
