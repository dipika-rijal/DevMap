import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronIcon, FileIcon, FolderIcon } from "../icons";
import { findSymbolLine, highlightPythonLine } from "../syntax";
import type { AnalysisState, FileNode, ModuleId } from "../types";

type TreeFolder = {
  kind: "folder";
  name: string;
  path: string;
  children: TreeNode[];
};

type TreeFile = {
  kind: "file";
  name: string;
  path: string;
  node: FileNode;
};

type TreeNode = TreeFolder | TreeFile;

function buildFileTree(nodes: FileNode[]): TreeNode[] {
  const root: TreeFolder = { kind: "folder", name: "", path: "", children: [] };

  for (const node of nodes) {
    const parts = node.path.split("/");
    let current = root;
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      const isFile = i === parts.length - 1;
      const fullPath = parts.slice(0, i + 1).join("/");
      if (isFile) {
        current.children.push({ kind: "file", name: part, path: fullPath, node });
      } else {
        let folder = current.children.find(
          (c): c is TreeFolder => c.kind === "folder" && c.name === part,
        );
        if (!folder) {
          folder = { kind: "folder", name: part, path: fullPath, children: [] };
          current.children.push(folder);
        }
        current = folder;
      }
    }
  }

  const sortChildren = (items: TreeNode[]): TreeNode[] => {
    items.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const item of items) {
      if (item.kind === "folder") sortChildren(item.children);
    }
    return items;
  };

  return sortChildren(root.children);
}

export function ExplorerPage({
  projectName,
  analysis,
  openTabs,
  activeTab,
  sourceCache,
  sourceErrors,
  loadingPath,
  onOpenFile,
  onCloseTab,
  onAskModule,
}: {
  projectName: string;
  analysis: AnalysisState;
  openTabs: string[];
  activeTab: string | null;
  sourceCache: Record<string, string[]>;
  sourceErrors: Record<string, string>;
  loadingPath: string | null;
  onOpenFile: (path: string) => void;
  onCloseTab: (path: string) => void;
  onAskModule: (moduleId: ModuleId) => void;
}) {
  const [filter, setFilter] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);
  const lineRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const allNodes = useMemo(
    () => analysis.moduleIds.flatMap((id) => analysis.moduleData[id].files),
    [analysis],
  );

  const filteredNodes = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return allNodes;
    return allNodes.filter((n) => n.path.toLowerCase().includes(q));
  }, [allNodes, filter]);

  const tree = useMemo(() => buildFileTree(filteredNodes), [filteredNodes]);

  const activeNode = useMemo(
    () => (activeTab ? allNodes.find((n) => n.path === activeTab) ?? null : null),
    [allNodes, activeTab],
  );

  const activeLines = activeTab ? sourceCache[activeTab] : undefined;
  const activeError = activeTab ? sourceErrors[activeTab] : undefined;

  useEffect(() => {
    setHighlightedLine(null);
  }, [activeTab]);

  const scrollToSymbol = (name: string, kind: "function" | "class") => {
    if (!activeLines) return;
    const lineNum = findSymbolLine(activeLines, name, kind);
    if (lineNum !== null) {
      setHighlightedLine(lineNum);
      lineRefs.current[lineNum]?.scrollIntoView({ block: "center" });
    }
  };

  const toggleFolder = (path: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const renderTree = (nodes: TreeNode[], depth = 0): React.ReactNode =>
    nodes.map((node) => {
      if (node.kind === "folder") {
        const isOpen = filter.trim().length > 0 || !collapsed.has(node.path);
        return (
          <div key={node.path}>
            <button
              onClick={() => toggleFolder(node.path)}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: `5px 10px 5px ${10 + depth * 14}px`,
                fontSize: 13.5,
                textAlign: "left",
                color: "var(--ink)",
              }}
            >
              <ChevronIcon open={isOpen} />
              <FolderIcon size={14} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {node.name}
              </span>
            </button>
            {isOpen && renderTree(node.children, depth + 1)}
          </div>
        );
      }

      const isActive = activeTab === node.path;
      return (
        <button
          key={node.path}
          onClick={() => onOpenFile(node.path)}
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: `5px 10px 5px ${26 + depth * 14}px`,
            fontSize: 13.5,
            textAlign: "left",
            borderRadius: 6,
            background: isActive ? "var(--ink)" : "transparent",
            color: isActive ? "var(--paper)" : "var(--ink)",
          }}
        >
          <FileIcon size={13} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {node.name}
          </span>
        </button>
      );
    });

  const mainFiles = allNodes.filter((n) => n.has_main_block);
  const activeModule = activeNode ? analysis.moduleData[activeNode.module] : null;

  return (
    <div className="explorer-layout">
      {/* File Tree */}
      <aside className="explorer-tree" aria-label="File explorer">
        <div style={{ padding: "12px 12px 10px", borderBottom: "1px solid var(--line)" }}>
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>{projectName}</div>
          <input
            className="input"
            style={{ width: "100%", height: 32, fontSize: 13 }}
            placeholder="Filter files"
            aria-label="Filter files"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "6px 6px 16px" }}>
          {tree.length === 0 ? (
            <p style={{ padding: 12, margin: 0, fontSize: 13, color: "var(--muted)" }}>
              No files match &quot;{filter}&quot;.
            </p>
          ) : (
            renderTree(tree)
          )}
        </div>
      </aside>

      {/* Editor */}
      <section className="explorer-editor" aria-label="Source viewer">
        {openTabs.length > 0 && (
          <div className="explorer-tabs" role="tablist">
            {openTabs.map((path) => {
              const name = path.split("/").pop() ?? path;
              const isActive = path === activeTab;
              return (
                <div
                  key={path}
                  className={`explorer-tab ${isActive ? "active" : ""}`}
                  role="tab"
                  aria-selected={isActive}
                >
                  <button onClick={() => onOpenFile(path)}>{name}</button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(path);
                    }}
                    aria-label={`Close ${name}`}
                    style={{ color: "var(--muted)", fontSize: 14, lineHeight: 1, padding: "0 2px" }}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {!activeTab ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 32 }}>
            <div className="card" style={{ maxWidth: 440, display: "flex", flexDirection: "column", gap: 12 }}>
              <h2>Open a file to read</h2>
              <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
                Select any Python file in the tree on the left. DevMap opens files read-only and never
                runs your code.
              </p>
              {mainFiles.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>Suggested entry files (__main__):</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {mainFiles.map((f) => (
                      <button
                        key={f.path}
                        className="pill-btn mono"
                        onClick={() => onOpenFile(f.path)}
                      >
                        {f.path}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            <div
              className="mono"
              style={{
                padding: "8px 16px",
                fontSize: 12.5,
                color: "var(--muted)",
                borderBottom: "1px solid var(--line)",
                flexShrink: 0,
              }}
            >
              {activeTab.split("/").join(" › ")}
            </div>
            <div style={{ flex: 1, overflow: "auto", padding: "12px 0" }}>
              {loadingPath === activeTab && !activeLines ? (
                <p style={{ padding: "0 16px", color: "var(--muted)", fontSize: 13.5 }}>
                  Loading source...
                </p>
              ) : activeError ? (
                <div className="rule-bad" style={{ margin: 16, color: "var(--bad)", fontSize: 13.5 }}>
                  {activeError}
                </div>
              ) : activeLines ? (
                <div>
                  {activeLines.map((line, i) => {
                    const lineNum = i + 1;
                    return (
                      <div
                        key={lineNum}
                        ref={(el) => {
                          lineRefs.current[lineNum] = el;
                        }}
                        className={`code-line ${highlightedLine === lineNum ? "highlighted" : ""}`}
                      >
                        <span className="code-gutter">{lineNum}</span>
                        <span className="code-text">{highlightPythonLine(line)}</span>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </>
        )}
      </section>

      {/* Info Column */}
      <aside className="explorer-info" aria-label="File outline and connections">
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div>
            <h3 style={{ marginBottom: 10 }}>Outline</h3>
            {!activeNode ? (
              <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
                Open a file to see its functions and classes.
              </p>
            ) : activeNode.classes.length === 0 && activeNode.functions.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
                No functions or classes in this file.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {activeNode.classes.map((c) => (
                  <button
                    key={`c-${c}`}
                    onClick={() => scrollToSymbol(c, "class")}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "4px 6px",
                      borderRadius: 6,
                      textAlign: "left",
                      fontSize: 13,
                    }}
                  >
                    <span className="mono" style={{ color: "var(--ai)", fontWeight: 700, fontSize: 12 }}>
                      c
                    </span>
                    <span className="mono">{c}</span>
                  </button>
                ))}
                {activeNode.functions.map((fn) => (
                  <button
                    key={`f-${fn}`}
                    onClick={() => scrollToSymbol(fn, "function")}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "4px 6px",
                      borderRadius: 6,
                      textAlign: "left",
                      fontSize: 13,
                    }}
                  >
                    <span className="mono" style={{ color: "var(--fact)", fontWeight: 700, fontSize: 12 }}>
                      f
                    </span>
                    <span className="mono">{fn}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {activeModule && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <h3>Connections</h3>
              <div className="rule-fact" style={{ fontSize: 13, background: "var(--paper)", padding: "10px 12px", borderRadius: 8 }}>
                Part of <strong>{activeModule.id}</strong>.{" "}
                {activeModule.imports.length > 0
                  ? `Imports ${activeModule.imports.join(", ")}.`
                  : "Imports nothing."}{" "}
                {activeModule.usedBy.length > 0
                  ? `Used by ${activeModule.usedBy.join(", ")}.`
                  : "Used by nothing."}
              </div>
              <button className="btn btn-ghost" onClick={() => onAskModule(activeModule.id)}>
                Ask AI about this module
              </button>
              <p style={{ margin: 0, fontSize: 12, color: "var(--muted)" }}>
                Read-only. DevMap never runs your code.
              </p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
