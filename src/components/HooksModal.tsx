import React, { useState, useEffect } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import {
  CommitHookStatus,
  getPrepareCommitMsgHook,
  installPrepareCommitMsgHook,
  removePrepareCommitMsgHook,
} from "../api/git";
import {
  Hash,
  X,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  Trash2,
} from "./Icons";

interface HooksModalProps {
  isOpen: boolean;
  onClose: () => void;
  repoPath: string;
  onSaved: (message: string) => void;
}

type HookPreset = "github" | "jira" | "custom";
type GithubFormat = "append" | "prefix";
type JiraFormat = "bracket_prefix" | "colon_prefix" | "suffix";

function buildGithubScript(format: GithubFormat): string {
  const transformLine =
    format === "prefix"
      ? `sed -i.bak -e "1s/^/[#$ISSUE_ID] /" "$COMMIT_MSG_FILE"`
      : `sed -i.bak -e "1s/$/ #$ISSUE_ID/" "$COMMIT_MSG_FILE"`;

  return `#!/bin/sh
# Managed by easy-git
# easy-git-preset: github

COMMIT_MSG_FILE="$1"
COMMIT_SOURCE="$2"

case "$COMMIT_SOURCE" in
  merge|squash|commit) exit 0 ;;
esac

BRANCH_NAME=$(git symbolic-ref --short HEAD 2>/dev/null || true)
ISSUE_ID=$(printf "%s" "$BRANCH_NAME" | sed -n 's/.*\\/\\([0-9][0-9]*\\).*/\\1/p')

if [ -z "$ISSUE_ID" ]; then
  exit 0
fi

if grep -q "#$ISSUE_ID" "$COMMIT_MSG_FILE" 2>/dev/null; then
  exit 0
fi

${transformLine}
rm -f "$COMMIT_MSG_FILE.bak"
`;
}

function buildJiraScript(format: JiraFormat): string {
  const transformLine =
    format === "colon_prefix"
      ? `sed -i.bak -e "1s/^/$TICKET_KEY: /" "$COMMIT_MSG_FILE"`
      : format === "suffix"
      ? `sed -i.bak -e "1s/$/ ($TICKET_KEY)/" "$COMMIT_MSG_FILE"`
      : `sed -i.bak -e "1s/^/[$TICKET_KEY] /" "$COMMIT_MSG_FILE"`;

  return `#!/bin/sh
# Managed by easy-git
# easy-git-preset: jira

COMMIT_MSG_FILE="$1"
COMMIT_SOURCE="$2"

case "$COMMIT_SOURCE" in
  merge|squash|commit) exit 0 ;;
esac

BRANCH_NAME=$(git symbolic-ref --short HEAD 2>/dev/null || true)
TICKET_KEY=$(printf "%s" "$BRANCH_NAME" | grep -oE '[A-Za-z][A-Za-z0-9_]+-[0-9]+' | head -n 1 | tr '[:lower:]' '[:upper:]')

if [ -z "$TICKET_KEY" ]; then
  exit 0
fi

if grep -qi "$TICKET_KEY" "$COMMIT_MSG_FILE" 2>/dev/null; then
  exit 0
fi

${transformLine}
rm -f "$COMMIT_MSG_FILE.bak"
`;
}

export const HooksModal: React.FC<HooksModalProps> = ({
  isOpen,
  onClose,
  repoPath,
  onSaved,
}) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<CommitHookStatus | null>(null);

  const [preset, setPreset] = useState<HookPreset>("github");
  const [githubFormat, setGithubFormat] = useState<GithubFormat>("append");
  const [jiraFormat, setJiraFormat] = useState<JiraFormat>("bracket_prefix");
  const [scriptContent, setScriptContent] = useState<string>(() =>
    buildGithubScript("append"),
  );

  useEffect(() => {
    if (!isOpen || !repoPath) {
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    getPrepareCommitMsgHook(repoPath)
      .then((res) => {
        if (cancelled) return;
        setStatus(res);
        if (res.exists) {
          if (res.preset === "github") {
            setPreset("github");
            setGithubFormat(
              res.content.includes("[#$ISSUE_ID]") ? "prefix" : "append",
            );
          } else if (res.preset === "jira") {
            setPreset("jira");
            if (res.content.includes("$TICKET_KEY: ")) {
              setJiraFormat("colon_prefix");
            } else if (res.content.includes("($TICKET_KEY)")) {
              setJiraFormat("suffix");
            } else {
              setJiraFormat("bracket_prefix");
            }
          } else {
            setPreset("custom");
          }
          setScriptContent(res.content);
        } else {
          setPreset("github");
          setGithubFormat("append");
          setScriptContent(buildGithubScript("append"));
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(typeof err === "string" ? err : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, repoPath]);

  if (!isOpen) return null;

  const handleSelectPreset = (next: HookPreset) => {
    setPreset(next);
    if (next === "github") {
      setScriptContent(buildGithubScript(githubFormat));
    } else if (next === "jira") {
      setScriptContent(buildJiraScript(jiraFormat));
    } else if (!scriptContent.trim()) {
      setScriptContent("#!/bin/sh\n# Custom prepare-commit-msg hook\n");
    }
  };

  const handleGithubFormatChange = (fmt: GithubFormat) => {
    setGithubFormat(fmt);
    setScriptContent(buildGithubScript(fmt));
  };

  const handleJiraFormatChange = (fmt: JiraFormat) => {
    setJiraFormat(fmt);
    setScriptContent(buildJiraScript(fmt));
  };

  const handleInstall = async () => {
    if (!scriptContent.trim()) {
      setError("Hook script cannot be empty.");
      return;
    }

    if (status?.exists && !status.managed_by_easygit) {
      const confirmed = await ask(
        "A custom '.git/hooks/prepare-commit-msg' file already exists in this repository and was not created by easy-git.\n\nDo you want to overwrite it?",
        {
          title: "Overwrite Existing Hook",
          kind: "warning",
          okLabel: "Overwrite",
          cancelLabel: "Cancel",
        },
      );
      if (!confirmed) return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await installPrepareCommitMsgHook(repoPath, scriptContent);
      setStatus(updated);
      onSaved("Installed 'prepare-commit-msg' hook successfully.");
      onClose();
    } catch (err: unknown) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!status?.exists) return;
    const confirmed = await ask(
      "Are you sure you want to remove '.git/hooks/prepare-commit-msg' from this repository?",
      {
        title: "Remove Hook",
        kind: "warning",
        okLabel: "Remove Hook",
        cancelLabel: "Cancel",
      },
    );
    if (!confirmed) return;

    setSaving(true);
    setError(null);
    try {
      await removePrepareCommitMsgHook(repoPath);
      onSaved("Removed 'prepare-commit-msg' hook.");
      onClose();
    } catch (err: unknown) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div
        className="w-full max-w-xl bg-[#1f1f23] border border-zinc-700/80 rounded-lg shadow-2xl overflow-hidden flex flex-col text-xs text-zinc-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#27272b] border-b border-zinc-700/80">
          <div className="flex items-center space-x-2 font-semibold text-sm text-zinc-100">
            <Hash size={16} className="text-indigo-400" />
            <span>Commit Message Hook</span>
            <span className="font-mono text-[11px] text-zinc-400 font-normal">
              (prepare-commit-msg)
            </span>
          </div>
          <button
            onClick={onClose}
            disabled={saving}
            className="text-zinc-400 hover:text-zinc-200 p-1 rounded hover:bg-zinc-700/50 transition cursor-pointer"
          >
            <X size={15} />
          </button>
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

          {loading ? (
            <div className="py-8 flex items-center justify-center space-x-2 text-zinc-400">
              <RefreshCw size={15} className="animate-spin text-indigo-400" />
              <span>Inspecting repository hooks...</span>
            </div>
          ) : (
            <>
              {/* Current status banner */}
              <div className="px-3 py-2 bg-[#18181b] border border-zinc-800 rounded-md flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <span className="text-zinc-400">Current status:</span>
                  {!status?.exists ? (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700">
                      Not installed
                    </span>
                  ) : status.managed_by_easygit ? (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-medium">
                      Active ({status.preset})
                    </span>
                  ) : (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-medium">
                      Existing custom hook
                    </span>
                  )}
                </div>

                {status?.exists && (
                  <button
                    type="button"
                    onClick={handleRemove}
                    disabled={saving}
                    className="flex items-center space-x-1 px-2 py-1 rounded bg-red-950/40 hover:bg-red-900/50 border border-red-800/60 text-red-300 text-[11px] transition cursor-pointer"
                  >
                    <Trash2 size={12} />
                    <span>Remove Hook</span>
                  </button>
                )}
              </div>

              {/* Preset selector */}
              <div className="space-y-2">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
                  Hook Preset
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectPreset("github")}
                    className={`p-2.5 rounded-md border text-left transition cursor-pointer ${
                      preset === "github"
                        ? "bg-indigo-950/40 border-indigo-500/70 text-indigo-100"
                        : "bg-[#18181b] border-zinc-800 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    <div className="font-semibold text-xs text-zinc-100">
                      GitHub / GitLab
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5 font-mono">
                      feature/26 → #26
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectPreset("jira")}
                    className={`p-2.5 rounded-md border text-left transition cursor-pointer ${
                      preset === "jira"
                        ? "bg-indigo-950/40 border-indigo-500/70 text-indigo-100"
                        : "bg-[#18181b] border-zinc-800 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    <div className="font-semibold text-xs text-zinc-100">
                      Jira
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5 font-mono">
                      feature/PROJ-123 → [PROJ-123]
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectPreset("custom")}
                    className={`p-2.5 rounded-md border text-left transition cursor-pointer ${
                      preset === "custom"
                        ? "bg-indigo-950/40 border-indigo-500/70 text-indigo-100"
                        : "bg-[#18181b] border-zinc-800 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    <div className="font-semibold text-xs text-zinc-100">
                      Custom Script
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      Edit shell script directly
                    </div>
                  </button>
                </div>
              </div>

              {/* Format options */}
              {preset === "github" && (
                <div className="p-3 bg-[#18181b] border border-zinc-800 rounded-md space-y-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
                    GitHub / GitLab Format
                  </span>
                  <div className="flex items-center space-x-4 text-[11px]">
                    <label className="flex items-center space-x-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="ghFormat"
                        checked={githubFormat === "append"}
                        onChange={() => handleGithubFormatChange("append")}
                        className="text-indigo-500 bg-zinc-900 border-zinc-700 focus:ring-0 cursor-pointer"
                      />
                      <span>
                        Append <code className="text-indigo-300">#ID</code> (e.g.{" "}
                        <code className="text-zinc-400">Fix bug. Closes #26</code>)
                      </span>
                    </label>
                    <label className="flex items-center space-x-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="ghFormat"
                        checked={githubFormat === "prefix"}
                        onChange={() => handleGithubFormatChange("prefix")}
                        className="text-indigo-500 bg-zinc-900 border-zinc-700 focus:ring-0 cursor-pointer"
                      />
                      <span>
                        Prefix <code className="text-indigo-300">[#ID]</code>
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {preset === "jira" && (
                <div className="p-3 bg-[#18181b] border border-zinc-800 rounded-md space-y-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
                    Jira Format
                  </span>
                  <div className="flex flex-wrap items-center gap-4 text-[11px]">
                    <label className="flex items-center space-x-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="jiraFormat"
                        checked={jiraFormat === "bracket_prefix"}
                        onChange={() => handleJiraFormatChange("bracket_prefix")}
                        className="text-indigo-500 bg-zinc-900 border-zinc-700 focus:ring-0 cursor-pointer"
                      />
                      <span>
                        <code className="text-indigo-300">[PROJ-123]</code> Message
                      </span>
                    </label>
                    <label className="flex items-center space-x-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="jiraFormat"
                        checked={jiraFormat === "colon_prefix"}
                        onChange={() => handleJiraFormatChange("colon_prefix")}
                        className="text-indigo-500 bg-zinc-900 border-zinc-700 focus:ring-0 cursor-pointer"
                      />
                      <span>
                        <code className="text-indigo-300">PROJ-123:</code> Message
                      </span>
                    </label>
                    <label className="flex items-center space-x-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="jiraFormat"
                        checked={jiraFormat === "suffix"}
                        onChange={() => handleJiraFormatChange("suffix")}
                        className="text-indigo-500 bg-zinc-900 border-zinc-700 focus:ring-0 cursor-pointer"
                      />
                      <span>
                        Message <code className="text-indigo-300">(PROJ-123)</code>
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {/* Script preview / editor */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Script Preview (.git/hooks/prepare-commit-msg)
                  </label>
                  {preset !== "custom" && (
                    <span className="text-[10px] text-zinc-500">
                      Editable if needed
                    </span>
                  )}
                </div>
                <textarea
                  rows={11}
                  value={scriptContent}
                  onChange={(e) => {
                    setScriptContent(e.target.value);
                    if (preset !== "custom") setPreset("custom");
                  }}
                  spellCheck={false}
                  className="w-full bg-[#141416] border border-zinc-700 rounded p-2.5 text-zinc-200 font-mono text-[11px] leading-relaxed focus:outline-hidden focus:border-indigo-500 resize-y"
                />
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end space-x-2 px-4 py-3 bg-[#242428] border-t border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition cursor-pointer font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleInstall}
            disabled={loading || saving || !scriptContent.trim()}
            className="flex items-center space-x-1.5 px-4 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-900/40 disabled:text-zinc-500 text-white font-semibold transition cursor-pointer shadow"
          >
            {saving ? (
              <>
                <RefreshCw size={13} className="animate-spin text-white" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={14} />
                <span>{status?.exists ? "Update Hook" : "Install Hook"}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
