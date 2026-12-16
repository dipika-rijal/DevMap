import { useEffect, useMemo, useRef, useState } from "react";
import type { AnalysisState, ModuleId } from "../types";

type MapFilter = "all" | "entry" | "around";

export function MapPage({
  analysis,
  selectedModule,
  onSelectModule,
  onOpenModuleDetails,
}: {
  analysis: AnalysisState;
  selectedModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  onOpenModuleDetails: (id: ModuleId) => void;
}) {
  const [filter, setFilter] = useState<MapFilter>("all");
  const [zoom, setZoom] = useState(0.8);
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
    const around = new Set<ModuleId>([activeModule.id, ...activeModule.imports, ...activeModule.usedBy]);
    return around;
  }, [filter, analysis, activeModule]);

  const BOX_W = 156;
  const BOX_H = 60;

  return (
    <div className="page-container" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div>
        <h1>Map</h1>
        <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>
          Arrows point from a module to what it imports. Select a module to see its details.
        </p>
      </div>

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
          <span className="pill" style={{ minWidth: 58, justifyContent: "center" }}>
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

      <div className="map-canvas-wrap" ref={containerRef}>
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
          </defs>

          <g>
            {analysis.graphEdges.map((edge) => {
              const fromPos = analysis.layoutPositions[edge.from];
              const toPos = analysis.layoutPositions[edge.to];
              if (!fromPos || !toPos) return null;
              const visible = visibleModules.has(edge.from) && visibleModules.has(edge.to);
              const isSelectedOut = edge.from === activeModule.id;
              const startX = fromPos.x + BOX_W;
              const startY = fromPos.y + BOX_H / 2;
              const endX = toPos.x;
              const endY = toPos.y + BOX_H / 2;
              const dx = Math.max(40, Math.abs(endX - startX) * 0.45);
              const pathD =
                endX >= startX
                  ? `M ${startX} ${startY} C ${startX + dx} ${startY}, ${endX - dx} ${endY}, ${endX} ${endY}`
                  : `M ${fromPos.x + BOX_W / 2} ${fromPos.y} C ${fromPos.x + BOX_W / 2} ${fromPos.y - 45}, ${toPos.x + BOX_W / 2} ${toPos.y - 45}, ${toPos.x + BOX_W / 2} ${toPos.y}`;

              return (
                <path
                  key={`${edge.from}->${edge.to}`}
                  d={pathD}
                  fill="none"
                  stroke={isSelectedOut ? "var(--fact)" : "var(--muted)"}
                  strokeWidth={isSelectedOut ? 2.2 : 1.25}
                  opacity={visible ? (isSelectedOut ? 1 : 0.65) : 0.12}
                  markerEnd={isSelectedOut ? "url(#map-arrow-teal)" : "url(#map-arrow-grey)"}
                />
              );
            })}
          </g>

          <g>
            {analysis.moduleIds.map((id) => {
              const pos = analysis.layoutPositions[id];
              const mod = analysis.moduleData[id];
              const isSelected = id === activeModule.id;
              const visible = visibleModules.has(id);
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
                    rx={9}
                    fill={isSelected ? "var(--ink)" : "var(--surface)"}
                    stroke={mod.isEntry ? "var(--fact)" : isSelected ? "var(--ink)" : "var(--line)"}
                    strokeWidth={mod.isEntry ? 2.5 : 1.25}
                  />
                  <text
                    x={14}
                    y={26}
                    fill={isSelected ? "var(--paper)" : "var(--ink)"}
                    fontFamily="var(--font-sans)"
                    fontSize={13.5}
                    fontWeight={600}
                  >
                    {id.length > 16 ? `${id.slice(0, 15)}…` : id}
                  </text>
                  <text
                    x={14}
                    y={44}
                    fill={isSelected ? "var(--paper)" : "var(--muted)"}
                    opacity={isSelected ? 0.8 : 1}
                    fontFamily="var(--font-sans)"
                    fontSize={11.5}
                  >
                    {mod.files.length} {mod.files.length === 1 ? "file" : "files"}
                    {mod.isEntry ? " · starts here" : ""}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {activeModule && (
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <h2>{activeModule.id}</h2>
          <div className="rule-fact" style={{ fontSize: 14.5 }}>
            {activeModule.files.length} {activeModule.files.length === 1 ? "file" : "files"},{" "}
            {activeModule.lineCount} lines.{" "}
            {activeModule.imports.length > 0
              ? `Imports ${activeModule.imports.join(", ")}.`
              : "Imports nothing."}{" "}
            {activeModule.usedBy.length > 0
              ? `Used by ${activeModule.usedBy.join(", ")}.`
              : "Used by nothing."}
          </div>
          <div className="rule-ai" style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start" }}>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
              No summary yet. It will appear here once the local model has written it and DevMap has checked it.
            </p>
            <span className="pill pill-ai">AI · not generated yet</span>
          </div>
          <button
            className="btn btn-primary"
            style={{ width: "100%" }}
            onClick={() => onOpenModuleDetails(activeModule.id)}
          >
            Open module details
          </button>
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)" }}>
            Tip: double-click a module to open it.
          </p>
        </section>
      )}
    </div>
  );
}
