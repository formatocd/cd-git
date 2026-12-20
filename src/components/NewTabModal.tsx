import React, { useState, useEffect, useRef } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { isGitRepo, checkRemoteRepoUrl } from "../api/git";
import {
  FolderOpen,
  Folder,
  Cloud,
  Plus,
  X,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
} from "./Icons";

export interface RecentRepoItem {
  path: string;
  name: string;
  lastOpened: number;
}

interface NewTabModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeRepoPath: string;
  recentRepos: RecentRepoItem[];
  invalidRepoPaths: Set<string>;
  onSelectRecent: (rec: RecentRepoItem) => Promise<void>;
  onRemoveRecent: (path: string, e: React.MouseEvent) => void;
  onClearRecents: () => void;
  onAddExisting: (path: string, title: string) => Promise<void>;
  onCloneRepo: (url: string, destPath: string, title: string) => Promise<void>;
  onCreateRepo: (
    destPath: string,
    title: string,
    initialBranch: string,
  ) => Promise<void>;
}

type ModalTab = "add" | "clone" | "create";

function getFolderBasename(path: string): string {
  const cleaned = path.trim().replace(/[\\/]+$/, "");
  if (!cleaned) return "";
  return cleaned.split(/[\\/]/).pop() || "";
}

function extractRepoNameFromUrl(url: string): string {
  const trimmed = url.trim().replace(/[\\/]+$/, "");
  if (!trimmed) return "";
  const lastSegment = trimmed.split(/[/:]/).pop() || "";
  return lastSegment.replace(/\.git$/i, "");
}

export const NewTabModal: React.FC<NewTabModalProps> = ({
  isOpen,
  onClose,
  activeRepoPath,
  recentRepos,
  invalidRepoPaths,
  onSelectRecent,
  onRemoveRecent,
  onClearRecents,
  onAddExisting,
  onCloneRepo,
  onCreateRepo,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>("add");
  const [error, setError] = useState<string | null>(null);
  const lastCheckedAddPathRef = useRef<string>("");
  const lastCheckedCloneUrlRef = useRef<string>("");
  const lastCheckedCreatePathRef = useRef<string>("");

  // Add existing state
  const [addPath, setAddPath] = useState("");
  const [addTitle, setAddTitle] = useState("");
  const [addTitleTouched, setAddTitleTouched] = useState(false);
  const [addPathStatus, setAddPathStatus] = useState<
    "idle" | "checking" | "valid" | "invalid"
  >("idle");

  // Clone state
  const [cloneUrl, setCloneUrl] = useState("");
  const [cloneDestDir, setCloneDestDir] = useState("");
  const [cloneTitle, setCloneTitle] = useState("");
  const [cloneTitleTouched, setCloneTitleTouched] = useState(false);
  const [cloneUrlStatus, setCloneUrlStatus] = useState<
    "idle" | "checking" | "valid" | "invalid"
  >("idle");
  const [cloneUrlError, setCloneUrlError] = useState<string | null>(null);

  // Create state
  const [createDestDir, setCreateDestDir] = useState("");
  const [createTitle, setCreateTitle] = useState("");
  const [createTitleTouched, setCreateTitleTouched] = useState(false);
  const [createBranch, setCreateBranch] = useState("main");
  const [createPathStatus, setCreatePathStatus] = useState<
    "idle" | "checking" | "valid" | "already_git"
  >("idle");

  useEffect(() => {
    if (!isOpen) {
      setError(null);
      setAddPath("");
      setAddTitle("");
      setAddTitleTouched(false);
      setAddPathStatus("idle");
      lastCheckedAddPathRef.current = "";
      setCloneUrl("");
      setCloneDestDir("");
      setCloneTitle("");
      setCloneTitleTouched(false);
      setCloneUrlStatus("idle");
      setCloneUrlError(null);
      lastCheckedCloneUrlRef.current = "";
      setCreateDestDir("");
      setCreateTitle("");
      setCreateTitleTouched(false);
      setCreateBranch("main");
      setCreatePathStatus("idle");
      lastCheckedCreatePathRef.current = "";
      setActiveTab("add");
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const validateAddPath = async (rawPath: string): Promise<boolean> => {
    const trimmed = rawPath.trim();
    if (!trimmed) {
      setAddPathStatus("idle");
      lastCheckedAddPathRef.current = "";
      return false;
    }
    if (trimmed === lastCheckedAddPathRef.current && addPathStatus === "valid") {
      return true;
    }

    lastCheckedAddPathRef.current = trimmed;
    setAddPathStatus("checking");
    try {
      const ok = await isGitRepo(trimmed);
      if (lastCheckedAddPathRef.current === trimmed) {
        setAddPathStatus(ok ? "valid" : "invalid");
      }
      return ok;
    } catch {
      if (lastCheckedAddPathRef.current === trimmed) {
        setAddPathStatus("invalid");
      }
      return false;
    }
  };

  const validateCloneUrl = async (rawUrl: string): Promise<boolean> => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      setCloneUrlStatus("idle");
      setCloneUrlError(null);
      lastCheckedCloneUrlRef.current = "";
      return false;
    }
    if (trimmed === lastCheckedCloneUrlRef.current && cloneUrlStatus === "valid") {
      return true;
    }

    lastCheckedCloneUrlRef.current = trimmed;
    setCloneUrlStatus("checking");
    setCloneUrlError(null);
    try {
      const ok = await checkRemoteRepoUrl(trimmed);
      if (lastCheckedCloneUrlRef.current === trimmed) {
        setCloneUrlStatus(ok ? "valid" : "invalid");
      }
      return ok;
    } catch (err: unknown) {
      if (lastCheckedCloneUrlRef.current === trimmed) {
        setCloneUrlStatus("invalid");
        setCloneUrlError(typeof err === "string" ? err : String(err));
      }
      return false;
    }
  };

  const validateCreatePath = async (rawPath: string): Promise<boolean> => {
    const trimmed = rawPath.trim();
    if (!trimmed) {
      setCreatePathStatus("idle");
      lastCheckedCreatePathRef.current = "";
      return false;
    }
    if (trimmed === lastCheckedCreatePathRef.current && createPathStatus === "valid") {
      return true;
    }

    lastCheckedCreatePathRef.current = trimmed;
    setCreatePathStatus("checking");
    try {
      const alreadyRepo = await isGitRepo(trimmed);
      if (lastCheckedCreatePathRef.current === trimmed) {
        setCreatePathStatus(alreadyRepo ? "already_git" : "valid");
      }
      return !alreadyRepo;
    } catch {
      if (lastCheckedCreatePathRef.current === trimmed) {
        setCreatePathStatus("valid");
      }
      return true;
    }
  };

  if (!isOpen) return null;

  const handleBrowseDir = async (onPick: (dir: string) => void, title: string) => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title,
      });
      if (selected && typeof selected === "string") {
        onPick(selected);
      }
    } catch (err: unknown) {
      setError(typeof err === "string" ? err : String(err));
    }
  };

  // Add handlers
  const handleAddPathChange = (dir: string) => {
    setAddPath(dir);
    if (dir.trim() !== lastCheckedAddPathRef.current) {
      setAddPathStatus("idle");
    }
    if (!addTitleTouched) {
      const base = getFolderBasename(dir);
      if (base) setAddTitle(base);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addPath.trim()) {
      setError("Repository path is required.");
      return;
    }
    const isValid = await validateAddPath(addPath);
    if (!isValid) return;

    const targetPath = addPath.trim();
    const title = addTitle.trim() || getFolderBasename(targetPath) || targetPath;
    onClose();
    await onAddExisting(targetPath, title);
  };

  // Clone handlers
  const handleCloneUrlChange = (val: string) => {
    setCloneUrl(val);
    if (val.trim() !== lastCheckedCloneUrlRef.current) {
      setCloneUrlStatus("idle");
      setCloneUrlError(null);
    }
    if (!cloneTitleTouched && !cloneDestDir.trim()) {
      const inferred = extractRepoNameFromUrl(val);
      if (inferred) setCloneTitle(inferred);
    }
  };

  const handleCloneDestChange = (dir: string) => {
    setCloneDestDir(dir);
    if (!cloneTitleTouched) {
      const base = getFolderBasename(dir);
      if (base) setCloneTitle(base);
    }
  };

  const handleCloneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloneUrl.trim()) {
      setError("Source URL is required.");
      return;
    }
    if (!cloneDestDir.trim()) {
      setError("Destination folder is required.");
      return;
    }
    if (!cloneTitle.trim()) {
      setError("Repository title is required.");
      return;
    }
    const isValid = await validateCloneUrl(cloneUrl);
    if (!isValid) return;

    const dest = cloneDestDir.trim();
    const title = cloneTitle.trim();
    const url = cloneUrl.trim();
    onClose();
    await onCloneRepo(url, dest, title);
  };

  // Create handlers
  const handleCreateDirChange = (dir: string) => {
    setCreateDestDir(dir);
    if (dir.trim() !== lastCheckedCreatePathRef.current) {
      setCreatePathStatus("idle");
    }
    if (!createTitleTouched) {
      const base = getFolderBasename(dir);
      if (base) setCreateTitle(base);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createDestDir.trim()) {
      setError("Destination folder is required.");
      return;
    }
    if (!createTitle.trim()) {
      setError("Repository title is required.");
      return;
    }
    const isValid = await validateCreatePath(createDestDir);
    if (!isValid) return;

    const dest = createDestDir.trim();
    const title = createTitle.trim();
    const branch = createBranch.trim() || "main";
    onClose();
    await onCreateRepo(dest, title, branch);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-xl bg-[#1f1f23] border border-zinc-700/80 rounded-lg shadow-2xl overflow-hidden flex flex-col text-xs text-zinc-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + Tabs */}
        <div className="bg-[#27272b] border-b border-zinc-700/80">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="flex items-center space-x-2 font-semibold text-sm text-zinc-100">
              <Plus size={16} className="text-sky-400" />
              <span>Open / New Repository</span>
            </div>
            <button
              onClick={onClose}
              className="text-zinc-400 hover:text-zinc-200 p-1 rounded hover:bg-zinc-700/50 transition cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>

          <div className="flex px-4 space-x-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab("add");
                setError(null);
              }}
              className={`flex items-center space-x-1.5 px-3.5 py-2 text-xs font-semibold rounded-t border-t border-x transition cursor-pointer ${
                activeTab === "add"
                  ? "bg-[#1f1f23] text-sky-300 border-zinc-700/80 -mb-px"
                  : "bg-transparent text-zinc-400 hover:text-zinc-200 border-transparent"
              }`}
            >
              <FolderOpen size={13} />
              <span>Add</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("clone");
                setError(null);
              }}
              className={`flex items-center space-x-1.5 px-3.5 py-2 text-xs font-semibold rounded-t border-t border-x transition cursor-pointer ${
                activeTab === "clone"
                  ? "bg-[#1f1f23] text-sky-300 border-zinc-700/80 -mb-px"
                  : "bg-transparent text-zinc-400 hover:text-zinc-200 border-transparent"
              }`}
            >
              <Cloud size={13} />
              <span>Clone</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("create");
                setError(null);
              }}
              className={`flex items-center space-x-1.5 px-3.5 py-2 text-xs font-semibold rounded-t border-t border-x transition cursor-pointer ${
                activeTab === "create"
                  ? "bg-[#1f1f23] text-sky-300 border-zinc-700/80 -mb-px"
                  : "bg-transparent text-zinc-400 hover:text-zinc-200 border-transparent"
              }`}
            >
              <Plus size={13} />
              <span>Create</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">
          {error && (
            <div className="p-3 bg-red-950/50 border border-red-800 text-red-200 rounded text-xs flex items-start space-x-2">
              <AlertCircle size={15} className="text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1 whitespace-pre-wrap font-mono text-[11px] leading-relaxed">
                {error}
              </div>
            </div>
          )}

          {/* TAB 1: ADD EXISTING / RECENT */}
          {activeTab === "add" && (
            <div className="space-y-4">
              <form
                onSubmit={handleAddSubmit}
                className="p-3 bg-[#18181b] border border-zinc-800 rounded-md space-y-3"
              >
                <div className="space-y-1.5">
                  <label className="font-medium text-zinc-300 block">
                    Working Copy Path:
                  </label>
                  <div className="flex items-center space-x-2">
                    <input
                      type="text"
                      value={addPath}
                      onChange={(e) => handleAddPathChange(e.target.value)}
                      onBlur={() => validateAddPath(addPath)}
                      placeholder="Select an existing Git repository folder..."
                      className="flex-1 bg-[#141416] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleBrowseDir(
                          (dir) => {
                            handleAddPathChange(dir);
                            validateAddPath(dir);
                          },
                          "Select an existing Git repository",
                        )
                      }
                      className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 transition cursor-pointer shrink-0"
                    >
                      Browse...
                    </button>
                  </div>
                  {addPathStatus === "checking" && (
                    <div className="flex items-center space-x-1.5 text-[11px] text-zinc-400">
                      <RefreshCw size={11} className="animate-spin text-sky-400" />
                      <span>Checking repository...</span>
                    </div>
                  )}
                  {addPathStatus === "valid" && (
                    <div className="flex items-center space-x-1.5 text-[11px] text-emerald-400">
                      <CheckCircle2 size={12} />
                      <span>Valid Git repository</span>
                    </div>
                  )}
                  {addPathStatus === "invalid" && (
                    <div className="flex items-center space-x-1.5 text-[11px] text-rose-400">
                      <AlertCircle size={12} />
                      <span>Selected folder is not a valid Git repository</span>
                    </div>
                  )}
                </div>

                <div className="flex items-end space-x-2">
                  <div className="flex-1 space-y-1.5">
                    <label className="font-medium text-zinc-300 block">
                      Repository Title:
                    </label>
                    <input
                      type="text"
                      value={addTitle}
                      onChange={(e) => {
                        setAddTitleTouched(true);
                        setAddTitle(e.target.value);
                      }}
                      placeholder="e.g. My Project"
                      className="w-full bg-[#141416] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 text-xs focus:outline-hidden focus:border-sky-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={addPathStatus !== "valid"}
                    className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded bg-sky-600 hover:bg-sky-500 disabled:bg-sky-900/40 disabled:text-zinc-500 text-white font-semibold transition cursor-pointer shrink-0 shadow"
                  >
                    <FolderOpen size={14} />
                    <span>Add</span>
                  </button>
                </div>
              </form>

              <div className="border border-zinc-800 rounded-md overflow-hidden bg-[#18181b]">
                <div className="px-3 py-2 bg-[#232327] border-b border-zinc-800 flex items-center justify-between">
                  <span className="font-semibold text-zinc-300 text-[10px] uppercase tracking-wider">
                    Recent Repositories ({recentRepos.length})
                  </span>
                  {recentRepos.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearRecents}
                      className="text-[10px] text-zinc-400 hover:text-red-300 transition cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>

                <div className="max-h-56 overflow-y-auto divide-y divide-zinc-800/50">
                  {recentRepos.length === 0 ? (
                    <div className="p-4 text-center text-zinc-500 text-[11px] italic">
                      No recent repositories yet
                    </div>
                  ) : (
                    recentRepos.map((rec) => {
                      const isActive =
                        rec.path.toLowerCase() === activeRepoPath.toLowerCase();
                      const isMissing = invalidRepoPaths.has(rec.path.toLowerCase());
                      return (
                        <div
                          key={rec.path}
                          onClick={async () => {
                            if (!isMissing) {
                              onClose();
                            }
                            await onSelectRecent(rec);
                          }}
                          className={`group px-3 py-2 flex items-center justify-between gap-2 cursor-pointer transition ${
                            isActive && !isMissing
                              ? "bg-sky-600/15 text-sky-200"
                              : isMissing
                              ? "hover:bg-amber-950/30 text-zinc-400"
                              : "hover:bg-zinc-800/80 text-zinc-200"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center space-x-1.5">
                              {isMissing ? (
                                <AlertTriangle
                                  size={12}
                                  className="text-amber-400 shrink-0"
                                />
                              ) : (
                                <Folder
                                  size={12}
                                  className={
                                    isActive
                                      ? "text-sky-400 shrink-0"
                                      : "text-zinc-400 shrink-0"
                                  }
                                />
                              )}
                              <span
                                className={`font-medium truncate ${
                                  isMissing ? "text-amber-200/90" : ""
                                }`}
                              >
                                {rec.name}
                              </span>
                              {isActive && !isMissing && (
                                <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30">
                                  Active
                                </span>
                              )}
                              {isMissing && (
                                <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                  Not found
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-zinc-500 font-mono truncate pl-4">
                              {rec.path}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => onRemoveRecent(rec.path, e)}
                            className="p-1 rounded text-zinc-500 hover:text-red-400 hover:bg-red-950/40 opacity-0 group-hover:opacity-100 transition cursor-pointer shrink-0"
                            title="Remove from recent list"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: CLONE */}
          {activeTab === "clone" && (
            <form onSubmit={handleCloneSubmit} className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="font-medium text-zinc-300 block">
                  Source URL (HTTPS or SSH):
                </label>
                <input
                  type="text"
                  value={cloneUrl}
                  onChange={(e) => handleCloneUrlChange(e.target.value)}
                  onBlur={() => validateCloneUrl(cloneUrl)}
                  placeholder="https://github.com/user/repository.git"
                  className="w-full bg-[#18181b] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-sky-500"
                  autoFocus
                />
                {cloneUrlStatus === "checking" && (
                  <div className="flex items-center space-x-1.5 text-[11px] text-zinc-400">
                    <RefreshCw size={11} className="animate-spin text-sky-400" />
                    <span>Checking remote Git repository...</span>
                  </div>
                )}
                {cloneUrlStatus === "valid" && (
                  <div className="flex items-center space-x-1.5 text-[11px] text-emerald-400">
                    <CheckCircle2 size={12} />
                    <span>Valid remote Git repository</span>
                  </div>
                )}
                {cloneUrlStatus === "invalid" && (
                  <div
                    className="flex items-start space-x-1.5 text-[11px] text-rose-400"
                    title={cloneUrlError || undefined}
                  >
                    <AlertCircle size={12} className="shrink-0 mt-0.5" />
                    <span>No valid Git repository detected at this URL.</span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-zinc-300 block">
                  Destination Path (must be an empty folder):
                </label>
                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    value={cloneDestDir}
                    onChange={(e) => handleCloneDestChange(e.target.value)}
                    placeholder="Select an empty destination folder..."
                    className="flex-1 bg-[#18181b] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleBrowseDir(
                        handleCloneDestChange,
                        "Select empty destination folder for clone",
                      )
                    }
                    className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 transition cursor-pointer shrink-0"
                  >
                    Browse...
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-zinc-300 block">
                  Repository Title:
                </label>
                <input
                  type="text"
                  value={cloneTitle}
                  onChange={(e) => {
                    setCloneTitleTouched(true);
                    setCloneTitle(e.target.value);
                  }}
                  placeholder="Title shown in the tab"
                  className="w-full bg-[#18181b] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 text-xs focus:outline-hidden focus:border-sky-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition cursor-pointer font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    cloneUrlStatus !== "valid" ||
                    !cloneDestDir.trim() ||
                    !cloneTitle.trim()
                  }
                  className="flex items-center space-x-1.5 px-4 py-1.5 rounded bg-sky-600 hover:bg-sky-500 disabled:bg-sky-900/40 disabled:text-zinc-500 text-white font-semibold transition cursor-pointer shadow"
                >
                  <Cloud size={14} />
                  <span>Clone Repository</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: CREATE */}
          {activeTab === "create" && (
            <form onSubmit={handleCreateSubmit} className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="font-medium text-zinc-300 block">
                  Destination Path:
                </label>
                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    value={createDestDir}
                    onChange={(e) => handleCreateDirChange(e.target.value)}
                    onBlur={() => validateCreatePath(createDestDir)}
                    placeholder="Select folder to initialize Git repository..."
                    className="flex-1 bg-[#18181b] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleBrowseDir(
                        (dir) => {
                          handleCreateDirChange(dir);
                          validateCreatePath(dir);
                        },
                        "Select folder to initialize Git repository",
                      )
                    }
                    className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 transition cursor-pointer shrink-0"
                  >
                    Browse...
                  </button>
                </div>
                {createPathStatus === "checking" && (
                  <div className="flex items-center space-x-1.5 text-[11px] text-zinc-400">
                    <RefreshCw size={11} className="animate-spin text-sky-400" />
                    <span>Checking folder...</span>
                  </div>
                )}
                {createPathStatus === "valid" && (
                  <div className="flex items-center space-x-1.5 text-[11px] text-emerald-400">
                    <CheckCircle2 size={12} />
                    <span>Folder is ready to initialize a new Git repository</span>
                  </div>
                )}
                {createPathStatus === "already_git" && (
                  <div className="flex items-center space-x-1.5 text-[11px] text-rose-400">
                    <AlertCircle size={12} />
                    <span>Selected folder is already a Git repository</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="font-medium text-zinc-300 block">
                    Repository Title:
                  </label>
                  <input
                    type="text"
                    value={createTitle}
                    onChange={(e) => {
                      setCreateTitleTouched(true);
                      setCreateTitle(e.target.value);
                    }}
                    placeholder="Title shown in the tab"
                    className="w-full bg-[#18181b] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 text-xs focus:outline-hidden focus:border-sky-500"
                    autoFocus
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-medium text-zinc-300 block">
                    Initial Branch:
                  </label>
                  <input
                    type="text"
                    value={createBranch}
                    onChange={(e) => setCreateBranch(e.target.value)}
                    placeholder="main"
                    className="w-full bg-[#18181b] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-sky-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition cursor-pointer font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createPathStatus !== "valid" || !createTitle.trim()}
                  className="flex items-center space-x-1.5 px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-900/40 disabled:text-zinc-500 text-white font-semibold transition cursor-pointer shadow"
                >
                  <Plus size={14} />
                  <span>Create Repository</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
