import React, { useEffect } from "react";
import { openRemoteUrl } from "../api/git";
import { UpdateInfo } from "../utils/updates";
import { X, ArrowDown, ExternalLink } from "./Icons";

interface UpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  updateInfo: UpdateInfo | null;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  isOpen,
  onClose,
  updateInfo,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !updateInfo) return null;

  const handleDownload = async () => {
    try {
      await openRemoteUrl(updateInfo.releaseUrl);
    } catch {
      window.open(updateInfo.releaseUrl, "_blank", "noopener,noreferrer");
    }
  };

  const formattedDate = updateInfo.publishedAt
    ? new Date(updateInfo.publishedAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-lg bg-[#1f1f23] border border-zinc-700/80 rounded-lg shadow-2xl overflow-hidden flex flex-col text-xs text-zinc-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#27272b] border-b border-zinc-700/80">
          <div className="flex items-center space-x-2 font-semibold text-sm text-zinc-100">
            <ArrowDown size={15} className="text-emerald-400" />
            <span>Update Available</span>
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
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                {updateInfo.releaseName || `CD Git v${updateInfo.latestVersion}`}
              </h3>
              {formattedDate && (
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Released on {formattedDate}
                </p>
              )}
            </div>
            <div className="flex items-center space-x-1.5 font-mono text-[11px] shrink-0">
              <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-400 border border-zinc-700">
                v{updateInfo.currentVersion}
              </span>
              <span className="text-zinc-500">→</span>
              <span className="px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-700/70 font-semibold">
                v{updateInfo.latestVersion}
              </span>
            </div>
          </div>

          {updateInfo.releaseNotes && (
            <div className="space-y-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
                Release Notes
              </span>
              <div className="max-h-60 overflow-y-auto bg-[#18181b] border border-zinc-800 rounded-md p-3 font-mono text-[11px] text-zinc-300 whitespace-pre-wrap leading-relaxed select-text">
                {updateInfo.releaseNotes}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end space-x-2 px-4 py-3 bg-[#242428] border-t border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition cursor-pointer font-medium text-xs"
          >
            Later
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="flex items-center space-x-1.5 px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition cursor-pointer shadow text-xs"
          >
            <span>Download Update</span>
            <ExternalLink size={12} />
          </button>
        </div>
      </div>
    </div>
  );
};
