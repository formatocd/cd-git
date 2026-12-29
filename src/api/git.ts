import { invoke } from "@tauri-apps/api/core";

export interface Commit {
  hash: string;
  short_hash: string;
  parents: string[];
  author_name: string;
  author_email: string;
  timestamp: number;
  summary: string;
  body: string;
  refs: string[];
}

export interface GraphSegment {
  from_col: number;
  from_y: number; // 0 = Top, 1 = Center, 2 = Bottom
  to_col: number;
  to_y: number;   // 0 = Top, 1 = Center, 2 = Bottom
  color_index: number;
}

export interface CommitWithGraph {
  hash: string;
  short_hash: string;
  parents: string[];
  author_name: string;
  author_email: string;
  timestamp: number;
  summary: string;
  body: string;
  refs: string[];
  node_col: number;
  color_index: number;
  max_col: number;
  segments: GraphSegment[];
}

export interface Branch {
  name: string;
  is_current: boolean;
  is_remote: boolean;
  target_hash: string;
}

export interface RepoSummary {
  path: string;
  name: string;
  current_branch: string | null;
  is_clean: boolean;
  is_merging: boolean;
}

export interface MergeResult {
  status: "success" | "already_up_to_date" | "conflict";
  message: string;
  conflicts: string[];
}

export interface FileChange {
  path: string;
  status: string; // "M" | "A" | "D" | "R"
  old_path?: string | null;
}

export interface WorkingFile {
  path: string;
  status: string; // "M" | "A" | "D" | "R" | "?"
  is_staged: boolean;
  old_path?: string | null;
}

export interface WorkingTreeStatus {
  staged: WorkingFile[];
  unstaged: WorkingFile[];
}

export interface RemoteInfo {
  name: string;
  url: string | null;
}

export interface AheadBehind {
  ahead: number;
  behind: number;
}

export interface StashEntry {
  index: number;
  reference: string;
  branch: string;
  message: string;
  hash: string;
  timestamp: number;
}

export interface TagInfo {
  name: string;
  target_hash: string;
  message: string;
  is_annotated: boolean;
  tagger: string;
  timestamp: number;
}

export interface WorkflowConfig {
  initialized: boolean;
  mode: "githubflow" | "gitflow" | string;
  main_branch: string;
  develop_branch: string;
  feature_prefix: string;
  release_prefix: string;
  hotfix_prefix: string;
  version_tag_prefix: string;
}

export interface CommitHookStatus {
  exists: boolean;
  is_executable: boolean;
  managed_by_easygit: boolean;
  preset: string;
  content: string;
}

export interface RepoIdentity {
  local_name: string | null;
  local_email: string | null;
  global_name: string | null;
  global_email: string | null;
}

export async function isGitRepo(path: string): Promise<boolean> {
  return invoke<boolean>("is_git_repo", { path });
}

export async function openRepository(path: string): Promise<RepoSummary> {
  return invoke<RepoSummary>("open_repository", { path });
}

export type GraphOrder = "date" | "topo";
export type GraphLanesMode = "fixed" | "compact";
export type CommitFilterField = "all" | "message" | "author" | "hash" | "path";

export interface CommitFilter {
  query: string;
  field: CommitFilterField;
}

export async function getCommits(
  path: string,
  limit?: number,
  order: GraphOrder = "date",
  filter?: CommitFilter | null,
): Promise<Commit[]> {
  return invoke<Commit[]>("get_commits", {
    path,
    limit,
    order,
    filter: filter && filter.query.trim() ? filter : null,
  });
}

export async function getCommitGraph(
  path: string,
  limit?: number,
  order: GraphOrder = "date",
  compact: boolean = false,
  filter?: CommitFilter | null,
): Promise<CommitWithGraph[]> {
  return invoke<CommitWithGraph[]>("get_commit_graph", {
    path,
    limit,
    order,
    compact,
    filter: filter && filter.query.trim() ? filter : null,
  });
}

export async function findCommitIndex(
  path: string,
  targetHash: string,
  order: GraphOrder = "date",
): Promise<number | null> {
  return invoke<number | null>("find_commit_index", { path, targetHash, order });
}

export async function getBranches(path: string): Promise<Branch[]> {
  return invoke<Branch[]>("get_branches", { path });
}

export async function getCommitFiles(
  path: string,
  hash: string,
  parentHash?: string | null,
): Promise<FileChange[]> {
  return invoke<FileChange[]>("get_commit_files", {
    path,
    hash,
    parentHash: parentHash || null,
  });
}

export async function getCommitFileDiff(
  path: string,
  hash: string,
  filePath: string,
  parentHash?: string | null,
): Promise<string> {
  return invoke<string>("get_commit_file_diff", {
    path,
    hash,
    filePath,
    parentHash: parentHash || null,
  });
}

export async function getWorkingTreeStatus(path: string): Promise<WorkingTreeStatus> {
  return invoke<WorkingTreeStatus>("get_working_tree_status", { path });
}

export async function getWorkingFileDiff(
  path: string,
  filePath: string,
  isStaged: boolean,
): Promise<string> {
  return invoke<string>("get_working_file_diff", {
    path,
    filePath,
    isStaged,
  });
}

export async function stageFile(path: string, filePath: string): Promise<void> {
  return invoke<void>("stage_file", { path, filePath });
}

export async function unstageFile(path: string, filePath: string): Promise<void> {
  return invoke<void>("unstage_file", { path, filePath });
}

export async function stageAll(path: string): Promise<void> {
  return invoke<void>("stage_all", { path });
}

export async function unstageAll(path: string): Promise<void> {
  return invoke<void>("unstage_all", { path });
}

export async function stageFiles(path: string, filePaths: string[]): Promise<void> {
  return invoke<void>("stage_files", { path, filePaths });
}

export async function unstageFiles(path: string, filePaths: string[]): Promise<void> {
  return invoke<void>("unstage_files", { path, filePaths });
}

export async function discardFileChanges(path: string, filePath: string): Promise<void> {
  return invoke<void>("discard_file_changes", { path, filePath });
}

export async function discardFiles(path: string, filePaths: string[]): Promise<void> {
  return invoke<void>("discard_files", { path, filePaths });
}

export async function discardAllChanges(path: string): Promise<void> {
  return invoke<void>("discard_all_changes", { path });
}

export async function commitChanges(
  path: string,
  message: string,
  amend: boolean,
): Promise<string> {
  return invoke<string>("commit_changes", { path, message, amend });
}

export async function getLastCommitMessage(path: string): Promise<string | null> {
  return invoke<string | null>("get_last_commit_message", { path });
}

export async function getRemotes(path: string): Promise<RemoteInfo[]> {
  return invoke<RemoteInfo[]>("get_remotes", { path });
}

export async function getAheadBehind(path: string): Promise<AheadBehind> {
  return invoke<AheadBehind>("get_ahead_behind", { path });
}

export const OPERATION_CANCELLED_MESSAGE = "Operation cancelled by user.";

export function isOperationCancelledError(err: unknown): boolean {
  const msg = typeof err === "string" ? err : String(err);
  return msg.includes(OPERATION_CANCELLED_MESSAGE);
}

export function createOperationId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function cancelGitOperation(opId: string): Promise<boolean> {
  return invoke<boolean>("cancel_git_operation", { opId });
}

export async function fetchRemote(
  path: string,
  remote?: string,
  prune: boolean = true,
  opId?: string,
): Promise<string> {
  return invoke<string>("fetch_remote", {
    path,
    remote: remote || null,
    prune,
    opId: opId || null,
  });
}

export async function pullChanges(
  path: string,
  remote: string,
  branch: string,
  rebase: boolean = false,
  opId?: string,
): Promise<string> {
  return invoke<string>("pull_changes", {
    path,
    remote,
    branch,
    rebase,
    opId: opId || null,
  });
}

export async function pushChanges(
  path: string,
  remote: string,
  branch: string,
  forceWithLease: boolean = false,
  setUpstream: boolean = false,
  opId?: string,
): Promise<string> {
  return invoke<string>("push_changes", {
    path,
    remote,
    branch,
    forceWithLease,
    setUpstream,
    opId: opId || null,
  });
}

export async function addRemote(
  path: string,
  name: string,
  url: string,
): Promise<void> {
  return invoke<void>("add_remote", { path, name, url });
}

export async function removeRemote(
  path: string,
  name: string,
): Promise<void> {
  return invoke<void>("remove_remote", { path, name });
}

export async function updateRemoteUrl(
  path: string,
  name: string,
  newUrl: string,
): Promise<void> {
  return invoke<void>("update_remote_url", { path, name, newUrl });
}

export async function checkoutBranch(
  path: string,
  branch: string,
): Promise<string> {
  return invoke<string>("checkout_branch", { path, branch });
}

export async function checkoutRemoteBranch(
  path: string,
  localBranch: string,
  remoteBranch: string,
  track: boolean = true,
): Promise<string> {
  return invoke<string>("checkout_remote_branch", {
    path,
    localBranch,
    remoteBranch,
    track,
  });
}

export async function createBranch(
  path: string,
  name: string,
  targetHash?: string,
  checkout: boolean = true,
): Promise<string> {
  return invoke<string>("create_branch", {
    path,
    name,
    targetHash: targetHash || null,
    checkout,
  });
}

export async function deleteBranch(
  path: string,
  name: string,
  force: boolean = false,
): Promise<string> {
  return invoke<string>("delete_branch", { path, name, force });
}

export async function deleteRemoteBranch(
  path: string,
  remote: string,
  branch: string,
): Promise<string> {
  return invoke<string>("delete_remote_branch", { path, remote, branch });
}

export async function mergeBranch(
  path: string,
  branch: string,
  noFf: boolean = false,
  squash: boolean = false,
  message?: string,
): Promise<MergeResult> {
  return invoke<MergeResult>("merge_branch", {
    path,
    branch,
    noFf,
    squash,
    message: message || null,
  });
}

export async function abortMerge(path: string): Promise<string> {
  return invoke<string>("abort_merge", { path });
}

export async function isMerging(path: string): Promise<boolean> {
  return invoke<boolean>("is_merging", { path });
}

export async function getMergeMessage(path: string): Promise<string | null> {
  return invoke<string | null>("get_merge_message", { path });
}

export async function getStashes(path: string): Promise<StashEntry[]> {
  return invoke<StashEntry[]>("get_stashes", { path });
}

export async function stashSave(
  path: string,
  message?: string,
  includeUntracked: boolean = false,
  keepIndex: boolean = false,
): Promise<string> {
  return invoke<string>("stash_save", {
    path,
    message: message || null,
    includeUntracked,
    keepIndex,
  });
}

export async function stashApply(path: string, reference: string): Promise<string> {
  return invoke<string>("stash_apply", { path, reference });
}

export async function stashPop(path: string, reference: string): Promise<string> {
  return invoke<string>("stash_pop", { path, reference });
}

export async function stashDrop(path: string, reference: string): Promise<string> {
  return invoke<string>("stash_drop", { path, reference });
}

export async function getStashFiles(path: string, reference: string): Promise<FileChange[]> {
  return invoke<FileChange[]>("get_stash_files", { path, reference });
}

export async function getStashFileDiff(
  path: string,
  reference: string,
  filePath: string,
): Promise<string> {
  return invoke<string>("get_stash_file_diff", { path, reference, filePath });
}

export async function getTags(path: string): Promise<TagInfo[]> {
  return invoke<TagInfo[]>("get_tags", { path });
}

export async function createTag(
  path: string,
  name: string,
  target?: string,
  message?: string,
): Promise<string> {
  return invoke<string>("create_tag", {
    path,
    name,
    target: target || null,
    message: message || null,
  });
}

export async function deleteTag(path: string, name: string): Promise<string> {
  return invoke<string>("delete_tag", { path, name });
}

export async function deleteRemoteTag(
  path: string,
  remote: string,
  name: string,
): Promise<string> {
  return invoke<string>("delete_remote_tag", { path, remote, name });
}

export async function pushTag(
  path: string,
  remote: string,
  name?: string,
): Promise<string> {
  return invoke<string>("push_tag", {
    path,
    remote,
    name: name || null,
  });
}

export async function checkRemoteTag(
  path: string,
  remote: string,
  name: string,
): Promise<boolean> {
  return invoke<boolean>("check_remote_tag", { path, remote, name });
}

export async function checkoutCommit(path: string, hash: string): Promise<string> {
  return invoke<string>("checkout_commit", { path, hash });
}

export async function cherryPickCommit(path: string, hash: string): Promise<MergeResult> {
  return invoke<MergeResult>("cherry_pick_commit", { path, hash });
}

export async function revertCommit(path: string, hash: string): Promise<MergeResult> {
  return invoke<MergeResult>("revert_commit", { path, hash });
}

export async function resetToCommit(
  path: string,
  hash: string,
  mode: "soft" | "mixed" | "hard",
): Promise<string> {
  return invoke<string>("reset_to_commit", { path, hash, mode });
}

export async function applyHunkPatch(
  path: string,
  patch: string,
  cached: boolean,
  reverse: boolean,
): Promise<void> {
  return invoke<void>("apply_hunk_patch", { path, patch, cached, reverse });
}

export type PartialPatchMode = "stage" | "unstage" | "discard";

export async function applyPartialHunkPatch(
  path: string,
  hunkPatch: string,
  selectedIndices: number[],
  mode: PartialPatchMode,
): Promise<void> {
  return invoke<void>("apply_partial_hunk_patch", {
    path,
    hunkPatch,
    selectedIndices,
    mode,
  });
}

export async function resolveConflict(
  path: string,
  filePath: string,
  strategy: "ours" | "theirs" | "mark_resolved",
): Promise<string> {
  return invoke<string>("resolve_conflict", { path, filePath, strategy });
}

export async function openConflictInExternalTool(
  path: string,
  filePath: string,
  fallbackEditorCmd?: string | null,
): Promise<string> {
  return invoke<string>("open_conflict_in_external_tool", {
    path,
    filePath,
    fallbackEditorCmd: fallbackEditorCmd?.trim() || null,
  });
}

export async function getWorkflowConfig(path: string): Promise<WorkflowConfig> {
  return invoke<WorkflowConfig>("get_workflow_config", { path });
}

export async function initWorkflow(
  path: string,
  config: WorkflowConfig,
): Promise<WorkflowConfig> {
  return invoke<WorkflowConfig>("init_workflow", { path, config });
}

export async function workflowStart(
  path: string,
  kind: "feature" | "release" | "hotfix",
  name: string,
): Promise<string> {
  return invoke<string>("workflow_start", { path, kind, name });
}

export async function workflowFinish(
  path: string,
  kind: "feature" | "release" | "hotfix",
  branchName: string,
  deleteBranch: boolean,
  squash: boolean,
  createTag: boolean,
  tagName?: string,
  tagMessage?: string,
): Promise<MergeResult> {
  return invoke<MergeResult>("workflow_finish", {
    path,
    kind,
    branchName,
    deleteBranch,
    squash,
    createTag,
    tagName: tagName || null,
    tagMessage: tagMessage || null,
  });
}

export async function getPrepareCommitMsgHook(path: string): Promise<CommitHookStatus> {
  return invoke<CommitHookStatus>("get_prepare_commit_msg_hook", { path });
}

export async function installPrepareCommitMsgHook(
  path: string,
  content: string,
): Promise<CommitHookStatus> {
  return invoke<CommitHookStatus>("install_prepare_commit_msg_hook", { path, content });
}

export async function removePrepareCommitMsgHook(path: string): Promise<void> {
  return invoke<void>("remove_prepare_commit_msg_hook", { path });
}

export async function testPrepareCommitMsgHook(
  path: string,
  content: string,
  sampleMessage: string,
  sampleBranch?: string,
): Promise<string> {
  return invoke<string>("test_prepare_commit_msg_hook", {
    path,
    content,
    sampleMessage,
    sampleBranch: sampleBranch || null,
  });
}

export async function initRepository(
  path: string,
  initialBranch?: string,
): Promise<string> {
  return invoke<string>("init_repository", {
    path,
    initialBranch: initialBranch || null,
  });
}

export async function cloneRepository(
  url: string,
  destPath: string,
): Promise<string> {
  return invoke<string>("clone_repository", { url, destPath });
}

export async function checkRemoteRepoUrl(url: string): Promise<boolean> {
  return invoke<boolean>("check_remote_repo_url", { url });
}

export async function checkGitInstalled(): Promise<string | null> {
  return invoke<string | null>("check_git_installed");
}

export async function openInFileExplorer(path: string): Promise<void> {
  return invoke<void>("open_in_file_explorer", { path });
}

export async function openRemoteUrl(url: string): Promise<void> {
  return invoke<void>("open_remote_url", { url });
}

export async function openInTerminal(path: string): Promise<void> {
  return invoke<void>("open_in_terminal", { path });
}

export async function getRepoIdentity(path: string): Promise<RepoIdentity> {
  return invoke<RepoIdentity>("get_repo_identity", { path });
}

export async function setRepoIdentity(
  path: string,
  name?: string | null,
  email?: string | null,
): Promise<RepoIdentity> {
  return invoke<RepoIdentity>("set_repo_identity", {
    path,
    name: name || null,
    email: email || null,
  });
}
