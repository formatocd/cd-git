import React, { useMemo, useState, useEffect, useCallback } from "react";

interface DiffViewerProps {
  diffText: string | null;
  loading?: boolean;
  filePath?: string | null;
  onStageHunk?: (hunkPatch: string) => void;
  onUnstageHunk?: (hunkPatch: string) => void;
  onDiscardHunk?: (hunkPatch: string) => void;
  onStageLines?: (hunkPatch: string, selectedIndices: number[]) => void;
  onUnstageLines?: (hunkPatch: string, selectedIndices: number[]) => void;
  onDiscardLines?: (hunkPatch: string, selectedIndices: number[]) => void;
  hunkActionBusy?: boolean;
}

interface ParsedLine {
  type:
    | "chunk"
    | "add"
    | "delete"
    | "context"
    | "comment"
    | "conflict"
    | "conflict_ours_marker"
    | "conflict_ours"
    | "conflict_base_marker"
    | "conflict_base"
    | "conflict_sep"
    | "conflict_theirs"
    | "conflict_theirs_marker";
  oldLine: number | null;
  newLine: number | null;
  content: string;
  lineLabel?: string;
  hunkId?: number;
  hunkBodyIndex?: number;
  hunkPatch?: string;
}

const DIFF_WRAP_STORAGE_KEY = import.meta.env.DEV
  ? "cdgit.dev.diffWordWrap"
  : "cdgit.diffWordWrap";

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
  let currentHunkId: number | null = null;
  let nextHunkId = 0;
  let currentHunkLines: string[] = [];
  let currentBodyIndex = 0;
  let conflictSection: "ours" | "base" | "theirs" | null = null;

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
    currentHunkId = null;
    currentHunkLines = [];
    currentBodyIndex = 0;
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
      currentHunkId = nextHunkId++;
      currentHunkLines = [line];
      currentBodyIndex = 0;

      result.push({
        type: "chunk",
        oldLine: oldStart,
        newLine: newStart,
        content: line,
        lineLabel,
        hunkId: currentHunkId,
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

    const bodyIndex = currentChunkIndex !== null ? currentBodyIndex++ : undefined;
    if (currentChunkIndex !== null) {
      currentHunkLines.push(line);
    }

    if (line.startsWith("!")) {
      const content = line.slice(1);
      let lineType: ParsedLine["type"] = "conflict";
      if (content.startsWith("<<<<<<<")) {
        conflictSection = "ours";
        lineType = "conflict_ours_marker";
      } else if (content.startsWith("|||||||")) {
        conflictSection = "base";
        lineType = "conflict_base_marker";
      } else if (content.startsWith("=======")) {
        conflictSection = "theirs";
        lineType = "conflict_sep";
      } else if (content.startsWith(">>>>>>>")) {
        conflictSection = null;
        lineType = "conflict_theirs_marker";
      }
      result.push({
        type: lineType,
        oldLine: curOldLine++,
        newLine: curNewLine++,
        content,
        hunkId: currentHunkId ?? undefined,
        hunkBodyIndex: bodyIndex,
      });
    } else if (line.startsWith("++") || line.startsWith("+")) {
      result.push({
        type: "add",
        oldLine: null,
        newLine: curNewLine++,
        content: line.startsWith("++") ? line.slice(2) : line.slice(1),
        hunkId: currentHunkId ?? undefined,
        hunkBodyIndex: bodyIndex,
      });
    } else if (line.startsWith("--") || line.startsWith("-")) {
      result.push({
        type: "delete",
        oldLine: curOldLine++,
        newLine: null,
        content: line.startsWith("--") ? line.slice(2) : line.slice(1),
        hunkId: currentHunkId ?? undefined,
        hunkBodyIndex: bodyIndex,
      });
    } else if (line.startsWith("\\")) {
      result.push({
        type: "comment",
        oldLine: null,
        newLine: null,
        content: line,
        hunkId: currentHunkId ?? undefined,
        hunkBodyIndex: bodyIndex,
      });
    } else {
      // Context line (or body inside a conflict block)
      const content = line.startsWith(" ") ? line.slice(1) : line;
      let lineType: ParsedLine["type"] = "context";

      if (content.startsWith("<<<<<<<")) {
        conflictSection = "ours";
        lineType = "conflict_ours_marker";
      } else if (content.startsWith("|||||||")) {
        conflictSection = "base";
        lineType = "conflict_base_marker";
      } else if (content.startsWith("=======")) {
        conflictSection = "theirs";
        lineType = "conflict_sep";
      } else if (content.startsWith(">>>>>>>")) {
        conflictSection = null;
        lineType = "conflict_theirs_marker";
      } else if (conflictSection === "ours") {
        lineType = "conflict_ours";
      } else if (conflictSection === "base") {
        lineType = "conflict_base";
      } else if (conflictSection === "theirs") {
        lineType = "conflict_theirs";
      }

      result.push({
        type: lineType,
        oldLine: curOldLine++,
        newLine: curNewLine++,
        content,
        hunkId: currentHunkId ?? undefined,
        hunkBodyIndex: bodyIndex,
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
  onStageLines,
  onUnstageLines,
  onDiscardLines,
  hunkActionBusy = false,
}) => {
  const parsedLines = useMemo(() => {
    if (!diffText) return [];
    return parseDiff(diffText);
  }, [diffText]);

  const canSelectLines = Boolean(onStageLines || onUnstageLines || onDiscardLines);

  // Map hunkId -> list of selectable body indices (only '+' and '-' lines in valid hunks)
  const hunkSelectableIndices = useMemo(() => {
    const validHunks = new Set<number>();
    for (const l of parsedLines) {
      if (l.type === "chunk" && l.hunkId !== undefined && l.hunkPatch) {
        validHunks.add(l.hunkId);
      }
    }
    const map = new Map<number, number[]>();
    for (const l of parsedLines) {
      if (
        (l.type === "add" || l.type === "delete") &&
        l.hunkId !== undefined &&
        l.hunkBodyIndex !== undefined &&
        validHunks.has(l.hunkId)
      ) {
        const list = map.get(l.hunkId) ?? [];
        list.push(l.hunkBodyIndex);
        map.set(l.hunkId, list);
      }
    }
    return map;
  }, [parsedLines]);

  const [selectedHunkId, setSelectedHunkId] = useState<number | null>(null);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [lastClickedIndex, setLastClickedIndex] = useState<number | null>(null);
  const [wordWrap, setWordWrap] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DIFF_WRAP_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  const toggleWordWrap = useCallback(() => {
    setWordWrap((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(DIFF_WRAP_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  // Clear selection whenever diff or file changes
  useEffect(() => {
    setSelectedHunkId(null);
    setSelectedIndices(new Set());
    setLastClickedIndex(null);
  }, [diffText, filePath]);

  const clearSelection = useCallback(() => {
    setSelectedHunkId(null);
    setSelectedIndices(new Set());
    setLastClickedIndex(null);
  }, []);

  const handleLineClick = useCallback(
    (e: React.MouseEvent, hunkId: number, bodyIndex: number) => {
      if (!canSelectLines || hunkActionBusy) return;

      // Ignore if the user was dragging to copy code text
      const textSel = window.getSelection()?.toString();
      if (textSel && textSel.length > 0 && !e.shiftKey) return;

      if (e.shiftKey) {
        e.preventDefault();
      }

      if (selectedHunkId !== hunkId) {
        setSelectedHunkId(hunkId);
        setSelectedIndices(new Set([bodyIndex]));
        setLastClickedIndex(bodyIndex);
        return;
      }

      if (e.shiftKey && lastClickedIndex !== null) {
        const minIdx = Math.min(lastClickedIndex, bodyIndex);
        const maxIdx = Math.max(lastClickedIndex, bodyIndex);
        const selectableInHunk = hunkSelectableIndices.get(hunkId) ?? [];
        const rangeSet = new Set(selectedIndices);
        for (const idx of selectableInHunk) {
          if (idx >= minIdx && idx <= maxIdx) {
            rangeSet.add(idx);
          }
        }
        setSelectedIndices(rangeSet);
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        const next = new Set(selectedIndices);
        if (next.has(bodyIndex)) {
          next.delete(bodyIndex);
        } else {
          next.add(bodyIndex);
        }
        if (next.size === 0) {
          clearSelection();
        } else {
          setSelectedIndices(next);
          setLastClickedIndex(bodyIndex);
        }
        return;
      }

      // Plain click: toggle off if it's the only selected line, otherwise select just this line
      if (selectedIndices.size === 1 && selectedIndices.has(bodyIndex)) {
        clearSelection();
      } else {
        setSelectedIndices(new Set([bodyIndex]));
        setLastClickedIndex(bodyIndex);
      }
    },
    [
      canSelectLines,
      hunkActionBusy,
      selectedHunkId,
      lastClickedIndex,
      hunkSelectableIndices,
      selectedIndices,
      clearSelection,
    ],
  );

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
    <div className="h-full flex flex-col overflow-hidden bg-[#121214] text-[11px]">
      <div className="flex items-center justify-between px-3 py-1 bg-[#18181b] border-b border-zinc-800 text-[11px] text-zinc-400 shrink-0 gap-2">
        <span className="font-medium text-zinc-200 truncate">{filePath}</span>
        <div className="flex items-center space-x-2 shrink-0">
          {canSelectLines && (
            <span className="text-[10px] text-zinc-500 hidden sm:inline">
              Click / Shift+Click lines to select
            </span>
          )}
          <button
            type="button"
            onClick={toggleWordWrap}
            className={`px-2 py-0.5 rounded border text-[10px] font-medium transition cursor-pointer ${
              wordWrap
                ? "bg-sky-600/25 border-sky-500/50 text-sky-300"
                : "bg-zinc-900 border-zinc-700/80 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
            }`}
            title={wordWrap ? "Disable line wrapping" : "Wrap long lines"}
          >
            Wrap
          </button>
          <span className="text-[10px] text-zinc-500">{parsedLines.length} lines</span>
        </div>
      </div>

      <div
        style={{ contain: "strict" }}
        className="flex-1 overflow-auto select-text font-mono"
      >
        {parsedLines.map((line, idx) => {
          if (line.type === "chunk") {
            const hasSelectedInThisHunk =
              line.hunkId !== undefined &&
              selectedHunkId === line.hunkId &&
              selectedIndices.size > 0;
            const sortedSelected = hasSelectedInThisHunk
              ? Array.from(selectedIndices).sort((a, b) => a - b)
              : [];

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

                {/* Simplified Chunk Content & Hunk / Line Actions */}
                <div className="flex-1 flex items-center justify-between pl-1.5 pr-2 py-0.5 overflow-hidden gap-2">
                  <span
                    className="text-sky-400 font-semibold text-[11px] select-none cursor-help truncate"
                    title={`Original Git header:\n${line.content}`}
                  >
                    {line.lineLabel}
                  </span>

                  {line.hunkPatch && (onStageHunk || onUnstageHunk || onDiscardHunk) && (
                    <div className="flex items-center space-x-1.5 shrink-0 font-sans">
                      {hasSelectedInThisHunk && (
                        <>
                          {onStageLines && (
                            <button
                              type="button"
                              disabled={hunkActionBusy}
                              onClick={() => onStageLines(line.hunkPatch!, sortedSelected)}
                              className="px-2 py-0.5 rounded bg-emerald-600/35 hover:bg-emerald-600/50 border border-emerald-400/60 text-emerald-200 text-[10px] font-semibold transition cursor-pointer disabled:opacity-50"
                            >
                              Stage Selected ({sortedSelected.length})
                            </button>
                          )}
                          {onDiscardLines && (
                            <button
                              type="button"
                              disabled={hunkActionBusy}
                              onClick={() => onDiscardLines(line.hunkPatch!, sortedSelected)}
                              className="px-2 py-0.5 rounded bg-red-600/35 hover:bg-red-600/50 border border-red-400/60 text-red-200 text-[10px] font-semibold transition cursor-pointer disabled:opacity-50"
                            >
                              Discard Selected ({sortedSelected.length})
                            </button>
                          )}
                          {onUnstageLines && (
                            <button
                              type="button"
                              disabled={hunkActionBusy}
                              onClick={() => onUnstageLines(line.hunkPatch!, sortedSelected)}
                              className="px-2 py-0.5 rounded bg-rose-600/35 hover:bg-rose-600/50 border border-rose-400/60 text-rose-200 text-[10px] font-semibold transition cursor-pointer disabled:opacity-50"
                            >
                              Unstage Selected ({sortedSelected.length})
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={hunkActionBusy}
                            onClick={clearSelection}
                            className="px-1.5 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 text-[10px] transition cursor-pointer"
                            title="Clear line selection"
                          >
                            Clear
                          </button>
                          <span className="h-3 w-px bg-zinc-700/80" />
                        </>
                      )}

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

          const isSelectable =
            canSelectLines &&
            (line.type === "add" || line.type === "delete") &&
            line.hunkId !== undefined &&
            line.hunkBodyIndex !== undefined &&
            hunkSelectableIndices.has(line.hunkId);

          const isSelected =
            isSelectable &&
            selectedHunkId === line.hunkId &&
            selectedIndices.has(line.hunkBodyIndex!);

          let bgClass = "hover:bg-zinc-800/30";
          let textClass = "text-zinc-300";
          let symbol = " ";
          let symbolClass = "text-zinc-600";
          let conflictBadge: { label: string; className: string } | null = null;

          if (line.type === "add") {
            bgClass = isSelected
              ? "bg-sky-600/30 hover:bg-sky-600/35 ring-1 ring-inset ring-sky-400/50"
              : "bg-emerald-950/35 hover:bg-emerald-950/50";
            textClass = "text-emerald-300";
            symbol = "+";
            symbolClass = "text-emerald-400 font-bold";
          } else if (line.type === "delete") {
            bgClass = isSelected
              ? "bg-sky-600/30 hover:bg-sky-600/35 ring-1 ring-inset ring-sky-400/50"
              : "bg-rose-950/35 hover:bg-rose-950/50";
            textClass = "text-rose-300";
            symbol = "-";
            symbolClass = "text-rose-400 font-bold";
          } else if (line.type === "conflict_ours_marker") {
            bgClass = "bg-sky-900/55 border-l-2 border-sky-400";
            textClass = "text-sky-200 font-bold";
            symbol = "«";
            symbolClass = "text-sky-300 font-bold";
            conflictBadge = {
              label: "Mine (Ours)",
              className:
                "bg-sky-500/25 border border-sky-400/50 text-sky-200",
            };
          } else if (line.type === "conflict_ours") {
            bgClass = "bg-sky-950/40 hover:bg-sky-950/55 border-l-2 border-sky-500/60";
            textClass = "text-sky-100";
            symbol = "│";
            symbolClass = "text-sky-500/80";
          } else if (line.type === "conflict_base_marker") {
            bgClass = "bg-zinc-800/70 border-l-2 border-zinc-400";
            textClass = "text-zinc-300 font-bold";
            symbol = "‖";
            symbolClass = "text-zinc-400 font-bold";
            conflictBadge = {
              label: "Base",
              className:
                "bg-zinc-700/60 border border-zinc-500/50 text-zinc-200",
            };
          } else if (line.type === "conflict_base") {
            bgClass = "bg-zinc-900/60 hover:bg-zinc-800/60 border-l-2 border-zinc-500/60";
            textClass = "text-zinc-300";
            symbol = "│";
            symbolClass = "text-zinc-500";
          } else if (line.type === "conflict_sep") {
            bgClass = "bg-zinc-800/60 border-l-2 border-amber-500/70";
            textClass = "text-amber-300/90 font-bold";
            symbol = "=";
            symbolClass = "text-amber-400 font-bold";
          } else if (line.type === "conflict_theirs") {
            bgClass = "bg-purple-950/40 hover:bg-purple-950/55 border-l-2 border-purple-500/60";
            textClass = "text-purple-100";
            symbol = "│";
            symbolClass = "text-purple-500/80";
          } else if (line.type === "conflict_theirs_marker") {
            bgClass = "bg-purple-900/55 border-l-2 border-purple-400";
            textClass = "text-purple-200 font-bold";
            symbol = "»";
            symbolClass = "text-purple-300 font-bold";
            conflictBadge = {
              label: "Theirs",
              className:
                "bg-purple-500/25 border border-purple-400/50 text-purple-200",
            };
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
              onClick={
                isSelectable
                  ? (e) => handleLineClick(e, line.hunkId!, line.hunkBodyIndex!)
                  : undefined
              }
              className={`flex items-stretch leading-[17px] ${bgClass} ${textClass} ${
                isSelectable ? "cursor-pointer" : ""
              }`}
            >
              {/* Dual Line Numbers (Old vs New) */}
              <div
                className={`w-10 shrink-0 text-right pr-2 select-none text-[10px] border-r border-zinc-800/80 ${
                  isSelected
                    ? "bg-sky-600/40 text-sky-100 font-semibold"
                    : "bg-[#141416]/50 text-zinc-600"
                }`}
              >
                {line.oldLine ?? ""}
              </div>
              <div
                className={`w-10 shrink-0 text-right pr-2 select-none text-[10px] border-r border-zinc-800/80 ${
                  isSelected
                    ? "bg-sky-600/40 text-sky-100 font-semibold"
                    : "bg-[#141416]/50 text-zinc-600"
                }`}
              >
                {line.newLine ?? ""}
              </div>

              {/* Indicator (+ / - / ' ') */}
              <div className={`w-4 shrink-0 text-center select-none text-[11px] ${symbolClass}`}>
                {symbol}
              </div>

              {/* Line Code Content */}
              <div
                className={`flex-1 pl-1 pr-2 ${
                  wordWrap
                    ? "whitespace-pre-wrap break-words min-w-0"
                    : "whitespace-pre overflow-x-visible"
                }`}
              >
                {conflictBadge ? (
                  <span className="inline-flex items-center space-x-2">
                    <span>{line.content}</span>
                    <span
                      className={`px-1.5 py-0 rounded text-[9px] font-sans font-semibold uppercase tracking-wide ${conflictBadge.className}`}
                    >
                      {conflictBadge.label}
                    </span>
                  </span>
                ) : (
                  line.content || " "
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
