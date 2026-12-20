import React, { useMemo } from "react";

interface DiffViewerProps {
  diffText: string | null;
  loading?: boolean;
  filePath?: string | null;
  onStageHunk?: (hunkPatch: string) => void;
  onUnstageHunk?: (hunkPatch: string) => void;
  onDiscardHunk?: (hunkPatch: string) => void;
  hunkActionBusy?: boolean;
}

interface ParsedLine {
  type: "chunk" | "add" | "delete" | "context" | "comment" | "conflict";
  oldLine: number | null;
  newLine: number | null;
  content: string;
  lineLabel?: string;
  hunkPatch?: string;
}

function parseDiff(rawDiff: string): ParsedLine[] {
  const rawLines = rawDiff.endsWith("\n")
    ? rawDiff.slice(0, -1).split("\n")
    : rawDiff.split("\n");
  const result: ParsedLine[] = [];

  let curOldLine = 0;
  let curNewLine = 0;
  let insideHunks = false;

  const headerLines: string[] = [];
  let currentChunkIndex: number | null = null;
  let currentHunkLines: string[] = [];

  const finalizeCurrentHunk = () => {
    if (
      currentChunkIndex !== null &&
      currentHunkLines.length > 0 &&
      headerLines.some((l) => l.startsWith("--- ") || l.startsWith("diff --git "))
    ) {
      result[currentChunkIndex].hunkPatch =
        [...headerLines, ...currentHunkLines].join("\n") + "\n";
    }
    currentChunkIndex = null;
    currentHunkLines = [];
  };

  const standardHunkRegex = /^@@\s+-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?\s+@@(.*)/;
  const combinedHunkRegex = /^@@@+\s+.*?\s+@@@+(.*)/;

  for (const line of rawLines) {
    const stdMatch = line.match(standardHunkRegex);
    if (stdMatch) {
      finalizeCurrentHunk();
      insideHunks = true;
      const oldStart = parseInt(stdMatch[1], 10);
      const oldCount = stdMatch[2] !== undefined ? parseInt(stdMatch[2], 10) : 1;
      const newStart = parseInt(stdMatch[3], 10);
      const newCount = stdMatch[4] !== undefined ? parseInt(stdMatch[4], 10) : 1;

      curOldLine = oldStart;
      curNewLine = newStart;

      let startLine: number;
      let endLine: number;

      if (newCount > 0) {
        startLine = newStart;
        endLine = newStart + newCount - 1;
      } else if (oldCount > 0) {
        startLine = oldStart;
        endLine = oldStart + oldCount - 1;
      } else {
        startLine = newStart;
        endLine = newStart;
      }

      const lineLabel = `Lines ${startLine} - ${endLine}`;

      currentChunkIndex = result.length;
      currentHunkLines = [line];

      result.push({
        type: "chunk",
        oldLine: oldStart,
        newLine: newStart,
        content: line,
        lineLabel,
      });
      continue;
    }

    const combMatch = line.match(combinedHunkRegex);
    if (combMatch) {
      finalizeCurrentHunk();
      insideHunks = true;
      curOldLine = 1;
      curNewLine = 1;
      result.push({
        type: "chunk",
        oldLine: 1,
        newLine: 1,
        content: line,
        lineLabel: "Merge Conflict Diff",
      });
      continue;
    }

    // Collect headers before the first hunk (diff --git, index, ---, +++)
    if (!insideHunks) {
      headerLines.push(line);
      continue;
    }

    if (currentChunkIndex !== null) {
      currentHunkLines.push(line);
    }

    if (line.startsWith("!")) {
      result.push({
        type: "conflict",
        oldLine: curOldLine++,
        newLine: curNewLine++,
        content: line.slice(1),
      });
    } else if (line.startsWith("++") || line.startsWith("+")) {
      result.push({
        type: "add",
        oldLine: null,
        newLine: curNewLine++,
        content: line.startsWith("++") ? line.slice(2) : line.slice(1),
      });
    } else if (line.startsWith("--") || line.startsWith("-")) {
      result.push({
        type: "delete",
        oldLine: curOldLine++,
        newLine: null,
        content: line.startsWith("--") ? line.slice(2) : line.slice(1),
      });
    } else if (line.startsWith("\\")) {
      result.push({
        type: "comment",
        oldLine: null,
        newLine: null,
        content: line,
      });
    } else {
      // Context line
      const content = line.startsWith(" ") ? line.slice(1) : line;
      const isConflictMarker =
        content.startsWith("<<<<<<<") ||
        content.startsWith("=======") ||
        content.startsWith(">>>>>>>");

      result.push({
        type: isConflictMarker ? "conflict" : "context",
        oldLine: curOldLine++,
        newLine: curNewLine++,
        content,
      });
    }
  }

  finalizeCurrentHunk();
  return result;
}

export const DiffViewer: React.FC<DiffViewerProps> = React.memo(({
  diffText,
  loading,
  filePath,
  onStageHunk,
  onUnstageHunk,
  onDiscardHunk,
  hunkActionBusy = false,
}) => {
  const parsedLines = useMemo(() => {
    if (!diffText) return [];
    return parseDiff(diffText);
  }, [diffText]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full text-zinc-500 text-xs">
        <span>Loading diff...</span>
      </div>
    );
  }

  if (!filePath) {
    return (
      <div className="flex items-center justify-center h-full text-zinc-500 text-xs">
        <span>Select a modified file from the list to view its changes.</span>
      </div>
    );
  }

  if (!diffText || parsedLines.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-zinc-500 text-xs">
        <span>No text differences or file is binary.</span>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#121214] font-mono text-[11px]">
      <div className="flex items-center justify-between px-3 py-1 bg-[#18181b] border-b border-zinc-800 text-[11px] text-zinc-400 shrink-0">
        <span className="font-medium text-zinc-200 truncate">{filePath}</span>
        <span className="text-[10px] text-zinc-500">{parsedLines.length} lines</span>
      </div>

      <div
        style={{ contain: "strict" }}
        className="flex-1 overflow-auto select-text font-mono"
      >
        {parsedLines.map((line, idx) => {
          if (line.type === "chunk") {
            return (
              <div
                key={idx}
                className="flex items-center leading-[22px] bg-[#161d2a] text-zinc-300 border-y border-sky-900/40 my-1 select-none font-mono text-[11px]"
              >
                {/* Dual Line number gutter continuation */}
                <div className="w-10 shrink-0 text-center text-zinc-600 select-none text-[10px] border-r border-zinc-800/80 bg-[#141416]/70">
                  ···
                </div>
                <div className="w-10 shrink-0 text-center text-zinc-600 select-none text-[10px] border-r border-zinc-800/80 bg-[#141416]/70">
                  ···
                </div>

                {/* Section indicator spacer */}
                <div className="w-4 shrink-0 text-center text-sky-400 font-bold text-[10px] select-none">
                  §
                </div>

                {/* Simplified Chunk Content & Hunk Actions */}
                <div className="flex-1 flex items-center justify-between pl-1.5 pr-2 py-0.5 overflow-hidden gap-2">
                  <span
                    className="text-sky-400 font-semibold text-[11px] select-none cursor-help truncate"
                    title={`Original Git header:\n${line.content}`}
                  >
                    {line.lineLabel}
                  </span>

                  {line.hunkPatch && (onStageHunk || onUnstageHunk || onDiscardHunk) && (
                    <div className="flex items-center space-x-1.5 shrink-0 font-sans">
                      {onStageHunk && (
                        <button
                          type="button"
                          disabled={hunkActionBusy}
                          onClick={() => onStageHunk(line.hunkPatch!)}
                          className="px-2 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 text-[10px] font-semibold transition cursor-pointer disabled:opacity-50"
                        >
                          Stage Hunk
                        </button>
                      )}
                      {onDiscardHunk && (
                        <button
                          type="button"
                          disabled={hunkActionBusy}
                          onClick={() => onDiscardHunk(line.hunkPatch!)}
                          className="px-2 py-0.5 rounded bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-red-300 text-[10px] font-semibold transition cursor-pointer disabled:opacity-50"
                        >
                          Discard Hunk
                        </button>
                      )}
                      {onUnstageHunk && (
                        <button
                          type="button"
                          disabled={hunkActionBusy}
                          onClick={() => onUnstageHunk(line.hunkPatch!)}
                          className="px-2 py-0.5 rounded bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-300 text-[10px] font-semibold transition cursor-pointer disabled:opacity-50"
                        >
                          Unstage Hunk
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          }

          let bgClass = "hover:bg-zinc-800/30";
          let textClass = "text-zinc-300";
          let symbol = " ";
          let symbolClass = "text-zinc-600";

          if (line.type === "add") {
            bgClass = "bg-emerald-950/35 hover:bg-emerald-950/50";
            textClass = "text-emerald-300";
            symbol = "+";
            symbolClass = "text-emerald-400 font-bold";
          } else if (line.type === "delete") {
            bgClass = "bg-rose-950/35 hover:bg-rose-950/50";
            textClass = "text-rose-300";
            symbol = "-";
            symbolClass = "text-rose-400 font-bold";
          } else if (line.type === "conflict") {
            bgClass = "bg-amber-950/60 hover:bg-amber-950/80 border-l-2 border-amber-500";
            textClass = "text-amber-200 font-bold";
            symbol = "!";
            symbolClass = "text-amber-400 font-bold";
          } else if (line.type === "comment") {
            bgClass = "bg-zinc-900/40";
            textClass = "text-zinc-500 italic";
          }

          return (
            <div
              key={idx}
              className={`flex items-start leading-[17px] ${bgClass} ${textClass}`}
            >
              {/* Dual Line Numbers (Old vs New) */}
              <div className="w-10 shrink-0 text-right pr-2 text-zinc-600 select-none text-[10px] border-r border-zinc-800/80 bg-[#141416]/50">
                {line.oldLine ?? ""}
              </div>
              <div className="w-10 shrink-0 text-right pr-2 text-zinc-600 select-none text-[10px] border-r border-zinc-800/80 bg-[#141416]/50">
                {line.newLine ?? ""}
              </div>

              {/* Indicator (+ / - / ' ') */}
              <div className={`w-4 shrink-0 text-center select-none text-[11px] ${symbolClass}`}>
                {symbol}
              </div>

              {/* Line Code Content */}
              <div className="flex-1 whitespace-pre pl-1 overflow-x-visible">
                {line.content || " "}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
