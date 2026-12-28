import React, { useState, useEffect } from "react";
import { AlertTriangle, Trash2, X } from "./Icons";
import { Branch } from "../api/git";

interface DeleteBranchModalProps {
  isOpen: boolean;
  onClose: () => void;
  branch: Branch | null;
  onConfirm: (branch: Branch, force: boolean) => void;
}

export const DeleteBranchModal: React.FC<DeleteBranchModalProps> = ({
  isOpen,
  onClose,
  branch,
  onConfirm,
}) => {
  const [force, setForce] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setForce(false);
    }
  }, [isOpen, branch?.name]);

  if (!isOpen || !branch) return null;

  const handleConfirm = () => {
    onConfirm(branch, force);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div
        className="w-full max-w-md bg-[#1f1f23] border border-red-900/70 rounded-lg shadow-2xl overflow-hidden flex flex-col text-xs text-zinc-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#281f22] border-b border-red-900/50">
          <div className="flex items-center space-x-2 font-semibold text-sm text-red-300">
            <AlertTriangle size={17} className="text-red-400 shrink-0" />
            <span>Delete Local Branch</span>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-200 p-1 rounded hover:bg-zinc-700/50 transition cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">
          <p className="text-zinc-200 leading-relaxed text-xs">
            Are you sure you want to delete local branch{" "}
            <strong className="text-amber-300">&apos;{branch.name}&apos;</strong>?
          </p>

          <div className="p-3 bg-[#18181b] border border-zinc-800 rounded-md">
            <label className="flex items-start space-x-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={force}
                onChange={(e) => setForce(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900 text-red-500 focus:ring-0 cursor-pointer mt-0.5"
              />
              <div className="text-[11px] leading-tight space-y-0.5">
                <span className="font-semibold text-zinc-100 block">
                  Force delete (<code>git branch -D</code>)
                </span>
                <span className="text-zinc-400 text-[10px] block">
                  Delete even if the branch has unmerged commits.
                </span>
              </div>
            </label>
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
            onClick={handleConfirm}
            className="flex items-center space-x-1.5 px-4 py-1.5 rounded bg-red-700 hover:bg-red-600 text-white font-semibold text-xs transition cursor-pointer shadow"
          >
            <Trash2 size={13} />
            <span>{force ? "Force Delete" : "Delete Branch"}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
