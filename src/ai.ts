import { getTransitiveDependents } from "./analysis";
import type { AnalysisState, ChatMessage, ChatPill, ModuleId } from "./types";

function findModuleInQuery(query: string, analysis: AnalysisState, fallbackModule?: ModuleId): ModuleId | null {
  const lower = query.toLowerCase();
  // Sort longest first so "orders_v2" matches before "orders"
  const sorted = [...analysis.moduleIds].sort((a, b) => b.length - a.length);
  for (const id of sorted) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`, "i").test(lower)) {
      return id;
    }
  }
  if (fallbackModule && /\b(this|current|selected)\s+module\b/i.test(lower)) {
    return fallbackModule;
  }
  return null;
}

function modulePills(ids: ModuleId[]): ChatPill[] {
  return ids.map((id) => ({ kind: "module", label: id, value: id }));
}

export function answerStructuralQuestion(
  question: string,
  analysis: AnalysisState,
  contextModule?: ModuleId,
): Omit<ChatMessage, "id" | "role"> {
  const q = question.trim();
  const lower = q.toLowerCase();

  // 1. Where does the app start / entry points
  if (/\b(start|entry\s*point|main|begin|boot)\b/i.test(lower)) {
    const entries = [...analysis.entryModules].sort();
    if (entries.length === 0) {
      return {
        text: "No __main__ entry blocks or entry points were detected in the analysed files.",
        tone: "fact",
        tag: "Measured from the code",
      };
    }
    const details = entries.map((id) => {
      const files = analysis.moduleData[id].entryFiles;
      return files.length > 0 ? `${id} (${files.join(", ")})` : id;
    });
    const pills: ChatPill[] = entries.flatMap((id): ChatPill[] => {
      const files = analysis.moduleData[id].entryFiles;
      return files.length > 0
        ? files.map((f) => ({ kind: "file", label: f, value: f }))
        : [{ kind: "module", label: id, value: id }];
    });
    return {
      text: `Execution starts in ${entries.length} ${entries.length === 1 ? "module" : "modules"}: ${details.join("; ")}.`,
      tone: "fact",
      tag: "Measured from the code",
      pills,
    };
  }

  // 2. Possibly unused modules
  if (/\b(unused|dead\s*code|orphan|not\s+imported)\b/i.test(lower)) {
    const unused = analysis.possiblyUnused;
    if (unused.length === 0) {
      return {
        text: "Every non-entry module is imported by at least one other module.",
        tone: "fact",
        tag: "Measured from the code",
      };
    }
    return {
      text: `${unused.length} ${unused.length === 1 ? "module is" : "modules are"} not imported by any other module and ${unused.length === 1 ? "has" : "have"} no __main__ entry block: ${unused.join(", ")}. Dynamic imports aren't detected, so check before deleting.`,
      tone: "fact",
      tag: "Measured from the code",
      pills: modulePills(unused),
    };
  }

  // 3. Circular dependencies
  if (/\b(circular|cycle|cycles|loop|mutual)\b/i.test(lower)) {
    const sccs = analysis.sccs;
    if (sccs.length === 0) {
      return {
        text: "No circular dependencies were found between modules.",
        tone: "fact",
        tag: "Measured from the code",
      };
    }
    const desc = sccs.map((c) => c.join(" <-> ")).join("; ");
    const involved = [...new Set(sccs.flat())].sort();
    return {
      text: `Found ${sccs.length} circular ${sccs.length === 1 ? "dependency group" : "dependency groups"}: ${desc}.`,
      tone: "fact",
      tag: "Measured from the code",
      pills: modulePills(involved),
    };
  }

  // 4. What could break if I change X (transitive dependents)
  if (/\b(break|ripple|impact|affect|change)\b/i.test(lower)) {
    const target = findModuleInQuery(q, analysis, contextModule) ?? contextModule;
    if (target && analysis.moduleData[target]) {
      const direct = analysis.moduleData[target].usedBy;
      const transitive = getTransitiveDependents(analysis, target);
      if (transitive.length === 0) {
        return {
          text: `No other modules import ${target}, so changes there do not ripple to other modules in the static import graph.`,
          tone: "fact",
          tag: "Measured from the code",
          pills: modulePills([target]),
        };
      }
      return {
        text: `Changing ${target} affects ${transitive.length} ${transitive.length === 1 ? "module" : "modules"} (${direct.length} direct: ${direct.join(", ")}${transitive.length > direct.length ? `; ${transitive.length} total including transitive dependents` : ""}).`,
        tone: "fact",
        tag: "Measured from the code",
        pills: modulePills(transitive),
      };
    }
  }

  // 5. What depends on X / used by X
  if (/\b(depends?\s+on|used\s+by|uses|importers?|who\s+imports)\b/i.test(lower)) {
    const target = findModuleInQuery(q, analysis, contextModule);
    if (target && analysis.moduleData[target]) {
      const users = analysis.moduleData[target].usedBy;
      if (users.length === 0) {
        return {
          text: `${target} is not imported directly by any other module.`,
          tone: "fact",
          tag: "Measured from the code",
          pills: modulePills([target]),
        };
      }
      return {
        text: `${target} is imported directly by ${users.length} ${users.length === 1 ? "module" : "modules"}: ${users.join(", ")}.`,
        tone: "fact",
        tag: "Measured from the code",
        pills: modulePills(users),
      };
    }
  }

  // 6. What X imports / dependencies of X
  if (/\b(imports?|dependencies\s+of|depend\s+on)\b/i.test(lower)) {
    const target = findModuleInQuery(q, analysis, contextModule);
    if (target && analysis.moduleData[target]) {
      const imps = analysis.moduleData[target].imports;
      if (imps.length === 0) {
        return {
          text: `${target} does not import any other project modules.`,
          tone: "fact",
          tag: "Measured from the code",
          pills: modulePills([target]),
        };
      }
      return {
        text: `${target} imports ${imps.length} ${imps.length === 1 ? "module" : "modules"}: ${imps.join(", ")}.`,
        tone: "fact",
        tag: "Measured from the code",
        pills: modulePills(imps),
      };
    }
  }

  // 7. Explain X
  if (/\b(explain|about|tell\s+me|summary|overview|describe)\b/i.test(lower)) {
    const target = findModuleInQuery(q, analysis, contextModule);
    if (target && analysis.moduleData[target]) {
      const m = analysis.moduleData[target];
      const keySyms = [
        ...m.files.flatMap((f) => f.classes),
        ...m.files.flatMap((f) => f.functions),
      ].slice(0, 6);
      const symText = keySyms.length > 0 ? ` Key symbols: ${keySyms.join(", ")}.` : "";
      const impText = m.imports.length > 0 ? ` Imports: ${m.imports.join(", ")}.` : " Imports nothing.";
      const usedText = m.usedBy.length > 0 ? ` Used by: ${m.usedBy.join(", ")}.` : " Used by nothing.";
      return {
        text: `${target} has ${m.files.length} ${m.files.length === 1 ? "file" : "files"}, ${m.lineCount} lines, ${m.functionCount} functions, and ${m.classCount} classes.${symText}${impText}${usedText}`,
        tone: "fact",
        tag: "Measured from the code",
        pills: modulePills([...new Set([target, ...m.imports, ...m.usedBy])]),
      };
    }
  }

  // 8. Where a function or class is defined
  const symbolQueryMatch = lower.match(/\b(?:where\s+is|find|locate|defined)\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
  const candidateTokens = symbolQueryMatch
    ? [symbolQueryMatch[1]]
    : q.split(/[^a-zA-Z0-9_]+/).filter((t) => t.length >= 2);

  for (const token of candidateTokens) {
    const matches = analysis.symbols.filter(
      (s) => s.name.toLowerCase() === token.toLowerCase(),
    );
    if (matches.length > 0) {
      const locs = matches.map((m) => `${m.kind} ${m.name} in ${m.file}`);
      return {
        text: `Found ${locs.join("; ")}.`,
        tone: "fact",
        tag: "Measured from the code",
        pills: matches.map((m) => ({ kind: "file" as const, label: m.file, value: m.file })),
      };
    }
  }

  // Fallback: honest amber response
  return {
    text: "I can answer structural questions from the map (what depends on a module, what it imports, what could break, entry points, unused modules, circular dependencies, or where a symbol is defined). Free-form explanations arrive once the local model is connected.",
    tone: "ai",
    tag: "Needs the local model",
  };
}
