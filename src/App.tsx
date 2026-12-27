import { useCallback, useEffect, useMemo, useState } from "react";
import { answerStructuralQuestion } from "./ai";
import { buildAnalysisData, LOCAL_MODELS, moduleForPath } from "./analysis";
import { summarizeModule } from "./moduleSummary";
import { ChatPanel } from "./components/ChatPanel";
import { CommandPalette } from "./components/CommandPalette";
import { RailIcon, SearchIcon } from "./icons";
import { BuildingPage } from "./pages/BuildingPage";
import { ExplorerPage } from "./pages/ExplorerPage";
import { HomePage } from "./pages/HomePage";
import { MapPage } from "./pages/MapPage";
import { ModulesPage } from "./pages/ModulesPage";
import { OverviewPage } from "./pages/OverviewPage";
import {
  AskAiPage,
  ExportPage,
  HealthPage,
  HelpPage,
  LinksPage,
  ProjectsPage,
  SettingsPage,
  SummariesPage,
  SymbolsPage,
} from "./pages/WorkbenchPages";
import { SAMPLE_ANALYSIS, SAMPLE_PROJECT_INFO, SAMPLE_SOURCES } from "./sampleProject";
import type {
  AnalysisState,
  ChatMessage,
  CodeSize,
  ModuleId,
  ModuleSummaryEntry,
  RailPageId,
  RecentProject,
  ScreenId,
  SettingsState,
} from "./types";
import type { UpdaterStatus } from "./vite-env";

const STORAGE_RECENT = "devmap.recentProjects.v1";
const STORAGE_SETTINGS = "devmap.settings.v1";
const STORAGE_AI_OPEN = "devmap.aiPanelOpen.v1";

const TOP_RAIL: { id: RailPageId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "explorer", label: "Explorer" },
  { id: "map", label: "Map" },
  { id: "modules", label: "Modules" },
  { id: "links", label: "Links" },
  { id: "symbols", label: "Symbols" },
  { id: "health", label: "Health" },
  { id: "summaries", label: "Summaries" },
];

const BOTTOM_RAIL: { id: RailPageId; label: string }[] = [
  { id: "ask", label: "Ask AI" },
  { id: "export", label: "Export" },
  { id: "projects", label: "Projects" },
  { id: "settings", label: "Settings" },
  { id: "help", label: "Help" },
];

function loadRecentProjects(): RecentProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_RECENT);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadSettings(): SettingsState {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        theme: parsed.theme === "light" || parsed.theme === "dark" ? parsed.theme : "system",
        codeSize: parsed.codeSize === "small" || parsed.codeSize === "large" ? parsed.codeSize : "medium",
        model: typeof parsed.model === "string" && LOCAL_MODELS.includes(parsed.model) ? parsed.model : LOCAL_MODELS[0],
      };
    }
  } catch {
    // ignore
  }
  return { theme: "system", codeSize: "medium", model: LOCAL_MODELS[0] };
}

function loadAiOpen(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_AI_OPEN);
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
}

const CODE_SIZE_PX: Record<CodeSize, string> = {
  small: "12px",
  medium: "13px",
  large: "14.5px",
};

export default function App() {
  const [screen, setScreen] = useState<ScreenId>("home");
  const [project, setProject] = useState<{ name: string; path: string } | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisState | null>(null);
  const [homeError, setHomeError] = useState("");
  const [buildingName, setBuildingName] = useState("");

  const [recentProjects, setRecentProjects] = useState<RecentProject[]>(loadRecentProjects);
  const [settings, setSettings] = useState<SettingsState>(loadSettings);
  const [aiOpen, setAiOpen] = useState<boolean>(loadAiOpen);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [selectedModule, setSelectedModule] = useState<ModuleId>("");
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [sourceCache, setSourceCache] = useState<Record<string, string[]>>({});
  const [sourceErrors, setSourceErrors] = useState<Record<string, string>>({});
  const [loadingPath, setLoadingPath] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [moduleSummaries, setModuleSummaries] = useState<Record<ModuleId, ModuleSummaryEntry>>({});
  const [generatingSummaries, setGeneratingSummaries] = useState(false);
  const [updaterStatus, setUpdaterStatus] = useState<UpdaterStatus>({ state: "idle" });

  useEffect(() => {
    const updater = window.devmap?.updater;
    if (!updater) return;
    updater.getStatus?.().then(setUpdaterStatus).catch(() => {});
    return updater.onStatus(setUpdaterStatus);
  }, []);

  // Persist settings & apply data-theme and --code-size
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", settings.theme);
    document.documentElement.style.setProperty("--code-size", CODE_SIZE_PX[settings.codeSize]);
    try {
      localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_AI_OPEN, String(aiOpen));
    } catch {
      // ignore
    }
  }, [aiOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_RECENT, JSON.stringify(recentProjects));
    } catch {
      // ignore
    }
  }, [recentProjects]);

  // Global keyboard shortcuts: Ctrl+K / Ctrl+P for palette, Ctrl+J for Ask AI panel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!analysis || screen === "home" || screen === "building") return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (e.key.toLowerCase() === "k" || e.key.toLowerCase() === "p")) {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (mod && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setAiOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [analysis, screen]);

  const runAnalysis = useCallback(async (folderPath: string, folderName: string) => {
    setHomeError("");
    setBuildingName(folderName);
    const prevScreen = screen;
    setScreen("building");

    try {
      const result = await window.devmap.analyseFolder(folderPath);
      const next = buildAnalysisData(result);
      if (next.moduleIds.length === 0) {
        setHomeError("No readable Python source files were found in that folder.");
        setScreen(prevScreen === "building" ? "home" : "home");
        return;
      }

      const resolvedName = result.project?.name || folderName;
      const resolvedPath = result.project?.root_path || folderPath;

      setProject({ name: resolvedName, path: resolvedPath });
      setAnalysis(next);
      setSelectedModule(next.readingOrder[0] ?? next.moduleIds[0]);
      setOpenTabs([]);
      setActiveTab(null);
      setSourceCache({});
      setSourceErrors({});
      setMessages([]);
      setModuleSummaries({});
      setGeneratingSummaries(false);
      setRecentProjects((prev) => {
        const entry: RecentProject = {
          name: resolvedName,
          path: resolvedPath,
          lastOpened: new Date().toISOString(),
          modules: next.moduleIds.length,
          files: next.totalFiles,
        };
        return [entry, ...prev.filter((p) => p.path !== resolvedPath)].slice(0, 12);
      });
      setScreen("overview");
    } catch (err) {
      setHomeError(err instanceof Error ? err.message : "The folder could not be analysed.");
      setScreen("home");
    }
  }, [screen]);

  const chooseFolder = useCallback(async () => {
    setHomeError("");
    if (typeof window.devmap === "undefined") {
      setHomeError("Folder picker requires the Electron desktop window. Use the sample project below to preview.");
      return;
    }
    try {
      const chosen = await window.devmap.chooseFolder();
      if (chosen) {
        await runAnalysis(chosen.path, chosen.name);
      }
    } catch (err) {
      setHomeError(err instanceof Error ? err.message : "Could not open the folder picker.");
    }
  }, [runAnalysis]);

  const useSampleProject = useCallback(() => {
    const next = buildAnalysisData(SAMPLE_ANALYSIS);
    setHomeError("");
    setProject(SAMPLE_PROJECT_INFO);
    setAnalysis(next);
    setSelectedModule(next.readingOrder[0] ?? next.moduleIds[0]);
    setOpenTabs([]);
    setActiveTab(null);
    setSourceCache(SAMPLE_SOURCES);
    setSourceErrors({});
    setMessages([]);
    setModuleSummaries({});
    setGeneratingSummaries(false);
    setScreen("overview");
  }, []);

  const openFile = useCallback(
    (path: string) => {
      setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
      setActiveTab(path);
      setSelectedModule(moduleForPath(path));
      setScreen("explorer");

      if (sourceCache[path]) return;

      if (project?.path === SAMPLE_PROJECT_INFO.path) {
        setSourceCache((prev) => ({
          ...prev,
          [path]: SAMPLE_SOURCES[path] ?? [`# Sample preview for ${path}`],
        }));
        return;
      }

      setLoadingPath(path);
      window.devmap
        .getSource({ path, start_line: 1, end_line: 5000 })
        .then((res) => {
          setSourceCache((prev) => ({ ...prev, [path]: res.lines }));
          setSourceErrors((prev) => {
            const copy = { ...prev };
            delete copy[path];
            return copy;
          });
        })
        .catch((err: unknown) => {
          setSourceErrors((prev) => ({
            ...prev,
            [path]: err instanceof Error ? err.message : "Could not load source lines.",
          }));
        })
        .finally(() => {
          setLoadingPath((curr) => (curr === path ? null : curr));
        });
    },
    [sourceCache, project?.path],
  );

  const closeTab = useCallback(
    (path: string) => {
      setOpenTabs((prev) => {
        const next = prev.filter((t) => t !== path);
        if (activeTab === path) {
          setActiveTab(next.length > 0 ? next[next.length - 1] : null);
        }
        return next;
      });
    },
    [activeTab],
  );

  const openModuleDetails = useCallback((id: ModuleId) => {
    setSelectedModule(id);
    setScreen("modules");
  }, []);

  const contextModule = useMemo(() => {
    if (screen === "explorer" && activeTab) {
      return moduleForPath(activeTab);
    }
    return selectedModule || undefined;
  }, [screen, activeTab, selectedModule]);

  const askQuestion = useCallback(
    (question: string, openPanel = false) => {
      if (!analysis) return;
      if (openPanel && screen !== "ask") setAiOpen(true);
      const userMsg: ChatMessage = {
        id: `${Date.now()}-u-${Math.random()}`,
        role: "user",
        text: question,
      };
      setMessages((prev) => [...prev, userMsg]);

      const canUseBackendChat =
        typeof window.devmap?.askChat === "function" &&
        project?.path !== SAMPLE_PROJECT_INFO.path;

      if (canUseBackendChat) {
        window.devmap
          .askChat!({
            question,
            project_id: analysis.raw.project?.id,
            focus_file: activeTab ?? undefined,
            model: settings.model,
          })
          .then((res) => {
            const assistantMsg: ChatMessage = {
              id: `${Date.now()}-a-${Math.random()}`,
              role: "assistant",
              text: res.answer,
              tone: res.fallback_used ? "fact" : "ai",
              tag: res.fallback_used ? "Graph-grounded fallback" : "Graph-validated (Ollama)",
              validation: res.validation,
            };
            setMessages((prev) => [...prev, assistantMsg]);
          })
          .catch(() => {
            const answer = answerStructuralQuestion(question, analysis, contextModule);
            setMessages((prev) => [
              ...prev,
              { id: `${Date.now()}-a-${Math.random()}`, role: "assistant", ...answer },
            ]);
          });
        return;
      }

      const answer = answerStructuralQuestion(question, analysis, contextModule);
      const assistantMsg: ChatMessage = {
        id: `${Date.now()}-a-${Math.random()}`,
        role: "assistant",
        ...answer,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    },
    [analysis, contextModule, screen, project?.path, activeTab, settings.model],
  );

  const generateModuleSummary = useCallback(
    async (moduleId: ModuleId) => {
      if (!analysis) return;
      const mod = analysis.moduleData[moduleId];
      if (!mod) return;

      setModuleSummaries((prev) => ({
        ...prev,
        [moduleId]: { status: "generating" },
      }));

      const fileList = mod.files.map((f) => f.path).join(", ");
      const question =
        `Summarize the '${moduleId}' module (files: ${fileList}) in two short parts:\n` +
        `1. Per file: a brief line per file explaining what happens in it.\n` +
        `2. Flow: 2-3 sentences explaining the overall execution/data flow between these files and connected modules.`;
      const focusFile = mod.entryFiles[0] ?? mod.files[0]?.path;
      const canUseBackendChat =
        typeof window.devmap?.askChat === "function" &&
        project?.path !== SAMPLE_PROJECT_INFO.path;

      if (canUseBackendChat) {
        try {
          const res = await window.devmap.askChat!({
            question,
            project_id: analysis.raw.project?.id,
            focus_file: focusFile,
            summary_files: mod.files.map((file) => file.path),
            model: settings.model,
          });
          setModuleSummaries((prev) => ({
            ...prev,
            [moduleId]: {
              status: "done",
              text: res.answer,
              tone: res.fallback_used ? "fact" : "ai",
              tag: res.fallback_used ? "Graph-grounded fallback" : `AI · ${res.model}`,
              validation: res.validation,
            },
          }));
          return;
        } catch {
          // fall back to local graph summary below
        }
      }

      setModuleSummaries((prev) => ({
        ...prev,
        [moduleId]: {
          status: "done",
          text: summarizeModule(analysis, moduleId),
          tone: "fact",
          tag: "Measured from the code",
        },
      }));
    },
    [analysis, project?.path, settings.model],
  );

  const generateAllSummaries = useCallback(async () => {
    if (!analysis || generatingSummaries) return;
    setGeneratingSummaries(true);
    try {
      for (const id of analysis.moduleIds) {
        await generateModuleSummary(id);
      }
    } finally {
      setGeneratingSummaries(false);
    }
  }, [analysis, generatingSummaries, generateModuleSummary]);

  if (screen === "home" || !analysis || !project) {
    if (screen === "building") {
      return <BuildingPage projectName={buildingName} />;
    }
    return (
      <HomePage
        recentProjects={recentProjects}
        error={homeError}
        showBrowserPreview={typeof window.devmap === "undefined"}
        updaterStatus={updaterStatus}
        onChooseFolder={chooseFolder}
        onOpenPath={runAnalysis}
        onUseSample={useSampleProject}
      />
    );
  }

  if (screen === "building") {
    return <BuildingPage projectName={buildingName} />;
  }

  const activeFileLines = activeTab ? sourceCache[activeTab]?.length : undefined;
  const showSideAi = aiOpen && screen !== "ask";

  return (
    <div className="workbench">
      {/* Top bar (46px) */}
      <header className="topbar">
        <button
          className="brand-btn"
          onClick={() => setScreen("overview")}
          aria-label="DevMap overview"
        >
          <span className="brand-badge">DM</span>
          <span>DevMap</span>
        </button>

        <button
          className="search-trigger"
          onClick={() => setPaletteOpen(true)}
          aria-label="Search files, modules and pages"
        >
          <span className="search-trigger-left">
            <SearchIcon size={14} />
            <span>Search files, modules and pages</span>
          </span>
          <span className="keycap">Ctrl K</span>
        </button>

        <div className="topbar-actions">
          {updaterStatus.state === "downloading" && (
            <span className="pill mono" style={{ fontSize: 12 }}>
              Updating {updaterStatus.percent}%...
            </span>
          )}
          {updaterStatus.state === "available" && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => window.devmap?.updater?.downloadUpdate()}
            >
              Update app v{updaterStatus.version}
            </button>
          )}
          {updaterStatus.state === "downloaded" && (
            <button
              className="btn btn-primary btn-sm"
              onClick={() => window.devmap?.updater?.installUpdate()}
            >
              Restart to update v{updaterStatus.version}
            </button>
          )}
          <button className="btn btn-ghost btn-sm" onClick={chooseFolder}>
            Open project
          </button>
          {screen !== "ask" && <button
            className="btn btn-teal btn-sm"
            onClick={() => {
              setAiOpen((prev) => !prev);
            }}
            aria-pressed={showSideAi}
          >
            Ask AI
          </button>}
        </div>
      </header>

      {/* Body */}
      <div className="workbench-body">
        {/* Left rail (78px) */}
        <nav className="left-rail" aria-label="Workspace navigation">
          {TOP_RAIL.map((item) => {
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                className={`rail-item ${active ? "active" : ""}`}
                onClick={() => setScreen(item.id)}
                aria-current={active ? "page" : undefined}
              >
                <RailIcon id={item.id} />
                <span>{item.label}</span>
              </button>
            );
          })}
          <div className="rail-divider" role="separator" />
          {BOTTOM_RAIL.map((item) => {
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                className={`rail-item ${active ? "active" : ""}`}
                onClick={() => setScreen(item.id)}
                aria-current={active ? "page" : undefined}
              >
                <RailIcon id={item.id} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Main scrollable area */}
        <main className={`main-scroll ${screen === "explorer" ? "explorer-mode" : ""}`}>
          {screen === "overview" && (
            <OverviewPage
              projectName={project.name}
              analysis={analysis}
              summaries={moduleSummaries}
              onOpenModule={openModuleDetails}
              onOpenSummaries={() => setScreen("summaries")}
            />
          )}
          {screen === "explorer" && (
            <ExplorerPage
              projectName={project.name}
              analysis={analysis}
              openTabs={openTabs}
              activeTab={activeTab}
              sourceCache={sourceCache}
              sourceErrors={sourceErrors}
              loadingPath={loadingPath}
              onOpenFile={openFile}
              onCloseTab={closeTab}
              onAskModule={(modId) => askQuestion(`Explain ${modId}`, true)}
            />
          )}
          {screen === "map" && (
            <MapPage
              analysis={analysis}
              selectedModule={selectedModule}
              onSelectModule={setSelectedModule}
              onOpenModuleDetails={openModuleDetails}
              onAskQuestion={(q) => askQuestion(q, true)}
            />
          )}
          {screen === "modules" && (
            <ModulesPage
              analysis={analysis}
              selectedModule={selectedModule}
              onSelectModule={setSelectedModule}
              onOpenFile={openFile}
              onAskQuestion={(q) => askQuestion(q, true)}
            />
          )}
          {screen === "links" && (
            <LinksPage analysis={analysis} onOpenModule={openModuleDetails} />
          )}
          {screen === "symbols" && (
            <SymbolsPage analysis={analysis} onOpenFile={openFile} />
          )}
          {screen === "health" && <HealthPage analysis={analysis} />}
          {screen === "summaries" && (
            <SummariesPage
              analysis={analysis}
              model={settings.model}
              summaries={moduleSummaries}
              generating={generatingSummaries}
              onGenerateAll={generateAllSummaries}
              onGenerateOne={generateModuleSummary}
              onOpenModule={openModuleDetails}
            />
          )}
          {screen === "ask" && (
            <AskAiPage
              analysis={analysis}
              projectName={project.name}
              contextModule={contextModule}
              messages={messages}
              onAsk={(q) => askQuestion(q, false)}
              onClear={() => setMessages([])}
              onOpenModule={openModuleDetails}
              onOpenFile={openFile}
            />
          )}
          {screen === "export" && (
            <ExportPage projectName={project.name} analysis={analysis} />
          )}
          {screen === "projects" && (
            <ProjectsPage
              currentPath={project.path}
              recentProjects={recentProjects}
              onReanalyse={runAnalysis}
              onRemove={(path) =>
                setRecentProjects((prev) => prev.filter((p) => p.path !== path))
              }
              onOpenNewFolder={chooseFolder}
              onBackToStart={() => setScreen("home")}
            />
          )}
          {screen === "settings" && (
            <SettingsPage settings={settings} onChange={setSettings} />
          )}
          {screen === "help" && <HelpPage />}
        </main>

        {/* Right Ask AI panel (380px) */}
        {showSideAi && (
          <aside className="ai-panel" aria-label="Ask AI panel">
            <ChatPanel
              analysis={analysis}
              projectName={project.name}
              contextModule={contextModule}
              messages={messages}
              onAsk={(q) => askQuestion(q, false)}
              onClear={() => setMessages([])}
              onOpenModule={openModuleDetails}
              onOpenFile={openFile}
              onHide={() => setAiOpen(false)}
            />
          </aside>
        )}
      </div>

      {/* Status bar (26px) */}
      <footer className="statusbar">
        <div className="statusbar-left">
          <span className="status-dot" aria-hidden="true" />
          <span>Working offline · nothing leaves this computer</span>
        </div>
        <div className="statusbar-right">
          {screen === "explorer" && activeTab && (
            <span>
              Python · {activeFileLines ?? 0} lines · Read-only ·
            </span>
          )}
          <span>
            {project.name} · {settings.model}
          </span>
        </div>
      </footer>

      <CommandPalette
        open={paletteOpen}
        analysis={analysis}
        onClose={() => setPaletteOpen(false)}
        onSelectPage={(page) => setScreen(page)}
        onSelectModule={openModuleDetails}
        onSelectFile={openFile}
      />
    </div>
  );
}
