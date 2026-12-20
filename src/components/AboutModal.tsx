import React, { useState, useEffect } from "react";
import { openRemoteUrl } from "../api/git";
import {
  UpdateInfo,
  checkForUpdates,
  getCurrentAppVersion,
} from "../utils/updates";
import { X, ExternalLink, Info, RefreshCw, CheckCircle2, AlertCircle, ArrowDown } from "./Icons";
import packageJson from "../../package.json";

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
  gitVersion?: string | null;
  updateInfo?: UpdateInfo | null;
  onUpdateFound?: (info: UpdateInfo) => void;
}

const REPO_URL = "https://github.com/formatocd/cd-git";

const TECHNOLOGIES = [
  "Tauri v2",
  "Rust",
  "React 19",
  "TypeScript",
  "Tailwind CSS v4",
  "Vite",
];

export const AboutModal: React.FC<AboutModalProps> = ({
  isOpen,
  onClose,
  gitVersion,
  updateInfo,
  onUpdateFound,
}) => {
  const [version, setVersion] = useState<string>(packageJson.version || "0.1.0");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateCheckStatus, setUpdateCheckStatus] = useState<
    "idle" | "up_to_date" | "available" | "error"
  >("idle");
  const [localUpdateInfo, setLocalUpdateInfo] = useState<UpdateInfo | null>(
    updateInfo ?? null,
  );

  useEffect(() => {
    if (updateInfo?.hasUpdate) {
      setLocalUpdateInfo(updateInfo);
      setUpdateCheckStatus("available");
    }
  }, [updateInfo]);

  useEffect(() => {
    if (!isOpen) {
      if (!updateInfo?.hasUpdate) {
        setUpdateCheckStatus("idle");
      }
      return;
    }
    let cancelled = false;
    getCurrentAppVersion().then((v) => {
      if (!cancelled && v) setVersion(v);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, updateInfo]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleOpenRepo = async () => {
    try {
      await openRemoteUrl(REPO_URL);
    } catch {
      window.open(REPO_URL, "_blank", "noopener,noreferrer");
    }
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    try {
      const info = await checkForUpdates();
      setLocalUpdateInfo(info);
      if (info.hasUpdate) {
        setUpdateCheckStatus("available");
        onUpdateFound?.(info);
      } else {
        setUpdateCheckStatus("up_to_date");
      }
    } catch {
      setUpdateCheckStatus("error");
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleOpenRelease = async () => {
    const url = localUpdateInfo?.releaseUrl || `${REPO_URL}/releases`;
    try {
      await openRemoteUrl(url);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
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
        className="w-full max-w-md bg-[#1f1f23] border border-zinc-700/80 rounded-lg shadow-2xl overflow-hidden flex flex-col text-xs text-zinc-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#27272b] border-b border-zinc-700/80">
          <div className="flex items-center space-x-2 font-semibold text-sm text-zinc-100">
            <Info size={16} className="text-sky-400" />
            <span>About CD Git</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-200 p-1 rounded hover:bg-zinc-700/50 transition cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* App Identity */}
          <div className="flex items-center space-x-4">
            <img
              src="/cd-git-icon.svg"
              alt="CD Git logo"
              className="w-14 h-14 rounded-xl shrink-0 shadow-md"
            />
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-bold text-zinc-100">CD Git</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold font-mono bg-sky-500/20 text-sky-300 border border-sky-500/30">
                  v{version}
                </span>
              </div>
              <p className="text-zinc-400 text-[11px] mt-1">
                Cross-platform graphical Git client
              </p>
            </div>
          </div>

          {/* Metadata */}
          <div className="bg-[#18181b] border border-zinc-800 rounded-md divide-y divide-zinc-800/80">
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-zinc-400">Author</span>
              <span className="font-medium text-zinc-100">Carlos Durán</span>
            </div>
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-zinc-400">License</span>
              <span className="font-mono text-zinc-100">MIT</span>
            </div>
            {gitVersion && (
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-zinc-400">Git</span>
                <span className="font-mono text-[11px] text-zinc-100">
                  {gitVersion.replace(/^git version\s+/i, "")}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between px-3 py-2 gap-3">
              <span className="text-zinc-400 shrink-0">Repository</span>
              <button
                type="button"
                onClick={handleOpenRepo}
                className="flex items-center space-x-1 text-sky-400 hover:text-sky-300 hover:underline font-mono text-[11px] truncate cursor-pointer transition"
                title={REPO_URL}
              >
                <span className="truncate">github.com/formatocd/cd-git</span>
                <ExternalLink size={11} className="shrink-0" />
              </button>
            </div>
          </div>

          {/* Updates */}
          <div className="bg-[#18181b] border border-zinc-800 rounded-md px-3 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              {updateCheckStatus === "available" && localUpdateInfo ? (
                <div className="flex items-center space-x-1.5 text-emerald-400 font-medium">
                  <ArrowDown size={12} className="shrink-0" />
                  <span>Update available: v{localUpdateInfo.latestVersion}</span>
                </div>
              ) : updateCheckStatus === "up_to_date" ? (
                <div className="flex items-center space-x-1.5 text-emerald-400">
                  <CheckCircle2 size={12} className="shrink-0" />
                  <span>You are up to date.</span>
                </div>
              ) : updateCheckStatus === "error" ? (
                <div className="flex items-center space-x-1.5 text-amber-400">
                  <AlertCircle size={12} className="shrink-0" />
                  <span>Could not check for updates.</span>
                </div>
              ) : (
                <span className="text-zinc-400">Software Updates</span>
              )}
            </div>

            {updateCheckStatus === "available" ? (
              <button
                type="button"
                onClick={handleOpenRelease}
                className="flex items-center space-x-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] transition cursor-pointer shrink-0"
              >
                <span>Download</span>
                <ExternalLink size={11} />
              </button>
            ) : (
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={handleCheckUpdates}
                className="flex items-center space-x-1.5 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 font-medium text-[11px] transition cursor-pointer shrink-0"
              >
                <RefreshCw size={11} className={checkingUpdate ? "animate-spin" : ""} />
                <span>{checkingUpdate ? "Checking..." : "Check for Updates"}</span>
              </button>
            )}
          </div>

          {/* Technologies */}
          <div className="space-y-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
              Built With
            </span>
            <div className="flex flex-wrap gap-1.5">
              {TECHNOLOGIES.map((tech) => (
                <span
                  key={tech}
                  className="px-2 py-0.5 rounded bg-zinc-800/80 border border-zinc-700/80 text-zinc-300 text-[11px] font-medium"
                >
                  {tech}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-4 py-2.5 bg-[#242428] border-t border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition cursor-pointer font-medium text-xs"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
