/// <reference types="vite/client" />

export {};

export type SourceResponse = {
  path: string;
  start_line: number;
  end_line: number;
  lines: string[];
};

export type AnalysisResponse = {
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
    };
  }
}
