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
  <img src="https://img.shields.io/badge/TypeScript-6-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22C55E?style=for-the-badge" alt="MIT License" /></a>
</p>

---

## Features

- **Visual Commit History & Graph:** Interactive multi-branch commit graph with commit inspection, file tree/flat views, unified diffs, and context menu actions (Checkout, Create Branch, Create Tag, Cherry-pick, Revert, Reset, Copy Hash).
- **Working Copy & Staging:** Stage, unstage, or discard individual files, batches, or individual diff hunks; commit and amend commits with quick conflict resolution (Ours / Theirs / Mark Resolved).
- **Branches, Remotes & Sync:** Create, checkout, merge, and delete local or remote branches; Fetch, Pull, and Push with ahead/behind indicators and operation progress/result modals.
- **Tags & Stashes:** Create, inspect, push, and delete local/remote tags; create, inspect diffs, apply, pop, and drop stashes.
- **Workflow Manager:** Configurable **GitHub Flow** and **Git Flow** support directly from the toolbar.
- **Commit Message Hook Generator:** Built-in `prepare-commit-msg` hook editor with presets for **GitHub / GitLab**, **Jira**, and **Custom Scripts**, including live commit message previews.
- **Multi-Repository Tabs:** Manage multiple repositories in reorderable drag-and-drop tabs, persistent recent repositories list, and unified **Add / Clone / Create** modal with repository validation.
- **Repository Utilities:** Quick access to **Sources** (File Explorer), **Remote** (opens GitHub, GitLab, or Bitbucket in browser), **Terminal** (Git Bash / PowerShell / WSL on Windows, Terminal on macOS/Linux), and **Repository Settings** (remotes management, custom tab title, local `user.name`/`user.email`).
- **Themes & Polish:** **Light**, **Dark**, and **System** theme modes, automatic Git availability detection, and GitHub Releases update checker.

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

# Run in development mode (Vite + Tauri)
pnpm tauri dev
```

## Production Build

```bash
# Type-check, bundle frontend, and build native installer/executable
pnpm tauri build
```

## Tech Stack

- **Desktop Framework:** [Tauri v2](https://v2.tauri.app/)
- **Backend:** [Rust](https://www.rust-lang.org/)
- **Frontend:** [React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- **Styling:** [Tailwind CSS v4](https://tailwindcss.com/)
- **Bundler:** [Vite](https://vite.dev/)

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

## Author

**Carlos Durán** — [github.com/formatocd/cd-git](https://github.com/formatocd/cd-git)
