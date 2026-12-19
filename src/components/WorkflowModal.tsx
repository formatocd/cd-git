import React, { useState, useEffect } from "react";
import {
  WorkflowConfig,
  getWorkflowConfig,
  initWorkflow,
} from "../api/git";
import { GitBranch, GitPullRequest, X, AlertCircle, RefreshCw, Play, CheckCircle2 } from "./Icons";

interface WorkflowModalProps {
  isOpen: boolean;
  onClose: () => void;
  repoPath: string;
  currentBranch: string | null;
  onInitialized: () => void;
  onStartWorkflowBranch: (kind: "feature" | "release" | "hotfix", name: string) => Promise<void>;
  onFinishWorkflowBranch: (params: {
    kind: "feature" | "release" | "hotfix";
    branchName: string;
    deleteBranch: boolean;
    squash: boolean;
    createTag: boolean;
    tagName?: string;
    tagMessage?: string;
  }) => Promise<void>;
}

export const WorkflowModal: React.FC<WorkflowModalProps> = ({
  isOpen,
  onClose,
  repoPath,
  currentBranch,
  onInitialized,
  onStartWorkflowBranch,
  onFinishWorkflowBranch,
}) => {
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<WorkflowConfig | null>(null);
  const [tab, setTab] = useState<"actions" | "configure">("actions");

  // Setup form state
  const [mode, setMode] = useState<"githubflow" | "gitflow">("githubflow");
  const [mainBranch, setMainBranch] = useState("main");
  const [developBranch, setDevelopBranch] = useState("develop");
  const [featurePrefix, setFeaturePrefix] = useState("feature/");
  const [releasePrefix, setReleasePrefix] = useState("fix/");
  const [hotfixPrefix, setHotfixPrefix] = useState("hotfix/");
  const [versionTagPrefix, setVersionTagPrefix] = useState("");

  // Start branch state
  const [startKind, setStartKind] = useState<"feature" | "release" | "hotfix">("feature");
  const [startName, setStartName] = useState("");

  // Finish branch state
  const [deleteBranch, setDeleteBranch] = useState(true);
  const [squash, setSquash] = useState(false);
  const [createTag, setCreateTag] = useState(false);
  const [tagName, setTagName] = useState("");
  const [tagMessage, setTagMessage] = useState("");

  useEffect(() => {
    if (!isOpen || !repoPath) {
      setError(null);
      setStartName("");
      setTagName("");
      setTagMessage("");
      return;
    }

    let cancelled = false;
    setLoadingConfig(true);
    setError(null);

    getWorkflowConfig(repoPath)
      .then((cfg) => {
        if (cancelled) return;
        setConfig(cfg);
        const m = cfg.mode === "gitflow" ? "gitflow" : "githubflow";
        setMode(m);
        setMainBranch(cfg.main_branch || "main");
        setDevelopBranch(cfg.develop_branch || "develop");
        setFeaturePrefix(cfg.feature_prefix || "feature/");
        setReleasePrefix(cfg.release_prefix || (m === "githubflow" ? "fix/" : "release/"));
        setHotfixPrefix(cfg.hotfix_prefix || "hotfix/");
        setVersionTagPrefix(cfg.version_tag_prefix || "");
        setTab(cfg.initialized ? "actions" : "configure");

        // Default tag checkbox: true only for Git Flow release/hotfix
        if (currentBranch) {
          const isRel = cfg.release_prefix && currentBranch.startsWith(cfg.release_prefix);
          const isHot = cfg.hotfix_prefix && currentBranch.startsWith(cfg.hotfix_prefix);
          setCreateTag(m === "gitflow" && (Boolean(isRel) || Boolean(isHot)));
        } else {
          setCreateTag(false);
        }
        setSquash(false);
        setDeleteBranch(true);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(typeof err === "string" ? err : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingConfig(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, repoPath, currentBranch]);

  if (!isOpen) return null;

  const handleModeSwitch = (nextMode: "githubflow" | "gitflow") => {
    setMode(nextMode);
    if (nextMode === "githubflow" && releasePrefix === "release/") {
      setReleasePrefix("fix/");
    } else if (nextMode === "gitflow" && releasePrefix === "fix/") {
      setReleasePrefix("release/");
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setError(null);

    try {
      const saved = await initWorkflow(repoPath, {
        initialized: true,
        mode,
        main_branch: mainBranch.trim() || "main",
        develop_branch: developBranch.trim() || "develop",
        feature_prefix: featurePrefix.trim(),
        release_prefix: releasePrefix.trim(),
        hotfix_prefix: hotfixPrefix.trim(),
        version_tag_prefix: versionTagPrefix.trim(),
      });
      setConfig(saved);
      setTab("actions");
      onInitialized();
    } catch (err: unknown) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setSavingConfig(false);
    }
  };

  // Detect active workflow branch
  const activeWorkflowBranch: {
    kind: "feature" | "release" | "hotfix";
    label: string;
    branch: string;
  } | null = (() => {
    if (!config || !currentBranch) return null;
    if (config.feature_prefix && currentBranch.startsWith(config.feature_prefix)) {
      return { kind: "feature", label: "Feature", branch: currentBranch };
    }
    if (config.release_prefix && currentBranch.startsWith(config.release_prefix)) {
      return {
        kind: "release",
        label: config.mode === "gitflow" ? "Release" : "Fix",
        branch: currentBranch,
      };
    }
    if (config.hotfix_prefix && currentBranch.startsWith(config.hotfix_prefix)) {
      return { kind: "hotfix", label: "Hotfix", branch: currentBranch };
    }
    return null;
  })();

  const startPrefix =
    startKind === "feature"
      ? config?.feature_prefix ?? featurePrefix
      : startKind === "release"
      ? config?.release_prefix ?? releasePrefix
      : config?.hotfix_prefix ?? hotfixPrefix;

  const startBaseBranch =
    config?.mode === "gitflow" && startKind !== "hotfix"
      ? config.develop_branch
      : config?.main_branch ?? mainBranch;

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = startName.trim();
    if (!trimmed) {
      setError("Please enter a branch name.");
      return;
    }
    onClose();
    await onStartWorkflowBranch(startKind, trimmed);
  };

  const handleFinish = async () => {
    if (!activeWorkflowBranch) return;
    onClose();
    await onFinishWorkflowBranch({
      kind: activeWorkflowBranch.kind,
      branchName: activeWorkflowBranch.branch,
      deleteBranch,
      squash,
      createTag,
      tagName: tagName.trim() || undefined,
      tagMessage: tagMessage.trim() || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div
        className="w-full max-w-lg bg-[#1f1f23] border border-zinc-700/80 rounded-lg shadow-2xl overflow-hidden flex flex-col text-xs text-zinc-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#27272b] border-b border-zinc-700/80">
          <div className="flex items-center space-x-2 font-semibold text-sm text-zinc-100">
            <GitPullRequest size={16} className="text-teal-400" />
            <span>Repository Workflow</span>
            {config?.initialized && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-300 border border-teal-500/30 font-medium">
                {config.mode === "gitflow" ? "Git Flow" : "GitHub Flow"}
              </span>
            )}
          </div>
          <div className="flex items-center space-x-2">
            {config?.initialized && (
              <button
                type="button"
                onClick={() => setTab(tab === "actions" ? "configure" : "actions")}
                className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] transition cursor-pointer"
              >
                {tab === "actions" ? "Configure" : "Back to Actions"}
              </button>
            )}
            <button
              onClick={onClose}
              className="text-zinc-400 hover:text-zinc-200 p-1 rounded hover:bg-zinc-700/50 transition cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-950/50 border border-red-800 text-red-200 rounded text-xs flex items-start space-x-2">
              <AlertCircle size={15} className="text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1 whitespace-pre-wrap font-mono text-[11px] leading-relaxed">
                {error}
              </div>
            </div>
          )}

          {loadingConfig ? (
            <div className="py-8 flex items-center justify-center space-x-2 text-zinc-400">
              <RefreshCw size={15} className="animate-spin text-teal-400" />
              <span>Loading workflow configuration...</span>
            </div>
          ) : tab === "configure" ? (
            <form onSubmit={handleSaveConfig} className="space-y-4">
              {/* Mode selector */}
              <div className="space-y-2">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
                  Select Workflow Mode
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleModeSwitch("githubflow")}
                    className={`p-3 rounded-md border text-left transition cursor-pointer ${
                      mode === "githubflow"
                        ? "bg-teal-950/40 border-teal-500/70 text-teal-100"
                        : "bg-[#18181b] border-zinc-800 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    <div className="font-semibold text-xs text-zinc-100">GitHub Flow</div>
                    <p className="text-[10px] text-zinc-400 mt-1 leading-snug">
                      Single <span className="font-mono text-zinc-300">main</span> branch. Features &amp; fixes branch from and merge back to main. Tags are optional.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleModeSwitch("gitflow")}
                    className={`p-3 rounded-md border text-left transition cursor-pointer ${
                      mode === "gitflow"
                        ? "bg-teal-950/40 border-teal-500/70 text-teal-100"
                        : "bg-[#18181b] border-zinc-800 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    <div className="font-semibold text-xs text-zinc-100">Git Flow</div>
                    <p className="text-[10px] text-zinc-400 mt-1 leading-snug">
                      Classic <span className="font-mono text-zinc-300">main</span> + <span className="font-mono text-zinc-300">develop</span> with feature, release &amp; hotfix branches.
                    </p>
                  </button>
                </div>
              </div>

              {/* Branches */}
              <div className="p-3 bg-[#18181b] border border-zinc-800 rounded-md space-y-3">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
                  Base Branches
                </span>
                <div className={`grid ${mode === "gitflow" ? "grid-cols-2" : "grid-cols-1"} gap-3`}>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-300 block">Main / Production:</label>
                    <input
                      type="text"
                      value={mainBranch}
                      onChange={(e) => setMainBranch(e.target.value)}
                      className="w-full bg-[#141416] border border-zinc-700 rounded px-2 py-1 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-teal-500"
                    />
                  </div>
                  {mode === "gitflow" && (
                    <div className="space-y-1">
                      <label className="text-[11px] text-zinc-300 block">Develop / Integration:</label>
                      <input
                        type="text"
                        value={developBranch}
                        onChange={(e) => setDevelopBranch(e.target.value)}
                        className="w-full bg-[#141416] border border-zinc-700 rounded px-2 py-1 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-teal-500"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Prefixes */}
              <div className="p-3 bg-[#18181b] border border-zinc-800 rounded-md space-y-3">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
                  Branch &amp; Tag Prefixes
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-300 block">Feature Prefix:</label>
                    <input
                      type="text"
                      value={featurePrefix}
                      onChange={(e) => setFeaturePrefix(e.target.value)}
                      className="w-full bg-[#141416] border border-zinc-700 rounded px-2 py-1 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-teal-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-300 block">
                      {mode === "gitflow" ? "Release Prefix:" : "Fix Prefix:"}
                    </label>
                    <input
                      type="text"
                      value={releasePrefix}
                      onChange={(e) => setReleasePrefix(e.target.value)}
                      className="w-full bg-[#141416] border border-zinc-700 rounded px-2 py-1 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-teal-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-300 block">Hotfix Prefix:</label>
                    <input
                      type="text"
                      value={hotfixPrefix}
                      onChange={(e) => setHotfixPrefix(e.target.value)}
                      className="w-full bg-[#141416] border border-zinc-700 rounded px-2 py-1 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-teal-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-300 block">Version Tag Prefix:</label>
                    <input
                      type="text"
                      value={versionTagPrefix}
                      onChange={(e) => setVersionTagPrefix(e.target.value)}
                      placeholder="e.g. v"
                      className="w-full bg-[#141416] border border-zinc-700 rounded px-2 py-1 text-zinc-100 font-mono text-xs focus:outline-hidden focus:border-teal-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition cursor-pointer font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="flex items-center space-x-1.5 px-4 py-1.5 rounded bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white font-semibold transition cursor-pointer shadow"
                >
                  {savingConfig ? (
                    <>
                      <RefreshCw size={13} className="animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={14} />
                      <span>Save Workflow Config</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {/* Active branch finish card */}
              {activeWorkflowBranch && (
                <div className="p-3.5 bg-teal-950/25 border border-teal-700/50 rounded-md space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <GitBranch size={14} className="text-teal-400" />
                      <span className="font-semibold text-zinc-100">
                        Finish Active {activeWorkflowBranch.label}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-teal-300 bg-teal-950/60 px-2 py-0.5 rounded border border-teal-800/60">
                      {activeWorkflowBranch.branch}
                    </span>
                  </div>

                  <p className="text-[11px] text-zinc-400">
                    {config?.mode === "gitflow" && activeWorkflowBranch.kind !== "feature"
                      ? `Merges '${activeWorkflowBranch.branch}' into '${config.main_branch}' and back into '${config.develop_branch}'.`
                      : `Merges '${activeWorkflowBranch.branch}' into '${
                          config?.mode === "gitflow" ? config.develop_branch : config?.main_branch
                        }'.`}
                  </p>

                  <div className="space-y-2 text-[11px]">
                    <label className="flex items-center space-x-2 cursor-pointer select-none text-zinc-300">
                      <input
                        type="checkbox"
                        checked={deleteBranch}
                        onChange={(e) => setDeleteBranch(e.target.checked)}
                        className="rounded border-zinc-700 bg-zinc-900 text-teal-500 focus:ring-0 cursor-pointer"
                      />
                      <span>Delete branch after merging</span>
                    </label>

                    {(config?.mode === "githubflow" || activeWorkflowBranch.kind === "feature") && (
                      <label className="flex items-center space-x-2 cursor-pointer select-none text-zinc-300">
                        <input
                          type="checkbox"
                          checked={squash}
                          onChange={(e) => setSquash(e.target.checked)}
                          className="rounded border-zinc-700 bg-zinc-900 text-teal-500 focus:ring-0 cursor-pointer"
                        />
                        <span>Squash commits before merging</span>
                      </label>
                    )}

                    <label className="flex items-center space-x-2 cursor-pointer select-none text-zinc-300">
                      <input
                        type="checkbox"
                        checked={createTag}
                        onChange={(e) => setCreateTag(e.target.checked)}
                        className="rounded border-zinc-700 bg-zinc-900 text-teal-500 focus:ring-0 cursor-pointer"
                      />
                      <span>Create tag on target branch</span>
                    </label>

                    {createTag && (
                      <div className="pl-5 grid grid-cols-2 gap-2 pt-1">
                        <input
                          type="text"
                          value={tagName}
                          onChange={(e) => setTagName(e.target.value)}
                          placeholder="Tag name (optional)"
                          className="bg-[#141416] border border-zinc-700 rounded px-2 py-1 text-zinc-100 font-mono text-[11px] focus:outline-hidden focus:border-teal-500"
                        />
                        <input
                          type="text"
                          value={tagMessage}
                          onChange={(e) => setTagMessage(e.target.value)}
                          placeholder="Tag message (optional)"
                          className="bg-[#141416] border border-zinc-700 rounded px-2 py-1 text-zinc-100 text-[11px] focus:outline-hidden focus:border-teal-500"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleFinish}
                      className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded bg-teal-600 hover:bg-teal-500 text-white font-semibold text-xs transition cursor-pointer shadow"
                    >
                      <CheckCircle2 size={13} />
                      <span>Finish {activeWorkflowBranch.label}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Start new workflow branch */}
              <form
                onSubmit={handleStart}
                className="p-3.5 bg-[#18181b] border border-zinc-800 rounded-md space-y-3"
              >
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
                  Start New Workflow Branch
                </span>

                <div className="flex items-center space-x-2">
                  {(["feature", "release", "hotfix"] as const).map((k) => {
                    const label =
                      k === "feature"
                        ? "Feature"
                        : k === "release"
                        ? config?.mode === "gitflow"
                          ? "Release"
                          : "Fix"
                        : "Hotfix";
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setStartKind(k)}
                        className={`px-3 py-1 rounded text-xs font-medium border transition cursor-pointer ${
                          startKind === k
                            ? "bg-teal-600/25 border-teal-500/60 text-teal-200"
                            : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>Branch Name:</span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      from <span className="text-zinc-300">{startBaseBranch}</span>
                    </span>
                  </div>
                  <div className="flex items-center bg-[#141416] border border-zinc-700 rounded overflow-hidden focus-within:border-teal-500">
                    {startPrefix && (
                      <span className="px-2 py-1.5 bg-zinc-900 text-zinc-400 font-mono text-xs border-r border-zinc-800 select-none">
                        {startPrefix}
                      </span>
                    )}
                    <input
                      type="text"
                      value={startName}
                      onChange={(e) => setStartName(e.target.value)}
                      placeholder="e.g. 25-user-auth"
                      className="flex-1 bg-transparent px-2.5 py-1.5 text-zinc-100 font-mono text-xs focus:outline-hidden"
                      autoFocus={!activeWorkflowBranch}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end space-x-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition cursor-pointer font-medium"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={!startName.trim()}
                    className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded bg-sky-600 hover:bg-sky-500 disabled:bg-sky-900/40 disabled:text-zinc-500 text-white font-semibold text-xs transition cursor-pointer shadow"
                  >
                    <Play size={12} />
                    <span>Start Branch</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
