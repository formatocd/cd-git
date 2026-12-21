# Changelog

All notable changes to **CD Git** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.1] - 2026-12-21

### Fixed
- **Empty Workspace / Fresh Install:** Kept the repository tabs bar (and `+` button) always visible even with zero open tabs, allowed closing the last open tab, and added a centered **CD Git** welcome screen with direct access to **Add, Clone or Create Repository** and recent repositories.

### Changed
- **Space-Free Paths & Artifacts:** Configured `cd_git` as the main binary and NSIS install directory (`%LOCALAPPDATA%\cd_git\cd_git.exe`) while preserving `CD Git` for Windows Start Menu and Desktop shortcuts, plus automated bundle renaming (`pnpm build:release`) to replace spaces with `_`.
- **App Icon:** Redesigned the **CD Git** icon to a full-bleed circular shape for sharper visibility on small taskbar sizes.
- **Isolated Development Mode:** Added `tauri.dev.conf.json` (`es.formatocd.cd-git.dev`), `pnpm tauri:dev`, separated dev `localStorage` keys, and a `DEV` badge so development runs never interfere with an installed release.

## 1.0.0 - 2026-12-20 [YANKED]

> This release was yanked due to an empty-state bug preventing new users from opening a repository on a clean install. Please use `1.0.1` instead.

### Added
- **Commit History & Graph:** Interactive commit graph, commit details panel, hierarchical/flat changed-files viewer, unified diff viewer, and commit context menu (Checkout, Create Branch, Create Tag, Cherry-pick, Revert, Reset, Copy Hash).
- **Working Copy & Diff Actions:** File staging, unstaging, discarding (single, batch, and all), hunk-level staging/unstaging/discarding, amend commits, and quick merge conflict resolution (Ours / Theirs / Mark Resolved).
- **Branch & Remote Operations:** Local and remote branch management, merge modal, Fetch/Pull/Push with ahead/behind counters, and modal feedback for Git operations.
- **Tags & Stashes:** Full tag lifecycle (create, push, delete local & remote) and stash management (save, inspect file diffs, apply, pop, drop).
- **Workflow Manager:** Configurable **GitHub Flow** and **Git Flow** workflows with start/finish actions.
- **Commit Message Hook (`prepare-commit-msg`):** Built-in hook generator with GitHub/GitLab, Jira, and Custom Script presets, branch prefix filters, and live preview.
- **Multi-Repository Support:** Drag-and-drop reorderable repository tabs, persistent recent repositories, missing-repository tab alerts, and unified **Add / Clone / Create** modal with Git URL and path validation.
- **Repository Menu Utilities:** Open repository folder in File Explorer (**Sources**), open GitHub/GitLab/Bitbucket web URL (**Remote**), open terminal in repository path (**Terminal**, prioritizing Git Bash on Windows), and **Repository Settings** (remotes with URL validation, custom tab title, local `user.name`/`user.email`).
- **Themes & App Info:** **Light**, **Dark**, and **System** theme modes, **About CD Git** modal, automatic Git installation check on startup and window focus, and GitHub Releases update checker.

### Security
- Eliminated `cmd.exe` shell invocation when opening remote URLs and terminals on Windows, preventing command injection via special characters in URLs or folder paths.
- Added strict URL character validation before launching external browsers and `--` option separators in `git clone` / `git ls-remote` to prevent Git argument injection.
- Updated `vite` to `8.4.4` to resolve `GHSA-p4f5-76q4-ffq7` and synchronized Tauri v2 dependencies.

[Unreleased]: https://github.com/formatocd/cd-git/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/formatocd/cd-git/releases/tag/v1.0.1
