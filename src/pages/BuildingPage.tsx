export function BuildingPage({ projectName }: { projectName: string }) {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 32,
        background: "var(--paper)",
      }}
    >
      <div
        className="card"
        role="status"
        aria-live="polite"
        style={{
          width: "100%",
          maxWidth: 480,
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          <span className="brand-badge">DM</span>
          <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 15 }}>
            DevMap
          </span>
        </div>
        <h1 style={{ fontSize: 28 }}>Building your map</h1>
        <p style={{ margin: 0, color: "var(--muted)", fontSize: 14.5 }}>
          Reading Python files and import links in <strong>{projectName}</strong>. Nothing is
          uploaded or executed.
        </p>
        <div className="indeterminate-track" aria-label="Analysis in progress">
          <div className="indeterminate-bar" />
        </div>
      </div>
    </main>
  );
}
