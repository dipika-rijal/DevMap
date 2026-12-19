import type { ReactNode } from "react";

const PY_KEYWORDS = new Set([
  "False", "None", "True", "and", "as", "assert", "async", "await", "break",
  "class", "continue", "def", "del", "elif", "else", "except", "finally",
  "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal",
  "not", "or", "pass", "raise", "return", "try", "while", "with", "yield",
]);

const TOKEN_RE =
  /(#.*$)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_][A-Za-z0-9_]*)\b/gm;

export function highlightPythonLine(line: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let prevKeyword = "";
  TOKEN_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = TOKEN_RE.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const [full, comment, str, num, ident] = match;
    if (comment) {
      parts.push(<span className="syn-cmt" key={match.index}>{full}</span>);
      prevKeyword = "";
    } else if (str) {
      parts.push(<span className="syn-str" key={match.index}>{full}</span>);
      prevKeyword = "";
    } else if (num) {
      parts.push(<span className="syn-num" key={match.index}>{full}</span>);
      prevKeyword = "";
    } else if (ident) {
      if (PY_KEYWORDS.has(ident)) {
        parts.push(<span className="syn-kw" key={match.index}>{full}</span>);
        prevKeyword = ident;
      } else if (prevKeyword === "def" || prevKeyword === "class") {
        parts.push(<span className="syn-fn" key={match.index}>{full}</span>);
        prevKeyword = "";
      } else {
        parts.push(full);
        prevKeyword = "";
      }
    }
    lastIndex = match.index + full.length;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts.length > 0 ? parts : [" "];
}

export function findSymbolLine(lines: string[], name: string, kind: "function" | "class"): number | null {
  const prefix = kind === "class" ? "class" : "def";
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^\\s*(?:async\\s+)?${prefix}\\s+${escaped}\\b`);
  for (let i = 0; i < lines.length; i += 1) {
    if (re.test(lines[i])) return i + 1;
  }
  return null;
}
