import React, { useEffect } from "react";
import { Settings, Sun, Moon, Monitor, CheckCircle2, X } from "./Icons";

export type ThemeMode = "dark" | "light" | "system";
export type MonoFontId =
  | "jetbrains-mono"
  | "noto-mono"
  | "roboto-mono"
  | "comic-mono"
  | "ubuntu-mono"
  | "ibm-plex-mono";

export const MONO_FONT_OPTIONS: ReadonlyArray<{
  id: MonoFontId;
  label: string;
  family: string;
}> = [
  {
    id: "jetbrains-mono",
    label: "JetBrains Mono",
    family: '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace',
  },
  {
    id: "noto-mono",
    label: "Noto Mono",
    family: '"Noto Sans Mono", ui-monospace, monospace',
  },
  {
    id: "roboto-mono",
    label: "Roboto Mono",
    family: '"Roboto Mono", ui-monospace, monospace',
  },
  {
    id: "comic-mono",
    label: "Comic Mono",
    family: '"Comic Mono", ui-monospace, monospace',
  },
  {
    id: "ubuntu-mono",
    label: "Ubuntu Mono",
    family: '"Ubuntu Mono", ui-monospace, monospace',
  },
  {
    id: "ibm-plex-mono",
    label: "IBM Plex Mono",
    family: '"IBM Plex Mono", ui-monospace, monospace',
  },
];

interface AppSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  monoFont: MonoFontId;
  onMonoFontChange: (font: MonoFontId) => void;
  autoCheckUpdates: boolean;
  onAutoCheckUpdatesChange: (enabled: boolean) => void;
  externalEditor: string;
  onExternalEditorChange: (command: string) => void;
}

export const AppSettingsModal: React.FC<AppSettingsModalProps> = ({
  isOpen,
  onClose,
  themeMode,
  onThemeChange,
  monoFont,
  onMonoFontChange,
  autoCheckUpdates,
  onAutoCheckUpdatesChange,
  externalEditor,
  onExternalEditorChange,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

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
            <Settings size={16} className="text-sky-400" />
            <span>Application Settings</span>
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
        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Appearance */}
          <div className="p-3 bg-[#18181b] border border-zinc-800 rounded-md space-y-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
              Appearance
            </span>

            {/* Theme */}
            <div className="space-y-1.5">
              <label className="font-medium text-zinc-300 block">Theme</label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: "light",
                      label: "Light",
                      icon: <Sun size={13} className="text-amber-400 shrink-0" />,
                    },
                    {
                      id: "dark",
                      label: "Dark",
                      icon: <Moon size={13} className="text-sky-400 shrink-0" />,
                    },
                    {
                      id: "system",
                      label: "System",
                      icon: <Monitor size={13} className="text-emerald-400 shrink-0" />,
                    },
                  ] as const
                ).map((opt) => {
                  const active = themeMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onThemeChange(opt.id)}
                      className={`flex items-center justify-center space-x-1.5 px-3 py-1.5 rounded border transition cursor-pointer ${
                        active
                          ? "bg-sky-600/20 border-sky-500/60 text-sky-300 font-semibold"
                          : "bg-[#141416] border-zinc-800 text-zinc-300 hover:bg-zinc-800/70"
                      }`}
                    >
                      {opt.icon}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Monospace Font */}
            <div className="space-y-1.5">
              <label className="font-medium text-zinc-300 block">
                Monospace Font (Diffs &amp; Scripts)
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {MONO_FONT_OPTIONS.map((opt) => {
                  const active = monoFont === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onMonoFontChange(opt.id)}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded border transition cursor-pointer ${
                        active
                          ? "bg-sky-600/20 border-sky-500/60 text-sky-300 font-semibold"
                          : "bg-[#141416] border-zinc-800 text-zinc-300 hover:bg-zinc-800/70"
                      }`}
                    >
                      <span style={{ fontFamily: opt.family }} className="truncate">
                        {opt.label}
                      </span>
                      {active && <CheckCircle2 size={12} className="text-sky-400 shrink-0 ml-1.5" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Updates & Privacy */}
          <div className="p-3 bg-[#18181b] border border-zinc-800 rounded-md space-y-2.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
              Updates &amp; Privacy
            </span>

            <label className="flex items-start space-x-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoCheckUpdates}
                onChange={(e) => onAutoCheckUpdatesChange(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900 text-sky-500 focus:ring-0 cursor-pointer mt-0.5"
              />
              <div className="space-y-1">
                <span className="font-medium text-zinc-200 block">
                  Check for updates automatically on startup
                </span>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Sends a single HTTPS request to{" "}
                  <code className="px-1 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px]">
                    api.github.com
                  </code>{" "}
                  when CD Git starts to check for newer releases. Disable this in offline or restricted networks; you can still check manually from{" "}
                  <strong className="text-zinc-300">About CD Git</strong>.
                </p>
              </div>
            </label>
          </div>

          {/* External Tools */}
          <div className="p-3 bg-[#18181b] border border-zinc-800 rounded-md space-y-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block">
              External Tools
            </span>

            <div className="space-y-1.5">
              <label className="font-medium text-zinc-300 block">
                External Merge Tool / Editor Command (Fallback)
              </label>
              <input
                type="text"
                value={externalEditor}
                onChange={(e) => onExternalEditorChange(e.target.value)}
                placeholder="e.g. code --wait, meld, kdiff3"
                className="w-full bg-[#141416] border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 text-xs font-mono focus:outline-hidden focus:border-sky-500"
              />
              <p className="text-[10px] text-zinc-500 leading-relaxed">
                Used when opening conflicted files if Git{" "}
                <code className="text-zinc-400">merge.tool</code> is not configured. Leave empty to rely on Git&apos;s configured{" "}
                <code className="text-zinc-400">merge.tool</code>.
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-4 py-2.5 bg-[#242428] border-t border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white transition cursor-pointer font-semibold text-xs shadow"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
