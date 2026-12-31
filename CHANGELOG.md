# Changelog

All notable changes to **CD Git** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.2.1] - 2026-12-31

### Fixed
- **Light Mode Surface & Contrast Fixes (#48):** Mapped previously unmapped dark background surfaces in Light Mode (File Status `Staged Files` / `Unstaged Files` headers, History filter `<select>` dropdown, `HooksModal` previews, tinted warning/error/operation modal headers & footers, and `OperationModal` backdrop), preserved translucency on overlays and diff line-number gutters, completed Light Mode `teal`, `orange`, `pink`, and `-100` accent contrast scales, adapted commit graph SVG node colors via `--app-graph-node-bg`, and replaced `hover:text-white` on light hover surfaces so labels remain readable on hover.

### Changed
- **Dependencies:** Updated compatible Rust crate versions in `Cargo.lock` (`tao`, `wry`, `serde_json`, `syn`, `thiserror`, `uuid`, `bitflags`, `wasm-bindgen`, etc.).

## [1.2.0] - 2026-12-30

### Added
- **Commit History Search & Filtering:** Added a search/filter bar in the History toolbar supporting **All**, **Message** (`--grep`), **Author** (`--author`), **Hash**, and **File Path** (`-- <path>`) filtering with `Ctrl/Cmd+F` focus, active match counter, clear button, and empty-state guidance, fully compatible with virtualized infinite scrolling.
- **Line-Level Staging, Unstaging & Discarding:** Added individual line and range (`Shift+Click`, `Ctrl/Cmd+Click`) selection inside diff hunks in `DiffViewer` with contextual **Stage Selected**, **Discard Selected** (with confirmation), and **Unstage Selected** actions backed by a pure Rust partial-patch builder (`patch.rs`) with unit tests.
- **External Merge Tool / Editor Integration:** Added **Open in Merge Tool** on conflicted files in Working Copy, launching Git's configured `merge.tool` (`git mergetool --no-prompt`) or a configurable fallback external editor command from **Application Settings** asynchronously with automatic status/diff refresh upon return.
- **Conflict Block Highlighting & Diff Word Wrap:** Color-coded conflict blocks in `DiffViewer` to match **Use Mine (Ours)** (blue) and **Use Theirs** (purple) plus `diff3` base sections, and added a persistent **Wrap** toggle for long diff lines.
- **Cancellable Remote Operations:** Added clean cancellation for in-progress `fetch`, `pull`, and `push` commands (`cancel_git_operation`), terminating the active Git process tree cleanly with UI cancel controls and toast notifications.
- **Guided Branch Switch with Uncommitted Changes:** Enhanced `ConfirmCheckoutModal` with **Stash changes & switch** (recommended default, with optional `-u` untracked files), **Switch without stashing**, and **Discard & switch** for both local and remote branch checkouts.
- **Application Settings & Startup Update Toggle:** Replaced the top-bar appearance dropdown with a dedicated **Application Settings** modal grouping Appearance (Theme, Monospace Font), Updates & Privacy (persistent toggle to disable automatic startup checks against `api.github.com`), and External Tools.
- **Release Integrity & Linux AppStream Metadata:** Added automatic `SHA256SUMS.txt` generation in `scripts/rename-bundles.mjs`, added `license` (`MIT`), `licenseFile`, `homepage`, and `publisher` bundle metadata, and bundled Freedesktop AppStream MetaInfo (`es.formatocd.cd-git.metainfo.xml`) for `.deb` and `.rpm` packages.

### Fixed
- **Merge Commit Completion with Zero Staged Diffs:** Enabled **Commit Merge** when all merge conflicts are resolved and match `HEAD` (0 staged files), preventing users from getting stuck after resolving conflicts with *Use Mine (Ours)*.
- **Pull Merge Conflict Handling:** Combined `stdout` and `stderr` in `pull_changes` so Git conflict messages are preserved, and automatically switched to **File Status** with a conflict summary when `pull` produces merge conflicts.
- **Loading Overlay Repository Title:** Displayed the configured repository tab/recent title in the loading overlay instead of the raw folder name.

### Changed
- **Dependencies:** Updated `@fontsource/comic-mono` (`6.0.0` → `6.0.1`) and compatible Rust crate versions in `Cargo.lock`.

### Security
- **Security Policy (`SECURITY.md`):** Added `SECURITY.md` documenting responsible vulnerability disclosure via GitHub Security Advisories, supported versions, and local-first security/privacy practices.
- **Safe External Tool Execution:** Parsed fallback external editor commands without shell interpolation (`cmd.exe` / `sh -c`) and validated conflict file paths against repository containment.
- **Safe History Filter Arguments:** Used `--fixed-strings`, `--grep=`, `--author=`, and `--` pathspec separators in `git log` queries while rejecting NUL bytes.

## [1.1.1] - 2026-12-28

### Added
- **Amend Commit Message Prefill:** Automatically populates the commit message field with the full `HEAD` commit message (`git log -1 HEAD --format=%B`) when enabling **Amend last commit**, restoring any previous unedited draft if unchecked.
- **Force Delete Option in Branch Deletion Modal:** Replaced the native branch deletion confirmation dialog with an in-app modal (`DeleteBranchModal`) including a **Force delete (`git branch -D`)** checkbox.

### Changed
- **Full-Width Commit Message Box:** Moved the commit box to span the full width at the bottom of the Working Copy view across both the staging panels and the diff viewer.
- **Dependencies:** Updated `@fontsource/*` frontend packages (`6.0.0` → `6.0.1`) and compatible Rust crates (including `field-offset` `0.3.8`, resolving the yanked crate warning).

### Security
- **Removed Unused `tauri-plugin-opener`:** Removed the unused `tauri-plugin-opener` / `@tauri-apps/plugin-opener` plugin, eliminating the transitive Linux `zbus` vulnerability (`RUSTSEC-2026-0724`) and its unmaintained D-Bus companion warnings.
- **Extended Git Argument Validation:** Applied `validate_git_arg` (rejecting leading `-` and NUL bytes) across remote and branch Git commands (`fetch_remote`, `pull_changes`, `push_changes`, `add_remote`, `remove_remote`, `update_remote_url`, `checkout_branch`, `checkout_remote_branch`, `create_branch`, `delete_branch`, `delete_remote_branch`, `merge_branch`, `push_tag`, and `check_remote_tag`) to prevent Git argument injection.

## [1.1.0] - 2026-12-27

### Added
- **Graph Ordering & Lane Layout Controls:** Added persistent `Order` (`Date` via `--date-order` by default, or `Topo` via `--topo-order`) and `Lanes` (`Fixed` by default, or `Compact` SourceTree/OpenIDEA style) selectors in the History toolbar.
- **Virtualized Commit History & On-Demand Jump:** Virtualized the commit table with automatic infinite scrolling and `find_commit_index` backend lookup so selecting any branch or tag smoothly scrolls to and selects its target commit—even thousands of commits deep—with a live loading spinner.
- **Customizable History Columns & Resizable Sidebar:** Added drag-and-drop column reordering, adjacent-column border resizing, and a resizable Explorer sidebar (`170px`–`520px`), all persisted in `localStorage`.
- **Collapsible Explorer & Default Remote:** Made `Branches`, `Remote`, `Tags`, and `Stashes` collapsible and collapsed by default on first open, remembering per-repository expanded state in `localStorage`. Added per-repository default remote support (`origin` automatically prioritized when present, customizable from the remote context menu and **Manage Remotes**).
- **Typography & Monospace Font Selector:** Bundled **Inter** as the UI font and added a live **Monospace Font** selector (under the gear/appearance menu) for source-code views (diffs and hook script editor) with **JetBrains Mono** (default), **Noto Mono**, **Roboto Mono**, **Comic Mono**, **Ubuntu Mono**, and **IBM Plex Mono**.

### Changed
- **History & Sidebar Polish:** Tightened commit rows to `20px` without horizontal row dividers for continuous graph lines, switched commit dates to `dd/MM/yyyy HH:mm` and authors to `name <email>`, cleaned up the tag list (moving delete and commit hash into the context menu), renamed `Local Branches` to `Branches`, and switched non-code UI text from monospace to the regular UI font.
- **Frontend Code Splitting:** Configured Vite 8 / Rolldown `codeSplitting` groups (`react-vendor`, `tauri-vendor`, `vendor`) to keep production chunks compact.

### Fixed
- **UI Freeze on Window Focus:** Converted all Tauri backend commands to `async fn` using `tauri::async_runtime::spawn_blocking` so Git operations never block the main UI thread, and added a 5-second focus-refresh cooldown without redundant repo revalidation on every window focus.
- **Commit Graph Accuracy:** Fixed premature branch merging above the actual parent commit, duplicate-lane convergence into shared ancestors, and stale color reuse on recycled lanes.

### Security
- **Path Traversal Prevention:** Added strict repository-containment validation (`resolve_repo_file_path`) for working-tree diff reads and untracked file discards.
- **Hook Test Shell Hardening:** Passed `sample_branch` via environment variable (`CDGIT_SAMPLE_BRANCH`) instead of interpolating into a POSIX `sh` string in `test_prepare_commit_msg_hook`.
- **Content Security Policy & Input Validation:** Enabled a restrictive Tauri WebView CSP, added Git argument validation rejecting leading `-` / NUL bytes on tag and commit operations, and restricted GitHub release URLs in the update checker to `https://github.com/formatocd/cd-git/`.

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

[Unreleased]: https://github.com/formatocd/cd-git/compare/v1.2.1...HEAD
[1.2.1]: https://github.com/formatocd/cd-git/releases/tag/v1.2.1
[1.2.0]: https://github.com/formatocd/cd-git/releases/tag/v1.2.0
[1.1.1]: https://github.com/formatocd/cd-git/releases/tag/v1.1.1
[1.1.0]: https://github.com/formatocd/cd-git/releases/tag/v1.1.0
[1.0.1]: https://github.com/formatocd/cd-git/releases/tag/v1.0.1
