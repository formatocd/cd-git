<p align="center">
  <img src="public/cd-git-icon.svg" alt="CD Git Logo" width="96" height="96" />
</p>

<h1 align="center">CD Git</h1>

<p align="center">
  Fast, lightweight, cross-platform graphical Git client built with Tauri v2, Rust, and React.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-2024-000000?style=for-the-badge&logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22C55E?style=for-the-badge" alt="MIT License" /></a>
</p>

---

## Features

- **Visual Commit History, Search & Graph:** Interactive multi-branch virtualized commit graph with infinite scrolling, live search & filtering (All, Message, Author, Hash, File Path with `Ctrl/Cmd+F`), selectable `Date` (`--date-order`) / `Topo` (`--topo-order`) ordering, `Fixed` / `Compact` lane layouts, drag-and-drop reorderable & resizable columns, commit inspection, file tree/flat views, unified diffs with word-wrap toggle, and context menu actions (Checkout, Create Branch, Create Tag, Cherry-pick, Revert, Reset, Copy Hash).
- **Working Copy, Line Staging & Conflict Resolution:** Stage, unstage, or discard individual files, batches, full diff hunks, or **individual lines/ranges** (`Click` / `Shift+Click`); commit and amend commits; resolve merge conflicts with color-coded Ours/Theirs preview, quick actions (Ours / Theirs / Mark Resolved), or **Open in Merge Tool** (`git mergetool` or configurable external editor fallback).
- **Branches, Remotes & Sync:** Collapsible, per-repository persistent Explorer sidebar (resizable) with default remote prioritization (`origin` by default, configurable per repo); create, checkout (with guided **Stash & Switch** when local changes exist), merge, and delete local or remote branches; **cancellable** Fetch, Pull, and Push with ahead/behind indicators and non-blocking async Git execution.
- **Tags & Stashes:** Create, inspect, jump-to-commit (at any depth), push, and delete local/remote tags; create, inspect diffs, apply, pop, and drop stashes.
- **Workflow Manager:** Configurable **GitHub Flow** and **Git Flow** support directly from the toolbar.
- **Commit Message Hook Generator:** Built-in `prepare-commit-msg` hook editor with presets for **GitHub / GitLab**, **Jira**, and **Custom Scripts**, including live commit message previews.
- **Multi-Repository Tabs:** Manage multiple repositories in reorderable drag-and-drop tabs, persistent recent repositories list, and unified **Add / Clone / Create** modal with repository validation.
- **Repository Utilities:** Quick access to **Sources** (File Explorer), **Remote** (opens GitHub, GitLab, or Bitbucket in browser), **Terminal** (launches your operating system's external terminal — Git Bash / PowerShell / WSL on Windows, Terminal on macOS/Linux — rather than an embedded shell), and **Repository Settings** (remotes management, custom tab title, local `user.name`/`user.email`).
- **Themes, Typography & Settings:** **Light**, **Dark**, and **System** theme modes, bundled **Inter** UI typography with selectable monospace fonts (**JetBrains Mono**, **Noto Mono**, **Roboto Mono**, **Comic Mono**, **Ubuntu Mono**, **IBM Plex Mono**) for diffs and scripts, automatic Git availability detection, and configurable GitHub Releases update checks.

## Download

Pre-built installers for **Windows**, **macOS**, and **Linux** are available on:

- **[GitHub Releases](https://github.com/formatocd/cd-git/releases/latest)** — direct downloads for every platform and architecture.
- **[formatocd.es/cd-git](https://formatocd.es/cd-git/)** — official product page with automatic OS detection.

| Platform | Architectures | Formats |
| --- | --- | --- |
| **Windows** | `x64`, `ARM64` | `.exe` (NSIS installer), `.msi` |
| **macOS** | Universal (`Apple Silicon` + `Intel`) | `.dmg`, `.app.tar.gz` |
| **Linux** | `x64`, `ARM64` | `.AppImage`, `.deb`, `.rpm` |

## Screenshots

<p align="center">
  <img src="https://cdn.jsdelivr.net/gh/formatocd/formatocd-assets@main/cd-git/history-dark.webp" alt="CD Git — Visual commit graph, commit details, and unified diff viewer" width="880" />
</p>

| Working Copy & Hunk Staging | Light Mode |
| :---: | :---: |
| <img src="https://cdn.jsdelivr.net/gh/formatocd/formatocd-assets@main/cd-git/working-copy.webp" alt="CD Git — Working Copy and hunk-level staging" width="430" /> | <img src="https://cdn.jsdelivr.net/gh/formatocd/formatocd-assets@main/cd-git/light-mode.webp" alt="CD Git — Light mode interface" width="430" /> |

| Commit Message Hooks (`prepare-commit-msg`) | Workflow Manager (GitHub Flow / Git Flow) |
| :---: | :---: |
| <img src="https://cdn.jsdelivr.net/gh/formatocd/formatocd-assets@main/cd-git/hooks.webp" alt="CD Git — Commit message hook generator with live preview" width="430" /> | <img src="https://cdn.jsdelivr.net/gh/formatocd/formatocd-assets@main/cd-git/workflow.webp" alt="CD Git — GitHub Flow and Git Flow workflow manager" width="430" /> |

## Prerequisites

- **Runtime:** [Git](https://git-scm.com/downloads) installed and available in your system `PATH`.
- **Building from source:**
  - [Node.js](https://nodejs.org/) and [pnpm](https://pnpm.io/)
  - [Rust](https://www.rust-lang.org/tools/install) (Edition 2024)
  - Platform-specific [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/)

## Development

```bash
# Install frontend dependencies
pnpm install

# Run in isolated development mode (does not interfere with an installed release)
pnpm tauri:dev
```

## Production Build

```bash
# Type-check, bundle frontend, build native installer/executable, and normalize bundle filenames
pnpm build:release
```

## Tech Stack

- **Desktop Framework:** [Tauri v2](https://v2.tauri.app/)
- **Backend:** [Rust](https://www.rust-lang.org/)
- **Frontend:** [React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- **Styling:** [Tailwind CSS v4](https://tailwindcss.com/)
- **Bundler:** [Vite](https://vite.dev/)

## Security & Privacy

- **Local-first & zero telemetry:** CD Git does not collect analytics, usage metrics, or crash reports.
- **Startup update check:** On launch, CD Git performs a single HTTPS request to `https://api.github.com/repos/formatocd/cd-git/releases/latest` to check for newer versions. You can disable this automatic check at any time in **Application Settings** (gear icon → **Updates & Privacy** → *Check for updates automatically on startup*), while keeping manual checks available in **About CD Git**.
- **External system terminal:** Clicking **Terminal** opens your operating system's external terminal emulator rather than an embedded shell inside the app.
- **Release integrity (SHA-256):** Release builds generate a `SHA256SUMS.txt` file with SHA-256 checksums for every installer/package so you can verify download integrity before installing.
- **Vulnerability reporting:** See [SECURITY.md](SECURITY.md) for our responsible disclosure policy and security practices.

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details. Third-party open-source dependencies (Rust crates, frontend packages, and bundled fonts) remain licensed under their respective licenses.

## Author

**Carlos Durán** — [github.com/formatocd/cd-git](https://github.com/formatocd/cd-git)
