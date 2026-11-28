import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Screen = "import" | "map" | "guide" | "evaluation";
type ModuleId = "api" | "auth" | "orders" | "users" | "db";
type MapView = "Modules" | "Dependencies" | "Entry points";
type GuideTab = "Overview" | "Dependencies" | "Key files";
type KeyFile = { name: string; lines: number; note: string };
type ModuleData = {
  id: ModuleId;
  files: number;
  summary: string;
  entryFile: string;
  imports: ModuleId[];
  keyFiles: KeyFile[];
};
type AIContext = { screen: Screen; module?: ModuleId; text?: string };
type Message = { role: "user" | "assistant"; text: string };

const moduleData: Record<ModuleId, ModuleData> = {
  api: {
    id: "api",
    files: 8,
    summary:
      "The API module receives web requests and sends them to the right part of the service.",
    entryFile: "api/index.ts",
    imports: ["auth", "orders", "users"],
    keyFiles: [
      { name: "api/index.ts", lines: 48, note: "Starts the web server and registers routes." },
      { name: "api/router.ts", lines: 92, note: "Connects request paths to module handlers." },
      { name: "api/errors.ts", lines: 41, note: "Turns application errors into clear responses." },
    ],
  },
  auth: {
    id: "auth",
    files: 6,
    summary: "The auth module handles login, checks passwords and creates access tokens.",
    entryFile: "auth/index.ts",
    imports: ["users"],
    keyFiles: [
      { name: "auth/index.ts", lines: 34, note: "Exports the login and token functions." },
      { name: "auth/login.ts", lines: 86, note: "Checks credentials and starts a session." },
      { name: "auth/tokens.ts", lines: 64, note: "Creates and validates access tokens." },
    ],
  },
  orders: {
    id: "orders",
    files: 12,
    summary: "The orders module creates orders, checks their owners and updates their status.",
    entryFile: "orders/index.ts",
    imports: ["users", "db"],
    keyFiles: [
      { name: "orders/index.ts", lines: 42, note: "Exports the order operations." },
      { name: "orders/service.ts", lines: 118, note: "Contains order creation and update logic." },
      { name: "orders/types.ts", lines: 67, note: "Defines order data and status values." },
    ],
  },
  users: {
    id: "users",
    files: 9,
    summary: "The users module manages accounts, profile details and user lookups.",
    entryFile: "users/index.ts",
    imports: ["db"],
    keyFiles: [
      { name: "users/index.ts", lines: 31, note: "Exports the account and profile functions." },
      { name: "users/service.ts", lines: 104, note: "Reads and updates user profiles." },
      { name: "users/model.ts", lines: 58, note: "Defines the user record shape." },
    ],
  },
  db: {
    id: "db",
    files: 5,
    summary:
      "The database module opens the database connection and provides reusable query helpers.",
    entryFile: "db/index.ts",
    imports: [],
    keyFiles: [
      { name: "db/index.ts", lines: 28, note: "Exports the shared database client." },
      { name: "db/connection.ts", lines: 73, note: "Opens and closes database connections." },
      { name: "db/query.ts", lines: 81, note: "Provides common query helpers." },
    ],
  },
};

const moduleIds = Object.keys(moduleData) as ModuleId[];
const usedBy = (id: ModuleId) =>
  moduleIds.filter((candidate) => moduleData[candidate].imports.includes(id));
const localModels = ["qwen3.5:9b", "granite4.2:8b", "gemma4:e4b", "qwen2.5-coder:7b"];
const recentProjects = [
  { name: "shop-backend", path: "~/projects/shop-backend", status: "Analysed 2 days ago" },
  { name: "chat-app", path: "~/projects/chat-app", status: "Analysed 1 week ago" },
  { name: "billing-api", path: "~/projects/billing-api", status: "Analysed 3 weeks ago" },
];
const graphNodes: Record<ModuleId, { x: number; y: number }> = {
  api: { x: 237, y: 24 },
  auth: { x: 90, y: 154 },
  orders: { x: 380, y: 154 },
  users: { x: 237, y: 280 },
  db: { x: 237, y: 410 },
};
const graphEdges: {
  from: ModuleId;
  to: ModuleId;
  label: string;
  path: string;
  labelX: number;
  labelY: number;
}[] = [
  {
    from: "api",
    to: "auth",
    label: "login",
    path: "M260 88 V115 H153 V154",
    labelX: 205,
    labelY: 111,
  },
  {
    from: "api",
    to: "orders",
    label: "checkout",
    path: "M300 88 V125 H443 V154",
    labelX: 375,
    labelY: 121,
  },
  {
    from: "api",
    to: "users",
    label: "profile",
    path: "M237 59 H30 V312 H237",
    labelX: 72,
    labelY: 308,
  },
  {
    from: "auth",
    to: "users",
    label: "lookup",
    path: "M153 218 V245 H270 V280",
    labelX: 212,
    labelY: 241,
  },
  {
    from: "orders",
    to: "users",
    label: "owner",
    path: "M443 218 V250 H330 V280",
    labelX: 386,
    labelY: 246,
  },
  {
    from: "orders",
    to: "db",
    label: "queries",
    path: "M485 218 V380 H350 V410",
    labelX: 414,
    labelY: 376,
  },
  { from: "users", to: "db", label: "records", path: "M285 344 V410", labelX: 285, labelY: 374 },
];

function SourcePreviewModal({
  preview,
  onClose,
}: {
  preview: { name: string; lineRange: string };
  onClose: () => void;
}) {
  useEffect(() => {
    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);
  return (
    <div className="source-overlay" role="dialog" aria-modal="true" aria-label="Source preview">
      <div className="source-modal">
        <div className="source-modal-header">
          <div>
            <p className="kicker">SOURCE PREVIEW</p>
            <h2>{preview.name}</h2>
            <p className="source-range">{preview.lineRange}</p>
          </div>
          <button onClick={onClose} aria-label="Close source preview">
            ×
          </button>
        </div>
        <div className="source-body">
          <div className="source-code-block">
            <span className="source-placeholder">
              — source lines shown here in the full build —
            </span>
          </div>
          <p className="source-readonly-note">Read-only. Code is never executed.</p>
        </div>
      </div>
    </div>
  );
}

function EvidenceTag({ type }: { type: "static" | "ai" }) {
  return (
    <span className={`evidence-tag ${type}`}>
      {type === "static" ? "STATIC ANALYSIS" : "AI GENERATED"}
    </span>
  );
}

function EvidenceLegend() {
  return (
    <p className="evidence-legend">
      <EvidenceTag type="static" />
      Static analysis: measured from the code.
      <EvidenceTag type="ai" />
      AI generated: written by the local model from those measurements.
    </p>
  );
}

function TopBar({
  screen,
  imported,
  onNavigate,
  onAsk,
}: {
  screen: Screen;
  imported: boolean;
  onNavigate: (screen: Screen) => void;
  onAsk: () => void;
}) {
  return (
    <header className="top-bar">
      <button className="brand" onClick={() => onNavigate("import")} aria-label="DevMap home">
        <span>DM</span>DevMap
      </button>
      <nav aria-label="Primary navigation">
        {(["import", "map", "guide", "evaluation"] as Screen[]).map((item) => {
          const disabled = !imported && (item === "map" || item === "guide");
          return (
            <span
              className="nav-item-tooltip"
              title={disabled ? "Import a project first" : undefined}
              key={item}
            >
              <button
                className={screen === item ? "active" : ""}
                onClick={() => onNavigate(item)}
                aria-current={screen === item ? "page" : undefined}
                aria-label={disabled ? `${item}, Import a project first` : item}
                disabled={disabled}
              >
                {item[0].toUpperCase() + item.slice(1)}
              </button>
            </span>
          );
        })}
      </nav>
      <button className="button primary top-ask" onClick={onAsk} aria-label="Open Ask AI">
        Ask AI
      </button>
    </header>
  );
}

function ScreenMarker({ children }: { children: string }) {
  return <div className="screen-marker">{children}</div>;
}

function ImportScreen({ onComplete }: { onComplete: (projectName: string) => void }) {
  const [folder, setFolder] = useState<{ name: string; path: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [model, setModel] = useState(localModels[0]);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!loading || !folder) return;
    const stepOne = window.setTimeout(() => setStep(1), 650);
    const stepTwo = window.setTimeout(() => setStep(2), 1300);
    const complete = window.setTimeout(() => onCompleteRef.current(folder.name), 2000);
    return () => {
      window.clearTimeout(stepOne);
      window.clearTimeout(stepTwo);
      window.clearTimeout(complete);
    };
  }, [loading, folder]);

  const chooseFolder = (name = "shop-backend", path = "~/projects/shop-backend") => {
    setFolder({ name, path });
    setError("");
  };
  const analyse = () => {
    if (!folder) {
      setError("Choose a project folder to continue.");
      return;
    }
    setError("");
    setStep(0);
    setLoading(true);
  };
  const openRecent = (name: string, path: string) => {
    chooseFolder(name, path);
    setStep(0);
    setLoading(true);
  };

  return (
    <>
      <ScreenMarker>1. Import repository</ScreenMarker>
      <main className="import-screen">
        <section className="import-content">
          <div>
            <p className="kicker">STATIC ANALYSIS + PLAIN-LANGUAGE GUIDANCE</p>
            <h1>Understand a new codebase in minutes</h1>
            <p className="lead">
              Map a project, follow its dependencies and learn where to start reading.
            </p>
            <div
              className={`folder-drop ${folder ? "has-folder" : ""}`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                chooseFolder();
              }}
            >
              <div>
                <strong>{folder ? folder.name : "Drop a folder here."}</strong>
                <span>{folder ? folder.path : "Your code stays on this computer."}</span>
              </div>
              <button
                className="button secondary"
                onClick={() => chooseFolder()}
                disabled={loading}
                aria-label="Choose project folder"
              >
                Choose project folder
              </button>
            </div>
            <div className="analysis-settings">
              <div>
                <label htmlFor="import-model">
                  Local model{" "}
                  <span className="offline-badge">Runs offline</span>
                </label>
                <select
                  id="import-model"
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                >
                  {localModels.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
                <p className="model-note">
                  Chosen by a recorded pilot, then frozen. Local models only; cloud models are
                  rejected.
                </p>
              </div>
              <p>Ignored folders: node_modules, .git, build</p>
              <p className="language-support-note">Supports Python and JavaScript/TypeScript.</p>
              <button className="button primary" onClick={analyse} disabled={loading}>
                {loading ? "Analysing…" : "Analyse project"}
              </button>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {loading && (
              <div className="loading-status" role="status" aria-live="polite">
                <div className="progress-track">
                  <span />
                </div>
                <ol className="loading-steps">
                  {[
                    "1. Parse files and imports",
                    "2. Build module map",
                    "3. Generate summaries (AI)",
                  ].map((label, index) => (
                    <li
                      className={index < step ? "done" : index === step ? "active" : ""}
                      key={label}
                    >
                      <span>{index < step ? "Done" : index === step ? "Active" : "Waiting"}</span>
                      {label}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
          <div className="process-steps">
            {[
              ["1. Parse", "Read files and imports", "static"],
              ["2. Map", "Group modules and dependencies", "static"],
              ["3. Explain", "Write summaries from the analysis", "ai"],
            ].map(([title, text, type]) => (
              <article key={title}>
                <EvidenceTag type={type as "static" | "ai"} />
                <h2>{title}</h2>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>
        <aside className="recent-projects">
          <div className="section-heading">
            <div>
              <p className="kicker">YOUR WORKSPACE</p>
              <h2>Recent projects</h2>
            </div>
            <span>3 projects</span>
          </div>
          <div className="recent-list">
            {recentProjects.map((project, index) => (
              <button
                onClick={() => openRecent(project.name, project.path)}
                disabled={loading}
                data-ai-context={`${project.name}, ${project.status}`}
                aria-label={`Open ${project.name}`}
                key={project.name}
              >
                <span className="row-number">0{index + 1}</span>
                <span>
                  <strong>{project.name}</strong>
                  <small>{project.path}</small>
                  <small>{project.status}</small>
                </span>
                <b aria-hidden="true">→</b>
              </button>
            ))}
          </div>
          <p className="privacy-note">
            Sample projects use hard-coded analysis data for this visual prototype.
          </p>
        </aside>
      </main>
    </>
  );
}

function FileTree({
  query,
  selected,
  onSelect,
}: {
  query: string;
  selected: ModuleId;
  onSelect: (id: ModuleId) => void;
}) {
  const normalized = query.trim().toLowerCase();
  let anyMatch = false;
  return (
    <aside className="file-tree" aria-label="Project file tree">
      <div className="panel-title">
        <h2>Files</h2>
        <span>40 total</span>
      </div>
      <div className="tree-groups">
        {moduleIds.map((id) => {
          const module = moduleData[id];
          const moduleMatches = id.includes(normalized);
          const matchingFiles = module.keyFiles.filter((file) =>
            file.name.toLowerCase().includes(normalized),
          );
          if (normalized && !moduleMatches && !matchingFiles.length) return null;
          anyMatch = true;
          const visibleFiles = normalized && !moduleMatches ? matchingFiles : module.keyFiles;
          return (
            <div className="tree-group" key={id}>
              <button
                className={`tree-folder ${selected === id ? "selected" : ""}`}
                onClick={() => onSelect(id)}
                data-ai-context={`${id} module folder`}
                data-module={id}
                aria-label={`Select ${id} module`}
              >
                <span className="folder-icon" aria-hidden="true" />
                <strong>{id}</strong>
                <small>{module.files}</small>
              </button>
              {visibleFiles.map((file) => (
                <button
                  className="tree-file"
                  onClick={() => onSelect(id)}
                  data-ai-context={`${file.name}, ${file.lines} lines`}
                  data-module={id}
                  aria-label={`Select ${file.name}`}
                  key={file.name}
                >
                  <span className="file-icon" aria-hidden="true" />
                  <span>{file.name.split("/")[1]}</span>
                </button>
              ))}
            </div>
          );
        })}
        {normalized && !anyMatch && (
          <p className="empty-state">No modules or files match “{query}”.</p>
        )}
      </div>
    </aside>
  );
}

function DependencyGraph({
  selected,
  view,
  matchingModules,
  changedModules,
  onSelect,
}: {
  selected: ModuleId;
  view: MapView;
  matchingModules: Set<ModuleId>;
  changedModules: Set<ModuleId>;
  onSelect: (id: ModuleId) => void;
}) {
  const [hovered, setHovered] = useState<ModuleId | null>(null);
  const edgeClass = (from: ModuleId, to: ModuleId) => {
    if (view !== "Dependencies")
      return matchingModules.has(from) && matchingModules.has(to) ? "normal" : "faded";
    if (from === selected) return "imports";
    if (to === selected) return "used-by";
    return "faded";
  };
  const captions: Record<MapView, string> = {
    Modules: "All analysed modules and their direct imports.",
    Dependencies:
      "Solid arrows are what the selected module imports. Dashed arrows are modules that use it.",
    "Entry points": "The application entry point is emphasised; supporting modules are faded.",
  };

  return (
    <section className="graph-section" aria-label="Dependency graph">
      <div className="summary-strip">
        <EvidenceTag type="static" /> 5 modules <span>·</span> 40 files <span>·</span> 7 imports{" "}
        <span>·</span> 1 entry point
      </div>
      <div className="graph-scroll">
        <svg
          className="dependency-graph"
          viewBox="0 0 600 500"
          role="group"
          aria-label="Module dependency diagram"
        >
          <defs>
            <marker
              id="arrow-normal"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M0 0 L8 4 L0 8 Z" />
            </marker>
          </defs>
          <g className="graph-edges">
            {graphEdges.map((edge) => (
              <g
                className={`edge ${edgeClass(edge.from, edge.to)}`}
                key={`${edge.from}-${edge.to}`}
              >
                <path d={edge.path} markerEnd="url(#arrow-normal)" />
                <rect
                  x={edge.labelX - edge.label.length * 3.2 - 5}
                  y={edge.labelY - 9}
                  width={edge.label.length * 6.4 + 10}
                  height="16"
                />
                <text x={edge.labelX} y={edge.labelY + 2}>
                  {edge.label}
                </text>
              </g>
            ))}
          </g>
          <g className="graph-nodes">
            {moduleIds.map((id) => {
              const node = graphNodes[id];
              const faded = !matchingModules.has(id) || (view === "Entry points" && id !== "api");
              const isChanged = changedModules.has(id);
              return (
                <g
                  className={`graph-node ${selected === id ? "selected" : ""} ${faded ? "faded" : ""} ${isChanged ? "changed" : ""}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Select ${id} module, ${moduleData[id].files} files`}
                  aria-pressed={selected === id}
                  onClick={() => onSelect(id)}
                  onMouseEnter={() => setHovered(id)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(id)}
                  onBlur={() => setHovered(null)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelect(id);
                    }
                  }}
                  data-ai-context={`${id} module, ${moduleData[id].files} files`}
                  data-module={id}
                  key={id}
                >
                  <rect x={node.x} y={node.y} width="126" height="64" rx="6" />
                  {view === "Entry points" && id === "api" && (
                    <>
                      <rect
                        className="entry-tag"
                        x={node.x + 18}
                        y={node.y - 12}
                        width="90"
                        height="20"
                        rx="3"
                      />
                      <text className="entry-text" x={node.x + 63} y={node.y + 2}>
                        ENTRY POINT
                      </text>
                    </>
                  )}
                  {isChanged && (
                    <>
                      <rect
                        className="changed-tag"
                        x={node.x + 68}
                        y={node.y - 12}
                        width="58"
                        height="20"
                        rx="3"
                      />
                      <text className="changed-text" x={node.x + 97} y={node.y + 2}>
                        Changed
                      </text>
                    </>
                  )}
                  <text className="node-name" x={node.x + 14} y={node.y + 29}>
                    {id}
                  </text>
                  <text className="node-count" x={node.x + 14} y={node.y + 48}>
                    {moduleData[id].files} files
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
        {hovered && (
          <div
            className="node-tooltip"
            style={{
              left: `${(graphNodes[hovered].x / 600) * 100}%`,
              top: `${((graphNodes[hovered].y + 70) / 500) * 100}%`,
            }}
            role="tooltip"
          >
            <strong>{hovered}</strong>
            <span>
              {moduleData[hovered].files} files · {moduleData[hovered].imports.length} imports
            </span>
            <span>Entry: {moduleData[hovered].entryFile}</span>
          </div>
        )}
      </div>
      <p className="graph-caption">{captions[view]}</p>
    </section>
  );
}

function ModulePanel({
  module,
  onGuide,
  onAsk,
  onPreview,
}: {
  module: ModuleData;
  onGuide: () => void;
  onAsk: () => void;
  onPreview: (name: string, lineRange: string) => void;
}) {
  const parents = usedBy(module.id);
  const isOrders = module.id === "orders";
  return (
    <aside className="module-panel">
      <div className="module-heading">
        <p className="kicker">SELECTED MODULE</p>
        <h2>{module.id}</h2>
        <div>
          <span>
            <strong>{module.files}</strong> files
          </span>
          <span>
            <strong>{module.imports.length}</strong> dependencies
          </span>
        </div>
      </div>
      <section className="summary-card">
        <div className="card-label">
          <h3>Summary</h3>
          <EvidenceTag type="ai" />
        </div>
        <p>{module.summary}</p>
        {isOrders ? (
          <div className="unsupported-claim">
            Unsupported claim: not found in code
          </div>
        ) : (
          <p className="validation-status">✓ Validated against extracted graph</p>
        )}
      </section>
      <section className="evidence-card">
        <div className="card-label">
          <h3>Evidence</h3>
          <EvidenceTag type="static" />
        </div>
        <dl>
          <div>
            <dt>Imports</dt>
            <dd>{module.imports.join(", ") || "None"}</dd>
          </div>
          <div>
            <dt>Used by</dt>
            <dd>{parents.join(", ") || "None"}</dd>
          </div>
          <div>
            <dt>Entry file</dt>
            <dd>
              <button
                className="file-link"
                onClick={() =>
                  onPreview(module.entryFile, `${module.entryFile}, lines 1-42`)
                }
              >
                {module.entryFile}
              </button>
            </dd>
          </div>
        </dl>
      </section>
      <button className="button primary full" onClick={onGuide}>
        Open module guide <span>→</span>
      </button>
      <button className="button secondary full" onClick={onAsk}>
        Ask AI about {module.id}
      </button>
    </aside>
  );
}

function MapScreen({
  projectName,
  selected,
  onSelect,
  onGuide,
  onAsk,
}: {
  projectName: string;
  selected: ModuleId;
  onSelect: (id: ModuleId) => void;
  onGuide: () => void;
  onAsk: () => void;
}) {
  const [view, setView] = useState<MapView>("Modules");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [changedModules, setChangedModules] = useState<Set<ModuleId>>(new Set());
  const [sourcePreview, setSourcePreview] = useState<{ name: string; lineRange: string } | null>(
    null,
  );
  const matchingModules = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return new Set(moduleIds);
    return new Set(
      moduleIds.filter(
        (id) =>
          id.includes(normalized) ||
          moduleData[id].keyFiles.some((file) => file.name.toLowerCase().includes(normalized)),
      ),
    );
  }, [query]);

  const rerun = () => {
    setNotice("2 files changed, 1 added, 1 removed. Unchanged modules kept their positions.");
    setChangedModules(new Set(["orders", "auth"] as ModuleId[]));
  };
  const dismissMarkings = () => {
    setChangedModules(new Set());
    setNotice("");
  };
  return (
    <>
      <ScreenMarker>2. Architecture map</ScreenMarker>
      <div className="map-heading">
        <div className="project-id">
          <span>P</span>
          <div>
            <small>PROJECT</small>
            <strong>{projectName}</strong>
          </div>
        </div>
        <EvidenceLegend />
      </div>
      <div className="map-toolbar">
        <div className="search-wrap">
          <label>
            <span className="sr-only">Search modules or files</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search modules or files"
            />
          </label>
          <span>{matchingModules.size} of 5 modules match</span>
        </div>
        <div className="view-toggles" aria-label="Graph view">
          {(["Modules", "Dependencies", "Entry points"] as MapView[]).map((item) => (
            <button
              className={view === item ? "active" : ""}
              onClick={() => setView(item)}
              aria-pressed={view === item}
              key={item}
            >
              {item}
            </button>
          ))}
        </div>
        <span
          className="locked-indicator"
          title="Module positions are saved and do not change between runs."
        >
          Layout locked
        </span>
        <button className="button secondary" onClick={rerun}>
          Re-run analysis
        </button>
        {notice && (
          <p className="toolbar-notice" role="status">
            {notice}
            {changedModules.size > 0 && (
              <button className="dismiss-markings" onClick={dismissMarkings}>
                Dismiss markings
              </button>
            )}
          </p>
        )}
      </div>
      <main className="map-screen">
        <FileTree query={query} selected={selected} onSelect={onSelect} />
        <DependencyGraph
          selected={selected}
          view={view}
          matchingModules={matchingModules}
          changedModules={changedModules}
          onSelect={onSelect}
        />
        <ModulePanel
          module={moduleData[selected]}
          onGuide={onGuide}
          onAsk={onAsk}
          onPreview={(name, lineRange) => setSourcePreview({ name, lineRange })}
        />
      </main>
      {sourcePreview && (
        <SourcePreviewModal preview={sourcePreview} onClose={() => setSourcePreview(null)} />
      )}
    </>
  );
}

function FileTable({
  files,
  module,
  highlighted,
  onPreview,
}: {
  files: KeyFile[];
  module: ModuleId;
  highlighted?: string;
  onPreview?: (name: string, lineRange: string) => void;
}) {
  return (
    <table className="file-table">
      <thead>
        <tr>
          <th>File</th>
          <th>Lines</th>
        </tr>
      </thead>
      <tbody>
        {files.map((file) => (
          <tr
            className={highlighted === file.name ? "highlighted" : ""}
            data-ai-context={`${file.name}, ${file.lines} lines: ${file.note}`}
            data-module={module}
            key={file.name}
          >
            <td>
              {onPreview ? (
                <button
                  className="file-link"
                  onClick={() =>
                    onPreview(file.name, `${file.name}, lines 1-${file.lines}`)
                  }
                >
                  {file.name}
                </button>
              ) : (
                file.name
              )}
            </td>
            <td>{file.lines}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ReadingList({ module }: { module: ModuleData }) {
  return (
    <section className="reading-order">
      <div className="card-label">
        <h2>Suggested reading order</h2>
        <EvidenceTag type="ai" />
      </div>
      <ol>
        {module.keyFiles.map((file, index) => (
          <li
            data-ai-context={`${file.name}: ${file.note}`}
            data-module={module.id}
            key={file.name}
          >
            <span>{index + 1}</span>
            <div>
              <strong>{file.name}</strong>
              <small>{file.note}</small>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function GuideMain({
  tab,
  module,
  onAsk,
  onHighlight,
  onPreview,
}: {
  tab: GuideTab;
  module: ModuleData;
  onAsk: (question?: string) => void;
  onHighlight: (file: string) => void;
  onPreview: (name: string, lineRange: string) => void;
}) {
  const [question, setQuestion] = useState("");
  const parents = usedBy(module.id);
  const isOrders = module.id === "orders";
  if (tab === "Dependencies") {
    return (
      <section className="guide-tab-card">
        <div className="card-label">
          <h2>Module relationships</h2>
          <EvidenceTag type="static" />
        </div>
        <p className="tab-intro">Direct imports found by static analysis.</p>
        <h3>Imports</h3>
        <ul className="relationship-list">
          {module.imports.length ? (
            module.imports.map((id) => (
              <li data-ai-context={`${module.id} imports ${id}`} data-module={id} key={id}>
                <strong>{id}</strong>
                <span>
                  {module.id} calls functions provided by {id}.
                </span>
              </li>
            ))
          ) : (
            <li className="empty-state">
              <strong>None</strong>
              <span>This module has no project-module imports.</span>
            </li>
          )}
        </ul>
        <h3>Used by</h3>
        <ul className="relationship-list">
          {parents.length ? (
            parents.map((id) => (
              <li data-ai-context={`${id} uses ${module.id}`} data-module={id} key={id}>
                <strong>{id}</strong>
                <span>
                  {id} calls functions provided by {module.id}.
                </span>
              </li>
            ))
          ) : (
            <li className="empty-state">
              <strong>None</strong>
              <span>No project module imports this module.</span>
            </li>
          )}
        </ul>
      </section>
    );
  }
  if (tab === "Key files") {
    return (
      <section className="guide-tab-card">
        <div className="card-label">
          <h2>Key files</h2>
          <EvidenceTag type="static" />
        </div>
        <p className="tab-intro">The three files that best explain this module.</p>
        <FileTable
          files={module.keyFiles}
          module={module.id}
          onPreview={(name, lineRange) => onPreview(name, lineRange)}
        />
      </section>
    );
  }
  return (
    <div className="overview-content">
      <section className="what-card">
        <div className="card-label">
          <h2>What this module does</h2>
          <EvidenceTag type="ai" />
        </div>
        <p>{module.summary}</p>
        {isOrders ? (
          <div className="unsupported-claim">
            Unsupported claim: not found in code
          </div>
        ) : (
          <p className="validation-status">✓ Validated against extracted graph</p>
        )}
        <div className="based-on">
          <strong>Based on</strong>
          {module.keyFiles.slice(0, 2).map((file) => (
            <button onClick={() => onHighlight(file.name)} key={file.name}>
              {file.name}
            </button>
          ))}
        </div>
      </section>
      <section className="read-block">
        <h2>How to read this module</h2>
        <dl>
          <div>
            <dt>Start here</dt>
            <dd>{module.entryFile}</dd>
          </div>
          <div>
            <dt>Then read</dt>
            <dd>{module.keyFiles[1]?.name ?? module.entryFile}</dd>
          </div>
          <div>
            <dt>Depends on</dt>
            <dd>{module.imports.join(", ") || "No project modules"}</dd>
          </div>
        </dl>
      </section>
      <ReadingList module={module} />
      <form
        className="module-question"
        onSubmit={(event) => {
          event.preventDefault();
          if (question.trim()) onAsk(question);
        }}
      >
        <label className="sr-only" htmlFor="module-question">
          Ask a question about this module
        </label>
        <input
          id="module-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Ask a question about this module"
        />
        <button className="button primary" type="submit">
          Ask
        </button>
      </form>
    </div>
  );
}

function GuideScreen({
  projectName,
  selected,
  onSelect,
  onAsk,
}: {
  projectName: string;
  selected: ModuleId;
  onSelect: (id: ModuleId) => void;
  onAsk: (question?: string) => void;
}) {
  const [tab, setTab] = useState<GuideTab>("Overview");
  const [highlighted, setHighlighted] = useState("");
  const [sourcePreview, setSourcePreview] = useState<{ name: string; lineRange: string } | null>(
    null,
  );
  const module = moduleData[selected];
  const parents = usedBy(selected);
  useEffect(() => setHighlighted(""), [selected]);
  const handlePreview = (name: string, lineRange: string) => setSourcePreview({ name, lineRange });
  return (
    <>
      <ScreenMarker>3. Module guide</ScreenMarker>
      <main className="guide-screen">
        <header className="guide-header">
          <p className="breadcrumb">
            Projects <span>/</span> {projectName} <span>/</span> {selected}
          </p>
          <div className="guide-title-row">
            <div>
              <p className="kicker">MODULE GUIDE</p>
              <h1>{selected} module</h1>
            </div>
            <EvidenceLegend />
          </div>
          <nav className="guide-tabs" aria-label="Module guide sections">
            {(["Overview", "Dependencies", "Key files"] as GuideTab[]).map((item) => (
              <button
                className={tab === item ? "active" : ""}
                onClick={() => setTab(item)}
                aria-pressed={tab === item}
                key={item}
              >
                {item}
              </button>
            ))}
          </nav>
        </header>
        <div className="guide-layout">
          <GuideMain
            tab={tab}
            module={module}
            onAsk={onAsk}
            onHighlight={setHighlighted}
            onPreview={handlePreview}
          />
          <aside className="guide-evidence">
            <div className="section-heading">
              <div>
                <p className="kicker">SOURCE MATERIAL</p>
                <h2>Evidence from analysis</h2>
              </div>
              <EvidenceTag type="static" />
            </div>
            <FileTable
              files={module.keyFiles}
              module={selected}
              highlighted={highlighted}
              onPreview={handlePreview}
            />
            <div className="evidence-lists">
              <div>
                <h3>Imports</h3>
                <p>{module.imports.join(", ") || "None"}</p>
              </div>
              <div>
                <h3>Used by</h3>
                <p>{parents.join(", ") || "None"}</p>
              </div>
            </div>
          </aside>
        </div>
        {module.imports.length > 0 && (
          <button
            className="next-module"
            onClick={() => {
              onSelect(module.imports[0]);
              setTab("Overview");
            }}
          >
            Next module to read <strong>{module.imports[0]}</strong> →
          </button>
        )}
      </main>
      {sourcePreview && (
        <SourcePreviewModal preview={sourcePreview} onClose={() => setSourcePreview(null)} />
      )}
    </>
  );
}

function EvaluationScreen() {
  const rows = [
    [
      "Dependency accuracy",
      "Precision, recall, and F1 of detected imports against a fixed reference set",
      "Review against a fixed reference set",
    ],
    [
      "Hallucination rate",
      "Unsupported claims in AI-generated summaries not traceable to analysed code",
      "Blind source-to-summary review",
    ],
    [
      "Layout stability",
      "No unchanged node moves after a one-file change",
      "Repeat the same analysis with one file added, one removed",
    ],
    [
      "Task time and correctness",
      "Time to complete a navigation task and correctness of the answer",
      "Timed user study with first-time readers",
    ],
    [
      "Usability",
      "System Usability Scale (SUS) score, target 68 or above",
      "Post-session SUS questionnaire",
    ],
  ];
  return (
    <>
      <ScreenMarker>4. Evaluation</ScreenMarker>
      <main className="evaluation-screen">
        <p className="kicker">PROTOTYPE EVALUATION</p>
        <h1>Evaluation criteria</h1>
        <p className="lead">Criteria are fixed before testing and do not change.</p>
        <div className="evaluation-card">
          <table>
            <thead>
              <tr>
                <th>Criterion</th>
                <th>What is measured</th>
                <th>Method</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([criterion, measured, method]) => (
                <tr key={criterion}>
                  <th>{criterion}</th>
                  <td>{measured}</td>
                  <td>{method}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}

function buildAnswer(question: string, context: AIContext): string {
  const module = context.module ? moduleData[context.module] : undefined;
  if (!module)
    return "The analysed project contains five modules. Select a module to get an answer grounded in its saved project data.";
  if (question.toLowerCase().includes("break")) {
    const parents = usedBy(module.id);
    return `Changes to ${module.id} could affect ${parents.join(", ") || "no importing project modules"}. Check its public exports and the listed callers before editing.`;
  }
  if (question.toLowerCase().includes("start"))
    return `Start with ${module.entryFile}, then read ${module.keyFiles[1]?.name ?? module.entryFile}. This follows the module's entry point into its main implementation.`;
  const imports = module.imports.length ? module.imports.join(", ") : "no other project modules";
  return `${module.summary} It starts at ${module.entryFile} and imports ${imports}. These facts come from the saved static analysis.`;
}

function AIPanel({ context, onClose }: { context: AIContext; onClose: () => void }) {
  const initialQuestion = context.text
    ? `Explain this: “${context.text.slice(0, 100)}”`
    : `Explain the ${context.module ?? "project"} context.`;
  const [messages, setMessages] = useState<Message[]>([
    { role: "user", text: initialQuestion },
    { role: "assistant", text: buildAnswer(initialQuestion, context) },
  ]);
  const [input, setInput] = useState("");
  const [model, setModel] = useState(localModels[0]);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);
  const sendQuestion = (question: string) => {
    const trimmed = question.trim();
    if (!trimmed) return;
    setMessages((current) => [
      ...current,
      { role: "user", text: trimmed },
      { role: "assistant", text: buildAnswer(trimmed, context) },
    ]);
    setInput("");
  };
  const sources = context.module
    ? moduleData[context.module].keyFiles.slice(0, 2)
    : moduleData.api.keyFiles.slice(0, 2);
  return (
    <aside className="ai-panel" aria-label="Ask AI panel">
      <header>
        <div>
          <p className="kicker">DEVMAP ASSISTANT</p>
          <h2>Ask AI</h2>
        </div>
        <button onClick={onClose} aria-label="Close Ask AI panel">
          ×
        </button>
      </header>
      <div className="model-control">
        <label htmlFor="ai-model">
          Local model{" "}
          <span className="offline-badge">Runs offline</span>
        </label>
        <select id="ai-model" value={model} onChange={(event) => setModel(event.target.value)}>
          {localModels.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <p className="model-note">
          Chosen by a recorded pilot, then frozen. Local models only; cloud models are rejected.
        </p>
        <p>Running locally. No code leaves this computer.</p>
      </div>
      <p className="ai-notice">Answers are limited to the analysed project data.</p>
      <dl className="ai-context">
        <div>
          <dt>Screen</dt>
          <dd>{context.screen}</dd>
        </div>
        <div>
          <dt>Module</dt>
          <dd>{context.module ?? "Project"}</dd>
        </div>
        {context.text && (
          <div>
            <dt>Context</dt>
            <dd>“{context.text.slice(0, 100)}”</dd>
          </div>
        )}
      </dl>
      <div className="conversation" aria-live="polite">
        {messages.map((message, index) => (
          <div className={`message ${message.role}`} key={`${message.role}-${index}`}>
            <strong>{message.role === "user" ? "You" : "AI"}</strong>
            <p>{message.text}</p>
            {message.role === "assistant" && (
              <div className="message-sources">
                <span>Sources</span>
                {sources.map((file) => (
                  <span className="file-chip" key={file.name}>
                    {file.name}
                  </span>
                ))}
                <EvidenceTag type="ai" />
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="suggestions" aria-label="Suggested questions">
        {[
          "Where should I start reading?",
          "What does this module depend on?",
          "What would break if this module changed?",
        ].map((question) => (
          <button onClick={() => sendQuestion(question)} key={question}>
            {question}
          </button>
        ))}
      </div>
      <form
        className="ai-form"
        onSubmit={(event) => {
          event.preventDefault();
          sendQuestion(input);
        }}
      >
        <label className="sr-only" htmlFor="ai-follow-up">
          Ask a follow-up question
        </label>
        <textarea
          id="ai-follow-up"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask a follow-up question"
          rows={2}
        />
        <button className="button primary" type="submit">
          Send
        </button>
      </form>
    </aside>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("import");
  const [selected, setSelected] = useState<ModuleId>("orders");
  const [projectName, setProjectName] = useState("");
  const [aiContext, setAIContext] = useState<AIContext | null>(null);
  const [selectionPrompt, setSelectionPrompt] = useState<{
    x: number;
    y: number;
    text: string;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    context: AIContext;
  } | null>(null);
  const navigate = useCallback((next: Screen) => setScreen(next), []);
  const completeImport = useCallback((name: string) => {
    setProjectName(name);
    setScreen("map");
  }, []);
  const openAI = useCallback(
    (context: Partial<AIContext> = {}) => {
      setAIContext({ screen, module: selected, ...context });
      setContextMenu(null);
      setSelectionPrompt(null);
    },
    [screen, selected],
  );

  useEffect(() => {
    const handleSelection = () => {
      const selection = window.getSelection();
      const text = selection?.toString().trim();
      if (!selection || !text || selection.rangeCount === 0) {
        setSelectionPrompt(null);
        return;
      }
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      setSelectionPrompt({
        x: Math.min(rect.right + 8, window.innerWidth - 90),
        y: Math.max(rect.top - 6, 8),
        text,
      });
    };
    document.addEventListener("mouseup", handleSelection);
    return () => document.removeEventListener("mouseup", handleSelection);
  }, []);
  const handleContextMenu = (event: React.MouseEvent) => {
    const selection = window.getSelection()?.toString().trim();
    const target = (event.target as Element).closest("[data-ai-context]");
    if (!selection && !target) return;
    event.preventDefault();
    const module = target?.getAttribute("data-module") as ModuleId | null;
    const text = selection || target?.getAttribute("data-ai-context") || "";
    setContextMenu({
      x: Math.min(event.clientX, window.innerWidth - 200),
      y: Math.min(event.clientY, window.innerHeight - 60),
      context: { screen, module: module ?? selected, text },
    });
  };

  return (
    <div
      className="app-shell"
      onContextMenu={handleContextMenu}
      onClick={() => setContextMenu(null)}
    >
      <div className="app-frame">
        <TopBar
          screen={screen}
          imported={Boolean(projectName)}
          onNavigate={navigate}
          onAsk={() => openAI()}
        />
        {screen === "import" && <ImportScreen onComplete={completeImport} />}
        {screen === "map" && (
          <MapScreen
            projectName={projectName}
            selected={selected}
            onSelect={setSelected}
            onGuide={() => setScreen("guide")}
            onAsk={() => openAI({ module: selected })}
          />
        )}
        {screen === "guide" && (
          <GuideScreen
            projectName={projectName}
            selected={selected}
            onSelect={setSelected}
            onAsk={(question) => openAI({ module: selected, text: question })}
          />
        )}
        {screen === "evaluation" && <EvaluationScreen />}
      </div>
      {selectionPrompt && (
        <button
          className="selection-ask"
          style={{ left: selectionPrompt.x, top: selectionPrompt.y }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            openAI({ text: selectionPrompt.text });
          }}
        >
          Ask AI
        </button>
      )}
      {contextMenu && (
        <div
          className="context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          role="menu"
          onClick={(event) => event.stopPropagation()}
        >
          <button role="menuitem" onClick={() => openAI(contextMenu.context)}>
            Ask AI about this
          </button>
        </div>
      )}
      {aiContext && (
        <AIPanel
          key={`${aiContext.screen}-${aiContext.module}-${aiContext.text}`}
          context={aiContext}
          onClose={() => setAIContext(null)}
        />
      )}
    </div>
  );
}
