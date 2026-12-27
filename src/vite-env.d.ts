/// <reference types="vite/client" />

export {};

export type SourceResponse = {
  path: string;
  start_line: number;
  end_line: number;
  lines: string[];
};

export type ChatValidation = {
  claims: {
    raw: string;
    source: string;
    type: string;
    target: string;
    status: "supported" | "contradicted" | "unknown";
    evidence: string;
  }[];
  summary: {
    total: number;
    supported: number;
    contradicted: number;
    unknown: number;
    status: "verified" | "partial" | "contradicted" | "unverified";
  };
};

export type ChatResponse = {
  answer: string;
  model: string;
  fallback_used: boolean;
  error: string | null;
  context: { matched_nodes: number; facts_used: number };
  validation: ChatValidation;
};

export type AnalysisResponse = {
  project?: {
    id: string;
    name: string;
    root_path: string;
    total_files: number;
    python_files: number;
    total_lines: number;
    analysed_at: string;
  };
  nodes: {
    path: string;
    module: string;
    sha256: string;
    line_count: number;
    classes: string[];
    functions: string[];
    calls: string[];
    has_main_block: boolean;
  }[];
  edges: { source: string; target: string }[];
  entry_points: string[];
  file_hashes: Record<string, string>;
};

export type UpdaterStatus =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "available"; version: string }
  | { state: "not-available"; version: string }
  | { state: "downloading"; percent: number }
  | { state: "downloaded"; version: string }
  | { state: "error"; message: string };

declare global {
  interface Window {
    devmap: {
      chooseFolder: () => Promise<{ name: string; path: string } | null>;
      analyseFolder: (folderPath: string) => Promise<AnalysisResponse>;
      getSource: (request: {
        path: string;
        start_line: number;
        end_line: number;
      }) => Promise<SourceResponse>;
      listProjects?: () => Promise<{ projects: NonNullable<AnalysisResponse["project"]>[] }>;
      getProject?: (projectId: string) => Promise<NonNullable<AnalysisResponse["project"]>>;
      getProjectGraph?: (projectId: string) => Promise<unknown>;
      askChat?: (request: {
        question: string;
        project_id?: string;
        focus_file?: string;
        summary_files?: string[];
        model?: string;
      }) => Promise<ChatResponse>;
      pathForFile?: (file: File) => string;
      updater?: {
        getVersion: () => Promise<string>;
        getStatus: () => Promise<UpdaterStatus>;
        getDefaultSource: () => Promise<string>;
        checkForUpdates: (feedUrl?: string) => Promise<void>;
        downloadUpdate: () => Promise<void>;
        installUpdate: () => void;
        onStatus: (callback: (status: UpdaterStatus) => void) => () => void;
      };
    };
  }
}
