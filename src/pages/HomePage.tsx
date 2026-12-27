import { useState } from "react";
import type { RecentProject } from "../types";
import type { UpdaterStatus } from "../vite-env";

export function HomePage({
  recentProjects,
  error,
  showBrowserPreview,
  updaterStatus,
  onChooseFolder,
  onOpenPath,
  onUseSample,
}: {
  recentProjects: RecentProject[];
  error: string;
  showBrowserPreview: boolean;
  updaterStatus?: UpdaterStatus;
  onChooseFolder: () => void;
  onOpenPath: (path: string, name: string) => void;
  onUseSample: () => void;
}) {
  const [dragOver, setDragOver] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const droppedPath = window.devmap?.pathForFile ? window.devmap.pathForFile(file) : "";
    if (droppedPath) {
      const entry = e.dataTransfer.items?.[0]?.webkitGetAsEntry?.();
      let projectPath = droppedPath;
      if (entry?.isFile) {
        if (!file.name.toLowerCase().endsWith(".py")) return;
        const separator = Math.max(droppedPath.lastIndexOf("/"), droppedPath.lastIndexOf("\\"));
        if (separator < 0) return;
        projectPath = droppedPath.slice(0, separator === 0 || droppedPath[separator - 1] === ":" ? separator + 1 : separator);
      }
      const parts = projectPath.replace(/\\/g, "/").split("/");
      const name = parts[parts.length - 1] || projectPath;
      onOpenPath(projectPath, name);
    }
  };

  return (
    <main className="home-screen">
      <div className="home-grid">
        <section style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
              <span className="brand-badge">DM</span>
              <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 17 }}>
                DevMap
              </span>
            </div>

            {updaterStatus?.state === "downloading" && (
              <span className="pill mono" style={{ fontSize: 12 }}>
                Updating {updaterStatus.percent}%...
              </span>
            )}
            {updaterStatus?.state === "available" && (
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => window.devmap?.updater?.downloadUpdate()}
              >
                Update app v{updaterStatus.version}
              </button>
            )}
            {updaterStatus?.state === "downloaded" && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => window.devmap?.updater?.installUpdate()}
              >
                Restart to update v{updaterStatus.version}
              </button>
            )}
          </div>

          <h1>Open a project. See how it fits together.</h1>

          <p style={{ color: "var(--muted)", margin: 0, maxWidth: 480, fontSize: 16 }}>
            DevMap reads a Python project, draws its modules and the links between them, and lets
            you ask where to start. Nothing is uploaded.
          </p>

          <div
            className={`drop-card ${dragOver ? "drag-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
          >
            <p style={{ margin: 0, fontSize: 14.5 }}>
              <strong>Drop a project folder or Python file here</strong> or choose a folder from your computer. Dropping a file opens its containing folder.
            </p>
            <button className="btn btn-primary" onClick={onChooseFolder}>
              Choose project folder
            </button>
          </div>

          <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)" }}>
            Supports Python projects for now. Skips node_modules, .git, build folders and .env files.
          </p>

          <div
            className="card"
            style={{
              marginTop: 12,
              padding: "10px 14px",
              borderRadius: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 14,
              alignSelf: "flex-start",
              fontSize: 13,
            }}
          >
            <span style={{ color: "var(--muted)" }}>
              {showBrowserPreview
                ? "Browser preview. Folders are read locally, never uploaded."
                : "Folders are read locally, never uploaded."}
            </span>
            <button
              className="btn btn-ghost btn-sm"
              style={{ borderColor: "var(--ink)" }}
              onClick={onUseSample}
            >
              Use sample project
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rule-bad"
              style={{
                background: "var(--bad-bg)",
                color: "var(--bad)",
                padding: "10px 14px",
                borderRadius: 8,
                fontSize: 13.5,
              }}
            >
              {error}
            </div>
          )}
        </section>

        <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <section className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h3>How to read what you see</h3>
            <div className="rule-fact">
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>Solid teal line</div>
              <div style={{ color: "var(--muted)", fontSize: 13 }}>
                Measured from the code, such as &quot;orders imports db&quot;.
              </div>
            </div>
            <div className="rule-ai">
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>Dashed amber line</div>
              <div style={{ color: "var(--muted)", fontSize: 13 }}>
                Written by the local AI model, then checked against the measurements.
              </div>
            </div>
            <div className="rule-bad">
              <div style={{ fontWeight: 600, fontSize: 13.5, color: "var(--bad)" }}>
                Dashed red line
              </div>
              <div style={{ color: "var(--muted)", fontSize: 13 }}>
                A statement DevMap could not confirm in the code.
              </div>
            </div>
          </section>

          <section className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h3>Recent projects</h3>
            {recentProjects.length === 0 ? (
              <p style={{ margin: 0, color: "var(--muted)", fontSize: 13.5 }}>
                Projects you open will appear here.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {recentProjects.slice(0, 5).map((p) => (
                  <button
                    key={p.path}
                    onClick={() => onOpenPath(p.path, p.name)}
                    style={{
                      textAlign: "left",
                      padding: "8px 10px",
                      borderRadius: 8,
                      border: "1px solid var(--line)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{p.name}</div>
                      <div
                        className="mono"
                        style={{
                          fontSize: 11.5,
                          color: "var(--muted)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {p.path}
                      </div>
                    </div>
                    {p.modules !== undefined && (
                      <span className="pill">{p.modules} modules</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
