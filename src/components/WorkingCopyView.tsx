import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  WorkingTreeStatus,
  WorkingFile,
  getWorkingTreeStatus,
  getWorkingFileDiff,
  stageFile,
  unstageFile,
  stageFiles,
  unstageFiles,
  stageAll,
  unstageAll,
  discardFiles,
  commitChanges,
  getLastCommitMessage,
  getMergeMessage,
  applyHunkPatch,
  applyPartialHunkPatch,
  resolveConflict,
  openConflictInExternalTool,
} from "../api/git";
import { DiffViewer } from "./DiffViewer";
import { WorkingFilesSection } from "./WorkingFilesSection";
import {
  GitCommit,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  RefreshCw,
} from "./Icons";
import { ask } from "@tauri-apps/plugin-dialog";

interface CommitBoxProps {
  repoPath: string;
  stagedCount: number;
  isMerging: boolean;
  hasConflicts: boolean;
  suggestedMergeMessage: string | null;
  isCommitting: boolean;
  onCommit: (message: string, isAmend: boolean) => Promise<boolean>;
}

const CommitBox: React.FC<CommitBoxProps> = React.memo(
  ({
    repoPath,
    stagedCount,
    isMerging,
    hasConflicts,
    suggestedMergeMessage,
    isCommitting,
    onCommit,
  }) => {
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const [isAmend, setIsAmend] = useState(false);
    const draftBeforeAmendRef = useRef<string | null>(null);
    const amendMessageRef = useRef<string | null>(null);
    const amendReqIdRef = useRef(0);

    useEffect(() => {
      amendReqIdRef.current += 1;
      draftBeforeAmendRef.current = null;
      amendMessageRef.current = null;
      if (textareaRef.current) {
        textareaRef.current.value = "";
      }
      setIsAmend(false);
    }, [repoPath]);

    useEffect(() => {
      if (suggestedMergeMessage && textareaRef.current && !textareaRef.current.value.trim()) {
        textareaRef.current.value = suggestedMergeMessage;
      }
    }, [suggestedMergeMessage]);

    const handleAmendChange = async (checked: boolean) => {
      const reqId = ++amendReqIdRef.current;
      setIsAmend(checked);

      if (checked) {
        draftBeforeAmendRef.current = textareaRef.current?.value ?? "";
        try {
          const lastMsg = await getLastCommitMessage(repoPath);
          if (reqId !== amendReqIdRef.current) return;
          if (lastMsg !== null && textareaRef.current) {
            textareaRef.current.value = lastMsg;
            amendMessageRef.current = lastMsg;
          }
        } catch (err) {
          console.error("Failed to fetch last commit message:", err);
        }
      } else {
        if (
          textareaRef.current &&
          amendMessageRef.current !== null &&
          textareaRef.current.value === amendMessageRef.current
        ) {
          textareaRef.current.value = draftBeforeAmendRef.current ?? "";
        }
        draftBeforeAmendRef.current = null;
        amendMessageRef.current = null;
      }
    };

    const handleSubmit = async () => {
      const msg = textareaRef.current?.value ?? "";
      const ok = await onCommit(msg, isAmend);
      if (ok) {
        if (textareaRef.current) {
          textareaRef.current.value = "";
        }
        draftBeforeAmendRef.current = null;
        amendMessageRef.current = null;
        setIsAmend(false);
      }
    };

    return (
      <div
        style={{ contain: "layout paint", transform: "translateZ(0)" }}
        className="p-3 bg-[#1d1d21] flex flex-col space-y-2 shrink-0 border-t border-zinc-800"
      >
        <textarea
          ref={textareaRef}
          defaultValue=""
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          placeholder="Commit message (title and optional description)..."
          rows={3}
          style={{ transform: "translateZ(0)" }}
          className="w-full bg-[#141416] border border-zinc-800 rounded p-2 text-xs text-zinc-100 placeholder-zinc-500 resize-none outline-none focus:border-sky-500"
        />

        <div className="flex items-center justify-between">
          <label className="flex items-center space-x-1.5 text-[11px] text-zinc-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isAmend}
              onChange={(e) => handleAmendChange(e.target.checked)}
              className="rounded bg-zinc-800 border-zinc-700 text-sky-500 focus:ring-0"
            />
            <span>Amend last commit</span>
          </label>

          <button
            onClick={handleSubmit}
            disabled={
              isCommitting ||
              hasConflicts ||
              (stagedCount === 0 && !isAmend && !isMerging)
            }
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded text-xs font-semibold transition cursor-pointer ${
              !hasConflicts && (stagedCount > 0 || isAmend || isMerging)
                ? "bg-sky-600 hover:bg-sky-500 text-white shadow-sm"
                : "bg-zinc-800 text-zinc-500 cursor-not-allowed"
            }`}
          >
            <GitCommit size={14} />
            <span>
              {isCommitting
                ? "Committing..."
                : isAmend
                ? "Amend Commit"
                : isMerging && !hasConflicts
                ? stagedCount > 0
                  ? `Commit Merge (${stagedCount})`
                  : "Commit Merge"
                : `Commit (${stagedCount})`}
            </span>
          </button>
        </div>
      </div>
    );
  },
);

interface WorkingCopyViewProps {
  repoPath: string;
  refreshKey?: number;
  isMerging?: boolean;
  externalEditor?: string;
  onOpenAppSettings?: () => void;
  onCommitSuccess: () => void;
  onStatusChange?: () => void;
}

export const WorkingCopyView: React.FC<WorkingCopyViewProps> = ({
  repoPath,
  refreshKey,
  isMerging = false,
  externalEditor,
  onOpenAppSettings,
  onCommitSuccess,
  onStatusChange,
}) => {
  const [status, setStatus] = useState<WorkingTreeStatus>({ staged: [], unstaged: [] });
  const [selectedFile, setSelectedFile] = useState<WorkingFile | null>(null);
  const [diffText, setDiffText] = useState<string | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);

  const [suggestedMergeMessage, setSuggestedMergeMessage] = useState<string | null>(null);
  const [isCommitting, setIsCommitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [hunkActionBusy, setHunkActionBusy] = useState(false);
  const [openingMergeTool, setOpeningMergeTool] = useState(false);
  const [diffRefreshKey, setDiffRefreshKey] = useState(0);

  // Width of files column
  const [filesColWidth, setFilesColWidth] = useState(380);

  // Load status
  async function refreshStatus(preferredFile?: WorkingFile, notifyParent = false) {
    try {
      setErrorMsg(null);
      const res = await getWorkingTreeStatus(repoPath);
      setStatus(res);
      if (notifyParent) {
        onStatusChange?.();
      }

      // Select file: preferred > previous > first available
      const allFiles = [...res.staged, ...res.unstaged];
      if (allFiles.length === 0) {
        setSelectedFile(null);
        setDiffText(null);
        setLoadingDiff(false);
        return;
      }

      if (
        preferredFile &&
        allFiles.some((f) => f.path === preferredFile.path && f.is_staged === preferredFile.is_staged)
      ) {
        setSelectedFile(preferredFile);
      } else if (
        selectedFile &&
        allFiles.some((f) => f.path === selectedFile.path && f.is_staged === selectedFile.is_staged)
      ) {
        // Keep selected
      } else {
        setSelectedFile(res.staged[0] || res.unstaged[0]);
      }
    } catch (err: unknown) {
      setErrorMsg(typeof err === "string" ? err : String(err));
    }
  }

  useEffect(() => {
    refreshStatus();
    if (repoPath) {
      getMergeMessage(repoPath)
        .then((msg) => {
          setSuggestedMergeMessage(msg || null);
        })
        .catch(() => {
          setSuggestedMergeMessage(null);
        });
    } else {
      setSuggestedMergeMessage(null);
    }
  }, [repoPath, refreshKey]);

  // Load diff when selected file changes
  useEffect(() => {
    if (!selectedFile) {
      setDiffText(null);
      setLoadingDiff(false);
      return;
    }

    let isCancelled = false;
    async function fetchDiff() {
      setLoadingDiff(true);
      try {
        const diff = await getWorkingFileDiff(repoPath, selectedFile!.path, selectedFile!.is_staged);
        if (!isCancelled) {
          setDiffText(diff);
        }
      } catch (err) {
        if (!isCancelled) {
          setDiffText("Error loading diff.");
        }
      } finally {
        if (!isCancelled) setLoadingDiff(false);
      }
    }

    fetchDiff();
    return () => {
      isCancelled = true;
    };
  }, [selectedFile?.path, selectedFile?.is_staged, repoPath, diffRefreshKey]);

  // Batch actions
  async function handleStageBatch(paths: string[]) {
    try {
      await stageFiles(repoPath, paths);
      await refreshStatus(undefined, true);
    } catch (err: unknown) {
      setErrorMsg(String(err));
    }
  }

  async function handleUnstageBatch(paths: string[]) {
    try {
      await unstageFiles(repoPath, paths);
      await refreshStatus(undefined, true);
    } catch (err: unknown) {
      setErrorMsg(String(err));
    }
  }

  // Single file actions
  async function handleStage(file: WorkingFile, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await stageFile(repoPath, file.path);
      await refreshStatus({ ...file, is_staged: true }, true);
    } catch (err: unknown) {
      setErrorMsg(String(err));
    }
  }

  async function handleUnstage(file: WorkingFile, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await unstageFile(repoPath, file.path);
      await refreshStatus({ ...file, is_staged: false }, true);
    } catch (err: unknown) {
      setErrorMsg(String(err));
    }
  }

  async function handleStageAll() {
    try {
      await stageAll(repoPath);
      await refreshStatus(undefined, true);
    } catch (err: unknown) {
      setErrorMsg(String(err));
    }
  }

  async function handleUnstageAll() {
    try {
      await unstageAll(repoPath);
      await refreshStatus(undefined, true);
    } catch (err: unknown) {
      setErrorMsg(String(err));
    }
  }

  async function handleDiscardBatch(paths: string[]) {
    if (paths.length === 0) return;

    const count = paths.length;
    const message =
      count === 1
        ? `Are you sure you want to discard all changes in '${paths[0]}'?\n\nThis action cannot be undone.`
        : `Are you sure you want to discard all uncommitted changes in ${count} files?\n\nThis action cannot be undone.`;

    let confirmed = false;
    try {
      confirmed = await ask(message, {
        title: "Discard Changes",
        kind: "warning",
        okLabel: count === 1 ? "Discard file changes" : `Discard ${count} files`,
        cancelLabel: "Cancel",
      });
    } catch (dialogErr) {
      console.warn("Fallback dialog check:", dialogErr);
      confirmed = false;
    }

    if (!confirmed) {
      return;
    }

    try {
      await discardFiles(repoPath, paths);
      await refreshStatus();
      onStatusChange?.();
    } catch (err: unknown) {
      setErrorMsg(String(err));
    }
  }

  async function handleDiscard(file: WorkingFile, e: React.MouseEvent) {
    e.stopPropagation();
    e.preventDefault();
    await handleDiscardBatch([file.path]);
  }

  async function handleStageHunk(hunkPatch: string) {
    if (!selectedFile || hunkActionBusy) return;
    setHunkActionBusy(true);
    setErrorMsg(null);
    try {
      await applyHunkPatch(repoPath, hunkPatch, true, false);
      setDiffRefreshKey((k) => k + 1);
      await refreshStatus(selectedFile, true);
    } catch (err: unknown) {
      setErrorMsg(typeof err === "string" ? err : String(err));
    } finally {
      setHunkActionBusy(false);
    }
  }

  async function handleUnstageHunk(hunkPatch: string) {
    if (!selectedFile || hunkActionBusy) return;
    setHunkActionBusy(true);
    setErrorMsg(null);
    try {
      await applyHunkPatch(repoPath, hunkPatch, true, true);
      setDiffRefreshKey((k) => k + 1);
      await refreshStatus(selectedFile, true);
    } catch (err: unknown) {
      setErrorMsg(typeof err === "string" ? err : String(err));
    } finally {
      setHunkActionBusy(false);
    }
  }

  async function handleDiscardHunk(hunkPatch: string) {
    if (!selectedFile || hunkActionBusy) return;
    const confirmed = await ask(
      `Are you sure you want to discard this hunk from '${selectedFile.path}'?\n\nThis action cannot be undone.`,
      {
        title: "Discard Hunk",
        kind: "warning",
        okLabel: "Discard Hunk",
        cancelLabel: "Cancel",
      },
    );
    if (!confirmed) return;

    setHunkActionBusy(true);
    setErrorMsg(null);
    try {
      await applyHunkPatch(repoPath, hunkPatch, false, true);
      setDiffRefreshKey((k) => k + 1);
      await refreshStatus(selectedFile, true);
    } catch (err: unknown) {
      setErrorMsg(typeof err === "string" ? err : String(err));
    } finally {
      setHunkActionBusy(false);
    }
  }

  async function handleStageLines(hunkPatch: string, selectedIndices: number[]) {
    if (!selectedFile || hunkActionBusy || selectedIndices.length === 0) return;
    setHunkActionBusy(true);
    setErrorMsg(null);
    try {
      await applyPartialHunkPatch(repoPath, hunkPatch, selectedIndices, "stage");
      setDiffRefreshKey((k) => k + 1);
      await refreshStatus(selectedFile, true);
    } catch (err: unknown) {
      setErrorMsg(typeof err === "string" ? err : String(err));
    } finally {
      setHunkActionBusy(false);
    }
  }

  async function handleUnstageLines(hunkPatch: string, selectedIndices: number[]) {
    if (!selectedFile || hunkActionBusy || selectedIndices.length === 0) return;
    setHunkActionBusy(true);
    setErrorMsg(null);
    try {
      await applyPartialHunkPatch(repoPath, hunkPatch, selectedIndices, "unstage");
      setDiffRefreshKey((k) => k + 1);
      await refreshStatus(selectedFile, true);
    } catch (err: unknown) {
      setErrorMsg(typeof err === "string" ? err : String(err));
    } finally {
      setHunkActionBusy(false);
    }
  }

  async function handleDiscardLines(hunkPatch: string, selectedIndices: number[]) {
    if (!selectedFile || hunkActionBusy || selectedIndices.length === 0) return;
    const count = selectedIndices.length;
    const confirmed = await ask(
      `Are you sure you want to discard ${count} selected line${count === 1 ? "" : "s"} from '${selectedFile.path}'?\n\nThis action cannot be undone.`,
      {
        title: "Discard Selected Lines",
        kind: "warning",
        okLabel: count === 1 ? "Discard Line" : `Discard ${count} Lines`,
        cancelLabel: "Cancel",
      },
    );
    if (!confirmed) return;

    setHunkActionBusy(true);
    setErrorMsg(null);
    try {
      await applyPartialHunkPatch(repoPath, hunkPatch, selectedIndices, "discard");
      setDiffRefreshKey((k) => k + 1);
      await refreshStatus(selectedFile, true);
    } catch (err: unknown) {
      setErrorMsg(typeof err === "string" ? err : String(err));
    } finally {
      setHunkActionBusy(false);
    }
  }

  async function handleResolveConflict(strategy: "ours" | "theirs" | "mark_resolved") {
    if (!selectedFile || hunkActionBusy) return;
    if (strategy === "ours" || strategy === "theirs") {
      const label = strategy === "ours" ? "Mine (Ours)" : "Theirs";
      const confirmed = await ask(
        `Resolve conflict in '${selectedFile.path}' using ${label}?\n\nThis will overwrite the working copy of this file with ${label} version and mark it as staged.`,
        {
          title: "Resolve Conflict",
          kind: "warning",
          okLabel: `Use ${label}`,
          cancelLabel: "Cancel",
        },
      );
      if (!confirmed) return;
    }

    setHunkActionBusy(true);
    setErrorMsg(null);
    try {
      await resolveConflict(repoPath, selectedFile.path, strategy);
      setDiffRefreshKey((k) => k + 1);
      await refreshStatus({ ...selectedFile, is_staged: true }, true);
    } catch (err: unknown) {
      setErrorMsg(typeof err === "string" ? err : String(err));
    } finally {
      setHunkActionBusy(false);
    }
  }

  async function handleOpenExternalMergeTool() {
    if (!selectedFile || openingMergeTool) return;
    const targetFile = selectedFile;
    setOpeningMergeTool(true);
    setErrorMsg(null);
    try {
      const msg = await openConflictInExternalTool(
        repoPath,
        targetFile.path,
        externalEditor,
      );
      setDiffRefreshKey((k) => k + 1);
      await refreshStatus(targetFile, true);
      setSuccessMsg(msg);
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: unknown) {
      setErrorMsg(typeof err === "string" ? err : String(err));
    } finally {
      setOpeningMergeTool(false);
    }
  }

  const hasConflicts = status.unstaged.some((f) => f.status === "C");

  const handleCommit = useCallback(
    async (message: string, amend: boolean): Promise<boolean> => {
      if (!message.trim()) {
        setErrorMsg("Commit message cannot be empty.");
        return false;
      }

      if (hasConflicts) {
        setErrorMsg("Resolve all merge conflicts before committing.");
        return false;
      }

      if (status.staged.length === 0 && !amend && !isMerging) {
        setErrorMsg("No staged files for commit.");
        return false;
      }

      setIsCommitting(true);
      setErrorMsg(null);
      setSuccessMsg(null);

      try {
        await commitChanges(repoPath, message, amend);
        setSuccessMsg("Commit created successfully!");
        await refreshStatus();
        onCommitSuccess();
        setTimeout(() => setSuccessMsg(null), 3500);
        return true;
      } catch (err: unknown) {
        setErrorMsg(String(err));
        return false;
      } finally {
        setIsCommitting(false);
      }
    },
    [repoPath, status.staged.length, hasConflicts, isMerging, onCommitSuccess],
  );

  const handleHorizontalResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = filesColWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      setFilesColWidth(Math.max(280, Math.min(650, startWidth + deltaX)));
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  return (
    <div className="flex flex-col flex-1 min-w-0 overflow-hidden bg-[#141416]">
      {/* TOP: STAGING PANELS & DIFF VIEWER */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* LEFT / MIDDLE: STAGING PANELS */}
        <div
          style={{ width: `${filesColWidth}px` }}
          className="flex flex-col border-r border-zinc-800 bg-[#19191c] shrink-0 overflow-hidden"
        >
        {/* Messages */}
        {errorMsg && (
          <div className="p-2 bg-rose-950/40 border-b border-rose-800 text-rose-300 text-[11px] flex items-center justify-between gap-2">
            <span className="truncate" title={errorMsg}>{errorMsg}</span>
            <div className="flex items-center space-x-1.5 shrink-0">
              {onOpenAppSettings && errorMsg.includes("Application Settings") && (
                <button
                  type="button"
                  onClick={onOpenAppSettings}
                  className="px-2 py-0.5 rounded bg-rose-800/50 hover:bg-rose-700/60 text-rose-100 text-[10px] font-semibold transition cursor-pointer"
                >
                  Open Settings
                </button>
              )}
              <button onClick={() => setErrorMsg(null)} className="text-zinc-400 hover:text-zinc-100 cursor-pointer">✕</button>
            </div>
          </div>
        )}
        {successMsg && (
          <div className="p-2 bg-emerald-950/40 border-b border-emerald-800 text-emerald-300 text-[11px] flex items-center space-x-1">
            <CheckCircle2 size={12} />
            <span>{successMsg}</span>
          </div>
        )}
        {isMerging && !hasConflicts && status.staged.length === 0 && status.unstaged.length === 0 && (
          <div className="p-2 bg-sky-950/40 border-b border-sky-800/70 text-sky-200 text-[11px] flex items-center space-x-1.5">
            <CheckCircle2 size={13} className="text-sky-400 shrink-0" />
            <span>All conflicts resolved (matches HEAD). Click <strong>Commit Merge</strong> to complete the merge.</span>
          </div>
        )}

        {/* 1. STAGED FILES SECTION */}
        <WorkingFilesSection
          title="Staged Files"
          colorDotClass="bg-emerald-400"
          files={status.staged}
          isStaged={true}
          selectedFile={selectedFile}
          onSelectFile={(f) => setSelectedFile(f)}
          onUnstageSingle={handleUnstage}
          onDiscardBatch={handleDiscardBatch}
          onBatchAction={handleUnstageBatch}
          batchActionLabel="Unstage"
          onAllAction={handleUnstageAll}
          allActionLabel="Unstage all"
        />

        {/* 2. UNSTAGED FILES SECTION */}
        <WorkingFilesSection
          title="Unstaged Files"
          colorDotClass="bg-amber-400"
          files={status.unstaged}
          isStaged={false}
          selectedFile={selectedFile}
          onSelectFile={(f) => setSelectedFile(f)}
          onStageSingle={handleStage}
          onDiscardSingle={handleDiscard}
          onDiscardBatch={handleDiscardBatch}
          onBatchAction={handleStageBatch}
          batchActionLabel="Stage"
          onAllAction={handleStageAll}
          allActionLabel="Stage all"
        />
      </div>

      {/* RESIZER HANDLE */}
      <div
        onMouseDown={handleHorizontalResize}
        className="w-1.5 h-full bg-zinc-800 hover:bg-sky-500 active:bg-sky-400 cursor-col-resize shrink-0 transition-colors z-20"
        title="Drag to resize panel"
      />

      {/* RIGHT: LIVE DIFF VIEWER */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {selectedFile && selectedFile.status === "C" && (
          <div className="px-3 py-2 bg-amber-950/50 border-b border-amber-700/60 flex items-center justify-between gap-3 shrink-0 text-xs">
            <div className="flex items-center space-x-2 text-amber-200 min-w-0">
              <AlertTriangle size={14} className="text-amber-400 shrink-0" />
              <span className="truncate font-medium">
                Conflict in <span className="text-amber-100">{selectedFile.path}</span>
              </span>
            </div>
            <div className="flex items-center space-x-1.5 shrink-0 flex-wrap gap-y-1">
              <button
                type="button"
                disabled={hunkActionBusy || openingMergeTool}
                onClick={handleOpenExternalMergeTool}
                className="flex items-center space-x-1 px-2.5 py-1 rounded bg-amber-600/25 hover:bg-amber-600/40 border border-amber-500/50 text-amber-100 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
                title="Launch Git merge.tool or the external editor configured in Application Settings"
              >
                {openingMergeTool ? (
                  <>
                    <RefreshCw size={12} className="animate-spin shrink-0" />
                    <span>Waiting for Tool...</span>
                  </>
                ) : (
                  <>
                    <ExternalLink size={12} className="shrink-0" />
                    <span>Open in Merge Tool</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={hunkActionBusy || openingMergeTool}
                onClick={() => handleResolveConflict("ours")}
                className="px-2.5 py-1 rounded bg-sky-600/25 hover:bg-sky-600/40 border border-sky-500/40 text-sky-200 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
              >
                Use Mine (Ours)
              </button>
              <button
                type="button"
                disabled={hunkActionBusy || openingMergeTool}
                onClick={() => handleResolveConflict("theirs")}
                className="px-2.5 py-1 rounded bg-purple-600/25 hover:bg-purple-600/40 border border-purple-500/40 text-purple-200 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
              >
                Use Theirs
              </button>
              <button
                type="button"
                disabled={hunkActionBusy || openingMergeTool}
                onClick={() => handleResolveConflict("mark_resolved")}
                className="px-2.5 py-1 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
              >
                Mark Resolved
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-hidden">
          <DiffViewer
            diffText={diffText}
            loading={loadingDiff}
            filePath={
              selectedFile
                ? `${selectedFile.path} (${selectedFile.is_staged ? "Staged" : "Unstaged"})`
                : null
            }
            onStageHunk={
              selectedFile &&
              !selectedFile.is_staged &&
              selectedFile.status !== "C" &&
              selectedFile.status !== "?"
                ? handleStageHunk
                : undefined
            }
            onDiscardHunk={
              selectedFile &&
              !selectedFile.is_staged &&
              selectedFile.status !== "C" &&
              selectedFile.status !== "?"
                ? handleDiscardHunk
                : undefined
            }
            onUnstageHunk={
              selectedFile && selectedFile.is_staged && selectedFile.status !== "C"
                ? handleUnstageHunk
                : undefined
            }
            onStageLines={
              selectedFile &&
              !selectedFile.is_staged &&
              selectedFile.status !== "C" &&
              selectedFile.status !== "?"
                ? handleStageLines
                : undefined
            }
            onDiscardLines={
              selectedFile &&
              !selectedFile.is_staged &&
              selectedFile.status !== "C" &&
              selectedFile.status !== "?"
                ? handleDiscardLines
                : undefined
            }
            onUnstageLines={
              selectedFile && selectedFile.is_staged && selectedFile.status !== "C"
                ? handleUnstageLines
                : undefined
            }
            hunkActionBusy={hunkActionBusy}
          />
        </div>
      </div>
      </div>

      {/* BOTTOM: FULL-WIDTH COMMIT MESSAGE & SUBMIT BOX */}
      <CommitBox
        repoPath={repoPath}
        stagedCount={status.staged.length}
        isMerging={isMerging}
        hasConflicts={hasConflicts}
        suggestedMergeMessage={suggestedMergeMessage}
        isCommitting={isCommitting}
        onCommit={handleCommit}
      />
    </div>
  );
};
