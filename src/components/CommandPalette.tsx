import { useEffect, useMemo, useRef, useState } from "react";
import { SearchIcon } from "../icons";
import type { AnalysisState, ModuleId, RailPageId } from "../types";

type PaletteItem =
  | { kind: "Module"; label: string; id: ModuleId }
  | { kind: "File"; label: string; path: string }
  | { kind: "Page"; label: string; page: RailPageId };

const PAGES: { id: RailPageId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "explorer", label: "Explorer" },
  { id: "map", label: "Map" },
  { id: "modules", label: "Modules" },
  { id: "links", label: "Links" },
  { id: "symbols", label: "Functions and classes" },
  { id: "health", label: "Health" },
  { id: "summaries", label: "Summaries" },
  { id: "ask", label: "Ask AI" },
  { id: "export", label: "Export" },
  { id: "projects", label: "Projects" },
  { id: "settings", label: "Settings" },
  { id: "help", label: "Help" },
];

export function CommandPalette({
  open,
  analysis,
  onClose,
  onSelectPage,
  onSelectModule,
  onSelectFile,
}: {
  open: boolean;
  analysis: AnalysisState | null;
  onClose: () => void;
  onSelectPage: (page: RailPageId) => void;
  onSelectModule: (id: ModuleId) => void;
  onSelectFile: (path: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteItem[] = [];
    if (analysis) {
      for (const id of analysis.moduleIds) {
        if (!q || id.toLowerCase().includes(q)) {
          list.push({ kind: "Module", label: id, id });
        }
      }
      for (const id of analysis.moduleIds) {
        for (const f of analysis.moduleData[id].files) {
          if (!q || f.path.toLowerCase().includes(q)) {
            list.push({ kind: "File", label: f.path, path: f.path });
          }
        }
      }
    }
    for (const p of PAGES) {
      if (!q || p.label.toLowerCase().includes(q)) {
        list.push({ kind: "Page", label: p.label, page: p.id });
      }
    }
    return list.slice(0, 30);
  }, [analysis, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const choose = (item: PaletteItem) => {
    if (item.kind === "Module") onSelectModule(item.id);
    else if (item.kind === "File") onSelectFile(item.path);
    else onSelectPage(item.page);
    onClose();
  };

  return (
    <div
      className="palette-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Search files, modules and pages"
    >
      <div className="palette-modal" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "12px 16px",
            borderBottom: "1px solid var(--line)",
          }}
        >
          <SearchIcon size={16} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((prev) => (items.length > 0 ? (prev + 1) % items.length : 0));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((prev) => (items.length > 0 ? (prev - 1 + items.length) % items.length : 0));
              } else if (e.key === "Enter" && items[activeIndex]) {
                e.preventDefault();
                choose(items[activeIndex]);
              }
            }}
            placeholder="Search files, modules and pages..."
            aria-label="Search files, modules and pages"
            style={{
              flex: 1,
              border: "none",
              background: "transparent",
              outline: "none",
              fontSize: 15,
            }}
          />
          <span className="keycap">Esc</span>
        </div>

        <div style={{ maxHeight: 360, overflowY: "auto", padding: "6px 0" }}>
          {items.length === 0 ? (
            <p style={{ padding: "16px 20px", margin: 0, color: "var(--muted)", fontSize: 14 }}>
              No matching files, modules, or pages.
            </p>
          ) : (
            items.map((item, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={`${item.kind}-${item.label}`}
                  onClick={() => choose(item)}
                  onMouseEnter={() => setActiveIndex(idx)}
                  style={{
                    width: "100%",
                    padding: "10px 16px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    textAlign: "left",
                    background: active ? "var(--hover-bg)" : "transparent",
                  }}
                >
                  <span
                    className={item.kind === "File" ? "mono" : undefined}
                    style={{ fontSize: 14, fontWeight: active ? 600 : 400 }}
                  >
                    {item.label}
                  </span>
                  <span style={{ fontSize: 12, color: "var(--muted)" }}>{item.kind}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
