import React, { useState, useEffect, useRef } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import {
  RemoteInfo,
  RepoIdentity,
  addRemote,
  removeRemote,
  updateRemoteUrl,
  checkRemoteRepoUrl,
  getRepoIdentity,
  setRepoIdentity,
} from "../api/git";
import {
  Settings,
  Cloud,
  User,
  Plus,
  Pencil,
  Trash2,
  X,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
} from "./Icons";

interface RepoSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  repoPath: string;
  repoTitle: string;
  remotes: RemoteInfo[];
  onRefresh: () => void;
  onRenameTitle: (newTitle: string) => void;
}

type SettingsTab = "remotes" | "general";

export const RepoSettingsModal: React.FC<RepoSettingsModalProps> = ({
  isOpen,
  onClose,
  repoPath,
  repoTitle,
  remotes,
  onRefresh,
  onRenameTitle,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>("remotes");
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Remotes state
  const [newRemoteName, setNewRemoteName] = useState("");
  const [newRemoteUrl, setNewRemoteUrl] = useState("");
  const [newUrlStatus, setNewUrlStatus] = useState<
    "idle" | "checking" | "valid" | "invalid"
  >("idle");
  const [newUrlError, setNewUrlError] = useState<string | null>(null);
  const lastCheckedNewUrlRef = useRef<string>("");

  const [editingRemote, setEditingRemote] = useState<string | null>(null);
  const [editUrlValue, setEditUrlValue] = useState("");
  const [editUrlStatus, setEditUrlStatus] = useState<
    "idle" | "checking" | "valid" | "invalid"
  >("idle");
  const [editUrlError, setEditUrlError] = useState<string | null>(null);
  const lastCheckedEditUrlRef = useRef<string>("");

  const [remoteBusy, setRemoteBusy] = useState(false);

  // General state
  const [titleInput, setTitleInput] = useState(repoTitle);
  const [identity, setIdentity] = useState<RepoIdentity | null>(null);
  const [localName, setLocalName] = useState("");
  const [localEmail, setLocalEmail] = useState("");
  const [loadingIdentity, setLoadingIdentity] = useState(false);
  const [savingGeneral, setSavingGeneral] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setError(null);
      setSuccessMsg(null);
      setNewRemoteName("");
      setNewRemoteUrl("");
      setNewUrlStatus("idle");
      setNewUrlError(null);
      lastCheckedNewUrlRef.current = "";
      setEditingRemote(null);
      setEditUrlValue("");
      setEditUrlStatus("idle");
      setEditUrlError(null);
      lastCheckedEditUrlRef.current = "";
      setActiveTab("remotes");
      return;
    }

    setTitleInput(repoTitle);
    if (repoPath) {
      let cancelled = false;
      setLoadingIdentity(true);
      getRepoIdentity(repoPath)
        .then((id) => {
          if (cancelled) return;
          setIdentity(id);
          setLocalName(id.local_name || "");
          setLocalEmail(id.local_email || "");
        })
        .catch(() => {
          if (!cancelled) setIdentity(null);
        })
        .finally(() => {
          if (!cancelled) setLoadingIdentity(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [isOpen, repoPath, repoTitle]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const flashSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const validateNewUrl = async (rawUrl: string): Promise<boolean> => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      setNewUrlStatus("idle");
      setNewUrlError(null);
      lastCheckedNewUrlRef.current = "";
      return false;
    }
    if (trimmed === lastCheckedNewUrlRef.current && newUrlStatus === "valid") {
      return true;
    }

    lastCheckedNewUrlRef.current = trimmed;
    setNewUrlStatus("checking");
    setNewUrlError(null);
    try {
      const ok = await checkRemoteRepoUrl(trimmed);
      if (lastCheckedNewUrlRef.current === trimmed) {
        setNewUrlStatus(ok ? "valid" : "invalid");
      }
      return ok;
    } catch (err: unknown) {
      if (lastCheckedNewUrlRef.current === trimmed) {
        setNewUrlStatus("invalid");
        setNewUrlError(typeof err === "string" ? err : String(err));
      }
      return false;
    }
  };

  const validateEditUrl = async (rawUrl: string): Promise<boolean> => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      setEditUrlStatus("idle");
      setEditUrlError(null);
      lastCheckedEditUrlRef.current = "";
      return false;
    }
    if (trimmed === lastCheckedEditUrlRef.current && editUrlStatus === "valid") {
      return true;
    }

    lastCheckedEditUrlRef.current = trimmed;
    setEditUrlStatus("checking");
    setEditUrlError(null);
    try {
      const ok = await checkRemoteRepoUrl(trimmed);
      if (lastCheckedEditUrlRef.current === trimmed) {
        setEditUrlStatus(ok ? "valid" : "invalid");
      }
      return ok;
    } catch (err: unknown) {
      if (lastCheckedEditUrlRef.current === trimmed) {
        setEditUrlStatus("invalid");
        setEditUrlError(typeof err === "string" ? err : String(err));
      }
      return false;
    }
  };

  const handleAddRemote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRemoteName.trim() || !newRemoteUrl.trim()) return;
    if (newUrlStatus !== "valid") {
      const ok = await validateNewUrl(newRemoteUrl);
      if (!ok) return;
    }
    setRemoteBusy(true);
    setError(null);
    try {
      await addRemote(repoPath, newRemoteName.trim(), newRemoteUrl.trim());
      setNewRemoteName("");
      setNewRemoteUrl("");
      setNewUrlStatus("idle");
      setNewUrlError(null);
      lastCheckedNewUrlRef.current = "";
      onRefresh();
      flashSuccess("Remote added successfully.");
    } catch (err: unknown) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setRemoteBusy(false);
    }
  };

  const handleSaveEditRemote = async (remoteName: string) => {
    if (!editUrlValue.trim()) return;
    if (editUrlStatus !== "valid") {
      const ok = await validateEditUrl(editUrlValue);
      if (!ok) return;
    }
    setRemoteBusy(true);
    setError(null);
    try {
      await updateRemoteUrl(repoPath, remoteName, editUrlValue.trim());
      setEditingRemote(null);
      setEditUrlValue("");
      setEditUrlStatus("idle");
      setEditUrlError(null);
      lastCheckedEditUrlRef.current = "";
      onRefresh();
      flashSuccess(`Updated URL for '${remoteName}'.`);
    } catch (err: unknown) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setRemoteBusy(false);
    }
  };

  const handleRemoveRemote = async (remoteName: string) => {
    const confirmed = await ask(
      `Are you sure you want to remove remote '${remoteName}'?`,
      {
        title: "Remove Remote",
        kind: "warning",
        okLabel: "Remove",
        cancelLabel: "Cancel",
      },
    );
    if (!confirmed) return;

    setRemoteBusy(true);
    setError(null);
    try {
      await removeRemote(repoPath, remoteName);
      onRefresh();
      flashSuccess(`Removed remote '${remoteName}'.`);
    } catch (err: unknown) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setRemoteBusy(false);
    }
  };

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGeneral(true);
    setError(null);
    try {
      const trimmedTitle = titleInput.trim();
      if (trimmedTitle && trimmedTitle !== repoTitle) {
        onRenameTitle(trimmedTitle);
      }
      const updated = await setRepoIdentity(
        repoPath,
        localName.trim() || null,
        localEmail.trim() || null,
      );
      setIdentity(updated);
      flashSuccess("Repository settings saved.");
    } catch (err: unknown) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setSavingGeneral(false);
    }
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
              <Settings size={16} className="text-sky-400" />
              <span>Repository Settings</span>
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
                setActiveTab("remotes");
                setError(null);
              }}
              className={`flex items-center space-x-1.5 px-3.5 py-2 text-xs font-semibold rounded-t border-t border-x transition cursor-pointer ${
                activeTab === "remotes"
                  ? "bg-[#1f1f23] text-sky-300 border-zinc-700/80 -mb-px"
                  : "bg-transparent text-zinc-400 hover:text-zinc-200 border-transparent"
              }`}
            >
              <Cloud size={13} />
              <span>Remotes ({remotes.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("general");
                setError(null);
              }}
              className={`flex items-center space-x-1.5 px-3.5 py-2 text-xs font-semibold rounded-t border-t border-x transition cursor-pointer ${
                activeTab === "general"
                  ? "bg-[#1f1f23] text-sky-300 border-zinc-700/80 -mb-px"
                  : "bg-transparent text-zinc-400 hover:text-zinc-200 border-transparent"
              }`}
            >
              <User size={13} />
              <span>General</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-950/50 border border-red-800 text-red-200 rounded text-xs flex items-start space-x-2">
              <AlertCircle size={15} className="text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1 whitespace-pre-wrap font-mono text-[11px] leading-relaxed">
                {error}
              </div>
            </div>
          )}

          {successMsg && (
            <div className="p-2.5 bg-emerald-950/50 border border-emerald-800 text-emerald-200 rounded text-xs flex items-center space-x-2">
              <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* TAB 1: REMOTES */}
          {activeTab === "remotes" && (
            <div className="space-y-4">
              <div className="border border-zinc-800 rounded-md overflow-hidden bg-[#18181b]">
                <div className="px-3 py-2 bg-[#232327] border-b border-zinc-800 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Configured Remotes
                </div>
                <div className="divide-y divide-zinc-800/60">
                  {remotes.length === 0 ? (
                    <div className="p-4 text-center text-zinc-500 italic text-[11px]">
                      No remote repositories configured yet.
                    </div>
                  ) : (
                    remotes.map((r) => (
                      <div key={r.name} className="p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-zinc-100 font-mono">
                              {r.name}
                            </div>
                            {editingRemote !== r.name && (
                              <div className="text-[11px] text-zinc-400 font-mono truncate">
                                {r.url || "No URL"}
                              </div>
                            )}
                          </div>
                          {editingRemote !== r.name && (
                            <div className="flex items-center space-x-1 shrink-0">
                              <button
                                type="button"
                                disabled={remoteBusy}
                                onClick={() => {
                                  setEditingRemote(r.name);
                                  setEditUrlValue(r.url || "");
                                  setEditUrlStatus("idle");
                                  setEditUrlError(null);
                                  lastCheckedEditUrlRef.current = "";
                                }}
                                className="p-1.5 rounded text-zinc-400 hover:text-sky-300 hover:bg-zinc-800 transition cursor-pointer"
                                title="Edit remote URL"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                disabled={remoteBusy}
                                onClick={() => handleRemoveRemote(r.name)}
                                className="p-1.5 rounded text-zinc-400 hover:text-red-400 hover:bg-red-950/40 transition cursor-pointer"
                                title="Remove remote"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          )}
                        </div>

                        {editingRemote === r.name && (
                          <div className="space-y-1.5">
                            <div className="flex items-center space-x-2">
                              <input
                                type="text"
                                value={editUrlValue}
                                onChange={(e) => {
                                  setEditUrlValue(e.target.value);
                                  setEditUrlStatus("idle");
                                  setEditUrlError(null);
                                  lastCheckedEditUrlRef.current = "";
                                }}
                                onBlur={(e) => validateEditUrl(e.target.value)}
                                className="flex-1 bg-[#141416] border border-zinc-700 rounded px-2 py-1 text-zinc-100 font-mono text-[11px] focus:outline-hidden focus:border-sky-500"
                                autoFocus
                              />
                              <button
                                type="button"
                                disabled={
                                  remoteBusy ||
                                  !editUrlValue.trim() ||
                                  editUrlStatus !== "valid"
                                }
                                onClick={() => handleSaveEditRemote(r.name)}
                                className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 disabled:bg-sky-900/40 disabled:text-zinc-500 text-white font-semibold text-[11px] transition cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRemote(null);
                                  setEditUrlStatus("idle");
                                  setEditUrlError(null);
                                  lastCheckedEditUrlRef.current = "";
                                }}
                                className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] transition cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                            {editUrlStatus === "checking" && (
                              <div className="flex items-center space-x-1.5 text-[11px] text-zinc-400">
                                <RefreshCw size={11} className="animate-spin text-sky-400" />
                                <span>Verifying remote Git repository...</span>
                              </div>
                            )}
                            {editUrlStatus === "valid" && (
                              <div className="flex items-center space-x-1.5 text-[11px] text-emerald-400">
                                <CheckCircle2 size={11} />
                                <span>Valid Git repository.</span>
                              </div>
                            )}
                            {editUrlStatus === "invalid" && (
                              <div
                                className="flex items-center space-x-1.5 text-[11px] text-red-400"
                                title={editUrlError || undefined}
                              >
                                <AlertCircle size={11} className="shrink-0" />
                                <span>
                                  No valid Git repository detected at this URL.
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Add new remote */}
              <form
                onSubmit={handleAddRemote}
                className="p-3 bg-[#18181b] border border-zinc-800 rounded-md space-y-2.5"
              >
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
                  Add New Remote
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newRemoteName}
                    onChange={(e) => setNewRemoteName(e.target.value)}
                    placeholder="Name (e.g. origin)"
                    className="col-span-1 bg-[#141416] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-sky-500"
                  />
                  <input
                    type="text"
                    value={newRemoteUrl}
                    onChange={(e) => {
                      setNewRemoteUrl(e.target.value);
                      setNewUrlStatus("idle");
                      setNewUrlError(null);
                      lastCheckedNewUrlRef.current = "";
                    }}
                    onBlur={(e) => validateNewUrl(e.target.value)}
                    placeholder="URL (HTTPS or SSH)"
                    className="col-span-2 bg-[#141416] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-sky-500"
                  />
                </div>
                {newUrlStatus === "checking" && (
                  <div className="flex items-center space-x-1.5 text-[11px] text-zinc-400">
                    <RefreshCw size={11} className="animate-spin text-sky-400" />
                    <span>Verifying remote Git repository...</span>
                  </div>
                )}
                {newUrlStatus === "valid" && (
                  <div className="flex items-center space-x-1.5 text-[11px] text-emerald-400">
                    <CheckCircle2 size={11} />
                    <span>Valid Git repository.</span>
                  </div>
                )}
                {newUrlStatus === "invalid" && (
                  <div
                    className="flex items-center space-x-1.5 text-[11px] text-red-400"
                    title={newUrlError || undefined}
                  >
                    <AlertCircle size={11} className="shrink-0" />
                    <span>
                      No valid Git repository detected at this URL.
                    </span>
                  </div>
                )}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={
                      remoteBusy ||
                      !newRemoteName.trim() ||
                      !newRemoteUrl.trim() ||
                      newUrlStatus !== "valid"
                    }
                    className="flex items-center space-x-1.5 px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 disabled:bg-sky-900/40 disabled:text-zinc-500 text-white font-semibold transition cursor-pointer shadow"
                  >
                    <Plus size={13} />
                    <span>Add Remote</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 2: GENERAL */}
          {activeTab === "general" && (
            <form onSubmit={handleSaveGeneral} className="space-y-4">
              <div className="p-3 bg-[#18181b] border border-zinc-800 rounded-md space-y-2.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
                  Display
                </span>
                <div className="space-y-1.5">
                  <label className="font-medium text-zinc-300 block">
                    Repository Title (shown in tab):
                  </label>
                  <input
                    type="text"
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    className="w-full bg-[#141416] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 text-xs focus:outline-hidden focus:border-sky-500"
                  />
                </div>
                <div className="text-[10px] text-zinc-500 font-mono truncate" title={repoPath}>
                  Path: {repoPath}
                </div>
              </div>

              <div className="p-3 bg-[#18181b] border border-zinc-800 rounded-md space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Local Git Identity Override
                  </span>
                  {loadingIdentity && (
                    <RefreshCw size={11} className="animate-spin text-sky-400" />
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="font-medium text-zinc-300 block">
                    User Name (<code>user.name</code>):
                  </label>
                  <input
                    type="text"
                    value={localName}
                    onChange={(e) => setLocalName(e.target.value)}
                    placeholder={
                      identity?.global_name
                        ? `Global: ${identity.global_name}`
                        : "Leave empty to use global config"
                    }
                    className="w-full bg-[#141416] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 text-xs focus:outline-hidden focus:border-sky-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-medium text-zinc-300 block">
                    User Email (<code>user.email</code>):
                  </label>
                  <input
                    type="email"
                    value={localEmail}
                    onChange={(e) => setLocalEmail(e.target.value)}
                    placeholder={
                      identity?.global_email
                        ? `Global: ${identity.global_email}`
                        : "Leave empty to use global config"
                    }
                    className="w-full bg-[#141416] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-sky-500"
                  />
                </div>

                <p className="text-[10px] text-zinc-500">
                  Leaving a field empty removes the local override and falls back to your global Git configuration.
                </p>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition cursor-pointer font-medium"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={savingGeneral}
                  className="flex items-center space-x-1.5 px-4 py-1.5 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-semibold transition cursor-pointer shadow"
                >
                  {savingGeneral ? (
                    <>
                      <RefreshCw size={13} className="animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={14} />
                      <span>Save Settings</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer for Remotes tab */}
        {activeTab === "remotes" && (
          <div className="flex items-center justify-end px-4 py-2.5 bg-[#242428] border-t border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition cursor-pointer font-medium text-xs"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
