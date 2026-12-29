import React, { useState, useEffect } from "react";
import { AlertTriangle, Archive, Trash2, GitBranch, X } from "./Icons";

export type CheckoutChangesStrategy = "stash" | "keep" | "discard";

interface ConfirmCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetBranchName: string;
  conflictDetected?: boolean;
  conflictDetails?: string | null;
  onConfirm: (strategy: CheckoutChangesStrategy, includeUntracked: boolean) => void;
}

export const ConfirmCheckoutModal: React.FC<ConfirmCheckoutModalProps> = ({
  isOpen,
  onClose,
  targetBranchName,
  conflictDetected = false,
  conflictDetails = null,
  onConfirm,
}) => {
  const [strategy, setStrategy] = useState<CheckoutChangesStrategy>("stash");
  const [includeUntracked, setIncludeUntracked] = useState<boolean>(true);

  useEffect(() => {
    if (!isOpen) {
      setStrategy("stash");
      setIncludeUntracked(true);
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

  if (!isOpen) return null;

  const handleAccept = () => {
    onConfirm(strategy, includeUntracked);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-lg bg-[#1f1f23] border border-amber-700/80 rounded-lg shadow-2xl overflow-hidden flex flex-col text-xs text-zinc-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#272522] border-b border-amber-700/60">
          <div className="flex items-center space-x-2 font-semibold text-sm text-amber-200">
            <AlertTriangle size={17} className="text-amber-400 shrink-0" />
            <span>Switch Branch with Uncommitted Changes</span>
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
        <div className="p-4 space-y-3.5">
          <p className="text-zinc-200 leading-relaxed text-xs">
            {conflictDetected ? (
              <>
                Your local uncommitted changes would be overwritten when switching to{" "}
                <strong className="text-purple-300">&apos;{targetBranchName}&apos;</strong>.
                Choose how you want to handle your changes:
              </>
            ) : (
              <>
                You have uncommitted changes in your working tree. Choose how to proceed before switching to{" "}
                <strong className="text-purple-300">&apos;{targetBranchName}&apos;</strong>:
              </>
            )}
          </p>

          {conflictDetails && conflictDetails.trim() && (
            <div className="p-2.5 bg-[#141416] border border-zinc-800 rounded text-[11px] font-mono text-amber-200/90 whitespace-pre-wrap max-h-28 overflow-y-auto select-text">
              {conflictDetails.trim()}
            </div>
          )}

          {/* Guided options */}
          <div className="space-y-2">
            {/* Option 1: Stash & Switch (Recommended) */}
            <div
              onClick={() => setStrategy("stash")}
              className={`p-3 rounded-md border transition cursor-pointer ${
                strategy === "stash"
                  ? "bg-sky-950/30 border-sky-500/60"
                  : "bg-[#18181b] border-zinc-800 hover:border-zinc-700"
              }`}
            >
              <label className="flex items-start space-x-2.5 cursor-pointer select-none">
                <input
                  type="radio"
                  name="checkout-strategy"
                  checked={strategy === "stash"}
                  onChange={() => setStrategy("stash")}
                  className="mt-0.5 text-sky-500 focus:ring-0 cursor-pointer"
                />
                <div className="flex-1 space-y-1">
                  <div className="flex items-center space-x-1.5">
                    <Archive size={13} className="text-orange-400 shrink-0" />
                    <span className="font-semibold text-zinc-100">
                      Stash changes &amp; switch
                    </span>
                    <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold uppercase tracking-wide bg-sky-500/20 text-sky-300 border border-sky-500/30">
                      Recommended
                    </span>
                  </div>
                  <span className="text-zinc-400 text-[10px] block leading-normal">
                    Safely saves your uncommitted changes to a new stash and switches to{" "}
                    <code className="text-zinc-300">{targetBranchName}</code>. You can re-apply them later from Stashes.
                  </span>

                  {strategy === "stash" && (
                    <label
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center space-x-2 pt-1.5 text-[11px] text-zinc-300 cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={includeUntracked}
                        onChange={(e) => setIncludeUntracked(e.target.checked)}
                        className="rounded border-zinc-700 bg-zinc-900 text-sky-500 focus:ring-0 cursor-pointer"
                      />
                      <span>Include untracked files (<code>-u</code>)</span>
                    </label>
                  )}
                </div>
              </label>
            </div>

            {/* Option 2: Switch without stashing (only when no conflict was already hit) */}
            {!conflictDetected && (
              <div
                onClick={() => setStrategy("keep")}
                className={`p-3 rounded-md border transition cursor-pointer ${
                  strategy === "keep"
                    ? "bg-amber-950/30 border-amber-500/60"
                    : "bg-[#18181b] border-zinc-800 hover:border-zinc-700"
                }`}
              >
                <label className="flex items-start space-x-2.5 cursor-pointer select-none">
                  <input
                    type="radio"
                    name="checkout-strategy"
                    checked={strategy === "keep"}
                    onChange={() => setStrategy("keep")}
                    className="mt-0.5 text-amber-500 focus:ring-0 cursor-pointer"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center space-x-1.5">
                      <GitBranch size={13} className="text-purple-400 shrink-0" />
                      <span className="font-semibold text-zinc-100">
                        Switch without stashing
                      </span>
                    </div>
                    <span className="text-zinc-400 text-[10px] block leading-normal">
                      Attempts to carry your local changes to the target branch. Fails if modified files conflict with the target branch.
                    </span>
                  </div>
                </label>
              </div>
            )}

            {/* Option 3: Discard all changes & switch */}
            <div
              onClick={() => setStrategy("discard")}
              className={`p-3 rounded-md border transition cursor-pointer ${
                strategy === "discard"
                  ? "bg-red-950/35 border-red-500/60"
                  : "bg-[#18181b] border-zinc-800 hover:border-zinc-700"
              }`}
            >
              <label className="flex items-start space-x-2.5 cursor-pointer select-none">
                <input
                  type="radio"
                  name="checkout-strategy"
                  checked={strategy === "discard"}
                  onChange={() => setStrategy("discard")}
                  className="mt-0.5 text-red-500 focus:ring-0 cursor-pointer"
                />
                <div className="space-y-1">
                  <div className="flex items-center space-x-1.5">
                    <Trash2 size={13} className="text-red-400 shrink-0" />
                    <span className="font-semibold text-red-200">
                      Discard all uncommitted changes &amp; switch
                    </span>
                  </div>
                  <span className="text-zinc-400 text-[10px] block leading-normal">
                    Permanently discards all uncommitted modifications (hard reset to HEAD and removes untracked files). This cannot be undone.
                  </span>
                </div>
              </label>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end space-x-2 px-4 py-3 bg-[#242428] border-t border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition cursor-pointer font-medium text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleAccept}
            className={`px-4 py-1.5 rounded text-white font-semibold text-xs transition cursor-pointer shadow ${
              strategy === "discard"
                ? "bg-red-600 hover:bg-red-500"
                : strategy === "stash"
                ? "bg-sky-600 hover:bg-sky-500"
                : "bg-amber-600 hover:bg-amber-500"
            }`}
          >
            {strategy === "stash"
              ? "Stash & Switch"
              : strategy === "discard"
              ? "Discard & Switch"
              : "Switch Branch"}
          </button>
        </div>
      </div>
    </div>
  );
};
