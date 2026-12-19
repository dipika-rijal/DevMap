import type { AnalysisResponse } from "./vite-env";
import type {
  AnalysisState,
  FileNode,
  GraphEdge,
  ModuleData,
  ModuleId,
  NodePosition,
  SymbolItem,
} from "./types";

export const LOCAL_MODELS = [
  "qwen3.5:9b",
  "granite4.2:8b",
  "gemma4:e4b",
  "qwen2.5-coder:7b",
];

export const SKIPPED_FOLDERS = [
  "node_modules",
  ".git",
  "dist",
  "build",
  "__pycache__",
  ".venv",
  "venv",
  ".mypy_cache",
  ".pytest_cache",
  ".env",
];

export function moduleForPath(filePath: string): ModuleId {
  return filePath.includes("/") ? filePath.split("/")[0] : "Project root";
}

/** Tarjan's strongly connected components algorithm; returns cycles (size >= 2 or self-loop). */
function detectCircularDependencies(
  moduleIds: ModuleId[],
  adj: Map<ModuleId, ModuleId[]>,
): ModuleId[][] {
  let index = 0;
  const indices = new Map<ModuleId, number>();
  const lowlink = new Map<ModuleId, number>();
  const onStack = new Set<ModuleId>();
  const stack: ModuleId[] = [];
  const sccs: ModuleId[][] = [];

  function strongConnect(v: ModuleId) {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const component: ModuleId[] = [];
      let w: ModuleId;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
      } while (w !== v);

      if (component.length > 1) {
        sccs.push(component.sort());
      } else if (component.length === 1 && (adj.get(v) ?? []).includes(v)) {
        sccs.push(component);
      }
    }
  }

  for (const id of moduleIds) {
    if (!indices.has(id)) strongConnect(id);
  }
  return sccs;
}

/** Deterministic left-to-right layout by dependency depth computed once per analysis. */
function computeDeterministicLayout(
  moduleIds: ModuleId[],
  entryModules: Set<ModuleId>,
  importsMap: Map<ModuleId, ModuleId[]>,
  usedByMap: Map<ModuleId, ModuleId[]>,
): {
  depths: Map<ModuleId, number>;
  positions: Record<ModuleId, NodePosition>;
  width: number;
  height: number;
} {
  const depths = new Map<ModuleId, number>();
  const seeds =
    entryModules.size > 0
      ? [...entryModules].sort()
      : moduleIds.filter((id) => (usedByMap.get(id)?.length ?? 0) === 0);

  const queue: ModuleId[] = [...seeds];
  for (const s of seeds) depths.set(s, 0);

  // BFS along outgoing imports; cap depth at moduleIds.length to handle cycles cleanly
  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++];
    const currDepth = depths.get(curr) ?? 0;
    if (currDepth >= moduleIds.length) continue;
    for (const next of importsMap.get(curr) ?? []) {
      const prev = depths.get(next);
      if (prev === undefined || currDepth + 1 < prev) {
        depths.set(next, currDepth + 1);
        queue.push(next);
      }
    }
  }

  // Any remaining unreachable modules get placed in column 0 or after max depth
  for (const id of moduleIds) {
    if (!depths.has(id)) {
      depths.set(id, 0);
    }
  }

  const columns = new Map<number, ModuleId[]>();
  for (const id of moduleIds) {
    const d = depths.get(id) ?? 0;
    const col = columns.get(d) ?? [];
    col.push(id);
    columns.set(d, col);
  }

  const sortedDepths = [...columns.keys()].sort((a, b) => a - b);
  const BOX_W = 156;
  const BOX_H = 60;
  const COL_GAP = 84;
  const ROW_GAP = 36;
  const PAD_X = 36;
  const PAD_Y = 36;

  let maxRows = 1;
  const positions: Record<ModuleId, NodePosition> = {};

  sortedDepths.forEach((depth, colIdx) => {
    const colIds = columns.get(depth)!.sort((a, b) => {
      const aEntry = entryModules.has(a) ? 0 : 1;
      const bEntry = entryModules.has(b) ? 0 : 1;
      if (aEntry !== bEntry) return aEntry - bEntry;
      return a.localeCompare(b);
    });
    maxRows = Math.max(maxRows, colIds.length);
    colIds.forEach((id, rowIdx) => {
      positions[id] = {
        id,
        x: PAD_X + colIdx * (BOX_W + COL_GAP),
        y: PAD_Y + rowIdx * (BOX_H + ROW_GAP),
        depth,
      };
    });
  });

  const width = Math.max(720, PAD_X * 2 + sortedDepths.length * BOX_W + Math.max(0, sortedDepths.length - 1) * COL_GAP);
  const height = Math.max(320, PAD_Y * 2 + maxRows * BOX_H + Math.max(0, maxRows - 1) * ROW_GAP);

  return { depths, positions, width, height };
}

export function buildAnalysisData(result: AnalysisResponse): AnalysisState {
  const groups = new Map<ModuleId, FileNode[]>();
  const fileModules = new Map<string, ModuleId>();

  for (const node of result.nodes) {
    const id = moduleForPath(node.path);
    const files = groups.get(id) ?? [];
    files.push(node);
    groups.set(id, files);
    fileModules.set(node.path, id);
  }

  const importsSet = new Map<ModuleId, Set<ModuleId>>();
  const usedBySet = new Map<ModuleId, Set<ModuleId>>();
  const graphEdgesMap = new Map<string, GraphEdge>();

  for (const edge of result.edges) {
    const from = fileModules.get(edge.source);
    const to = fileModules.get(edge.target);
    if (!from || !to || from === to) continue;

    const imp = importsSet.get(from) ?? new Set<ModuleId>();
    imp.add(to);
    importsSet.set(from, imp);

    const used = usedBySet.get(to) ?? new Set<ModuleId>();
    used.add(from);
    usedBySet.set(to, used);

    graphEdgesMap.set(`${from}->${to}`, { from, to });
  }

  const moduleIds = [...groups.keys()].sort((a, b) => a.localeCompare(b));

  // Entry points: treat a module as an entry point only if one of its files has has_main_block true
  // (fall back to the backend's entry_points only if none do).
  const mainBlockFiles = result.nodes.filter((n) => n.has_main_block);
  const entryModules = new Set<ModuleId>(
    (mainBlockFiles.length > 0
      ? mainBlockFiles.map((n) => moduleForPath(n.path))
      : result.entry_points.map(moduleForPath)
    ).filter((id) => groups.has(id)),
  );

  const importsMap = new Map<ModuleId, ModuleId[]>();
  const usedByMap = new Map<ModuleId, ModuleId[]>();
  for (const id of moduleIds) {
    importsMap.set(id, [...(importsSet.get(id) ?? [])].sort());
    usedByMap.set(id, [...(usedBySet.get(id) ?? [])].sort());
  }

  const { depths, positions, width, height } = computeDeterministicLayout(
    moduleIds,
    entryModules,
    importsMap,
    usedByMap,
  );

  const symbols: SymbolItem[] = [];
  let totalFiles = 0;
  let totalLines = 0;
  let totalFunctions = 0;
  let totalClasses = 0;

  const moduleData: Record<ModuleId, ModuleData> = {};
  const possiblyUnused: ModuleId[] = [];

  for (const id of moduleIds) {
    const files = groups.get(id)!.sort((a, b) => a.path.localeCompare(b.path));
    const imports = importsMap.get(id) ?? [];
    const usedBy = usedByMap.get(id) ?? [];
    const isEntry = entryModules.has(id);
    const isPossiblyUnused = !isEntry && usedBy.length === 0;
    if (isPossiblyUnused) possiblyUnused.push(id);

    const entryFiles = files
      .filter((f) => (mainBlockFiles.length > 0 ? f.has_main_block : result.entry_points.includes(f.path)))
      .map((f) => f.path);

    let lineCount = 0;
    let fnCount = 0;
    let clsCount = 0;
    for (const f of files) {
      lineCount += f.line_count;
      fnCount += f.functions.length;
      clsCount += f.classes.length;
      for (const fn of f.functions) {
        symbols.push({ name: fn, kind: "function", file: f.path, module: id });
      }
      for (const cls of f.classes) {
        symbols.push({ name: cls, kind: "class", file: f.path, module: id });
      }
    }

    totalFiles += files.length;
    totalLines += lineCount;
    totalFunctions += fnCount;
    totalClasses += clsCount;

    moduleData[id] = {
      id,
      files,
      lineCount,
      functionCount: fnCount,
      classCount: clsCount,
      entryFiles,
      imports,
      usedBy,
      isEntry,
      isPossiblyUnused,
      depth: depths.get(id) ?? 0,
    };
  }

  symbols.sort((a, b) => a.name.localeCompare(b.name) || a.file.localeCompare(b.file));
  const sccs = detectCircularDependencies(moduleIds, importsMap);

  // Reading order: entry points first, then by dependency depth, unused modules last
  const readingOrder = [...moduleIds].sort((a, b) => {
    const ma = moduleData[a];
    const mb = moduleData[b];
    if (ma.isEntry !== mb.isEntry) return ma.isEntry ? -1 : 1;
    if (ma.isPossiblyUnused !== mb.isPossiblyUnused) return ma.isPossiblyUnused ? 1 : -1;
    if (ma.depth !== mb.depth) return ma.depth - mb.depth;
    return a.localeCompare(b);
  });

  return {
    raw: result,
    moduleData,
    moduleIds,
    graphEdges: [...graphEdgesMap.values()],
    entryModules,
    possiblyUnused,
    sccs,
    readingOrder,
    layoutPositions: positions,
    layoutWidth: width,
    layoutHeight: height,
    symbols,
    totalFiles,
    totalLines,
    totalFunctions,
    totalClasses,
  };
}

export function getTransitiveDependents(analysis: AnalysisState, startId: ModuleId): ModuleId[] {
  const visited = new Set<ModuleId>();
  const queue: ModuleId[] = [...(analysis.moduleData[startId]?.usedBy ?? [])];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr === startId || visited.has(curr)) continue;
    visited.add(curr);
    for (const parent of analysis.moduleData[curr]?.usedBy ?? []) {
      if (!visited.has(parent) && parent !== startId) {
        queue.push(parent);
      }
    }
  }
  return [...visited].sort();
}
