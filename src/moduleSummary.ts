import type { AnalysisState, ModuleId } from "./types";

/** Build a local summary from the selected module's files and measured links. */
export function summarizeModule(analysis: AnalysisState, id: ModuleId): string {
  const module = analysis.moduleData[id];
  if (!module) return "";
  const paths = new Set(module.files.map((file) => file.path));
  const lines = ["Files"];
  for (const file of module.files) {
    const names = [...file.classes, ...file.functions];
    const description = file.path.endsWith("/__init__.py") && !names.length
      ? "Initializes the Python package."
      : names.length
        ? `Defines ${names.slice(0, 6).join(", ")}${names.length > 6 ? ` and ${names.length - 6} more` : ""}.`
        : "No functions or classes are defined.";
    lines.push(`• ${file.path} — ${description}`);
  }
  lines.push("", "Connections");
  const links = analysis.raw.edges.filter((edge) => paths.has(edge.source) && edge.source !== edge.target);
  if (links.length) {
    for (const edge of links.slice(0, 6)) lines.push(`• ${edge.source} imports ${edge.target}.`);
    if (links.length > 6) lines.push(`• ${links.length - 6} additional imports are in the map.`);
  } else {
    lines.push("No cross-file imports were resolved in the map.");
  }
  return lines.join("\n");
}
