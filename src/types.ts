import type { AnalysisResponse, ChatValidation } from "./vite-env";

export type RailPageId =
  | "overview"
  | "explorer"
  | "map"
  | "modules"
  | "links"
  | "symbols"
  | "health"
  | "summaries"
  | "ask"
  | "export"
  | "projects"
  | "settings"
  | "help";

export type ScreenId = "home" | "building" | RailPageId;

export type ModuleId = string;
export type FileNode = AnalysisResponse["nodes"][number];

export type ModuleData = {
  id: ModuleId;
  files: FileNode[];
  lineCount: number;
  functionCount: number;
  classCount: number;
  entryFiles: string[];
  imports: ModuleId[];
  usedBy: ModuleId[];
  isEntry: boolean;
  isPossiblyUnused: boolean;
  depth: number;
};

export type GraphEdge = {
  from: ModuleId;
  to: ModuleId;
};

export type NodePosition = {
  id: ModuleId;
  x: number;
  y: number;
  depth: number;
};

export type SymbolItem = {
  name: string;
  kind: "function" | "class";
  file: string;
  module: ModuleId;
};

export type AnalysisState = {
  raw: AnalysisResponse;
  moduleData: Record<ModuleId, ModuleData>;
  moduleIds: ModuleId[];
  graphEdges: GraphEdge[];
  entryModules: Set<ModuleId>;
  possiblyUnused: ModuleId[];
  sccs: ModuleId[][];
  readingOrder: ModuleId[];
  layoutPositions: Record<ModuleId, NodePosition>;
  layoutWidth: number;
  layoutHeight: number;
  symbols: SymbolItem[];
  totalFiles: number;
  totalLines: number;
  totalFunctions: number;
  totalClasses: number;
};

export type RecentProject = {
  name: string;
  path: string;
  lastOpened: string;
  modules?: number;
  files?: number;
};

export type ThemeMode = "system" | "light" | "dark";
export type CodeSize = "small" | "medium" | "large";

export type SettingsState = {
  theme: ThemeMode;
  codeSize: CodeSize;
  model: string;
};

export type ChatPill = {
  kind: "module" | "file";
  label: string;
  value: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  tone?: "fact" | "ai";
  tag?: "Measured from the code" | "Needs the local model" | "Graph-validated (Ollama)" | "Graph-grounded fallback";
  pills?: ChatPill[];
  validation?: ChatValidation;
};

export interface ModuleSummaryEntry {
  status: "idle" | "generating" | "done" | "error";
  text?: string;
  tone?: "fact" | "ai";
  tag?: string;
  validation?: ChatValidation;
  error?: string;
}
