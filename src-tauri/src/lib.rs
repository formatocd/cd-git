mod git;
mod graph;
mod models;

use models::{
    AheadBehind, Branch, Commit, CommitHookStatus, CommitWithGraph, FileChange, MergeResult,
    RemoteInfo, RepoIdentity, RepoSummary, StashEntry, TagInfo, WorkflowConfig, WorkingTreeStatus,
};

#[tauri::command]
fn is_git_repo(path: String) -> bool {
    git::is_git_repo(&path)
}

#[tauri::command]
fn open_repository(path: String) -> Result<RepoSummary, String> {
    git::get_repo_summary(&path)
}

#[tauri::command]
fn get_commits(
    path: String,
    limit: Option<usize>,
    order: Option<String>,
) -> Result<Vec<Commit>, String> {
    git::get_commits(&path, limit, order.as_deref())
}

#[tauri::command]
fn get_commit_graph(
    path: String,
    limit: Option<usize>,
    order: Option<String>,
    compact: Option<bool>,
) -> Result<Vec<CommitWithGraph>, String> {
    git::get_commits_with_graph(&path, limit, order.as_deref(), compact)
}

#[tauri::command]
fn find_commit_index(
    path: String,
    target_hash: String,
    order: Option<String>,
) -> Result<Option<usize>, String> {
    git::find_commit_index(&path, &target_hash, order.as_deref())
}

#[tauri::command]
fn get_branches(path: String) -> Result<Vec<Branch>, String> {
    git::get_branches(&path)
}

#[tauri::command]
fn get_commit_files(
    path: String,
    hash: String,
    parent_hash: Option<String>,
) -> Result<Vec<FileChange>, String> {
    git::get_commit_files(&path, &hash, parent_hash.as_deref())
}

#[tauri::command]
fn get_commit_file_diff(
    path: String,
    hash: String,
    parent_hash: Option<String>,
    file_path: String,
) -> Result<String, String> {
    git::get_commit_file_diff(&path, &hash, parent_hash.as_deref(), &file_path)
}

#[tauri::command]
fn get_working_tree_status(path: String) -> Result<WorkingTreeStatus, String> {
    git::get_working_tree_status(&path)
}

#[tauri::command]
fn get_working_file_diff(
    path: String,
    file_path: String,
    is_staged: bool,
) -> Result<String, String> {
    git::get_working_file_diff(&path, &file_path, is_staged)
}

#[tauri::command]
fn stage_file(path: String, file_path: String) -> Result<(), String> {
    git::stage_file(&path, &file_path)
}

#[tauri::command]
fn unstage_file(path: String, file_path: String) -> Result<(), String> {
    git::unstage_file(&path, &file_path)
}

#[tauri::command]
fn stage_all(path: String) -> Result<(), String> {
    git::stage_all(&path)
}

#[tauri::command]
fn unstage_all(path: String) -> Result<(), String> {
    git::unstage_all(&path)
}

#[tauri::command]
fn stage_files(path: String, file_paths: Vec<String>) -> Result<(), String> {
    git::stage_files(&path, file_paths)
}

#[tauri::command]
fn unstage_files(path: String, file_paths: Vec<String>) -> Result<(), String> {
    git::unstage_files(&path, file_paths)
}

#[tauri::command]
fn discard_file_changes(path: String, file_path: String) -> Result<(), String> {
    git::discard_file_changes(&path, &file_path)
}

#[tauri::command]
fn discard_files(path: String, file_paths: Vec<String>) -> Result<(), String> {
    git::discard_files(&path, file_paths)
}

#[tauri::command]
fn discard_all_changes(path: String) -> Result<(), String> {
    git::discard_all_changes(&path)
}

#[tauri::command]
fn commit_changes(path: String, message: String, amend: bool) -> Result<String, String> {
    git::commit_changes(&path, &message, amend)
}

#[tauri::command]
fn get_remotes(path: String) -> Result<Vec<RemoteInfo>, String> {
    git::get_remotes(&path)
}

#[tauri::command]
fn get_ahead_behind(path: String) -> Result<AheadBehind, String> {
    git::get_ahead_behind(&path)
}

#[tauri::command]
fn fetch_remote(path: String, remote: Option<String>, prune: bool) -> Result<String, String> {
    git::fetch_remote(&path, remote.as_deref(), prune)
}

#[tauri::command]
fn pull_changes(
    path: String,
    remote: String,
    branch: String,
    rebase: bool,
) -> Result<String, String> {
    git::pull_changes(&path, &remote, &branch, rebase)
}

#[tauri::command]
fn push_changes(
    path: String,
    remote: String,
    branch: String,
    force_with_lease: bool,
    set_upstream: bool,
) -> Result<String, String> {
    git::push_changes(&path, &remote, &branch, force_with_lease, set_upstream)
}

#[tauri::command]
fn add_remote(path: String, name: String, url: String) -> Result<(), String> {
    git::add_remote(&path, &name, &url)
}

#[tauri::command]
fn remove_remote(path: String, name: String) -> Result<(), String> {
    git::remove_remote(&path, &name)
}

#[tauri::command]
fn update_remote_url(path: String, name: String, new_url: String) -> Result<(), String> {
    git::update_remote_url(&path, &name, &new_url)
}

#[tauri::command]
fn checkout_branch(path: String, branch: String) -> Result<String, String> {
    git::checkout_branch(&path, &branch)
}

#[tauri::command]
fn checkout_remote_branch(
    path: String,
    local_branch: String,
    remote_branch: String,
    track: bool,
) -> Result<String, String> {
    git::checkout_remote_branch(&path, &local_branch, &remote_branch, track)
}

#[tauri::command]
fn create_branch(
    path: String,
    name: String,
    target_hash: Option<String>,
    checkout: bool,
) -> Result<String, String> {
    git::create_branch(&path, &name, target_hash.as_deref(), checkout)
}

#[tauri::command]
fn delete_branch(path: String, name: String, force: bool) -> Result<String, String> {
    git::delete_branch(&path, &name, force)
}

#[tauri::command]
fn delete_remote_branch(path: String, remote: String, branch: String) -> Result<String, String> {
    git::delete_remote_branch(&path, &remote, &branch)
}

#[tauri::command]
fn merge_branch(
    path: String,
    branch: String,
    no_ff: bool,
    squash: bool,
    message: Option<String>,
) -> Result<models::MergeResult, String> {
    git::merge_branch(&path, &branch, no_ff, squash, message.as_deref())
}

#[tauri::command]
fn abort_merge(path: String) -> Result<String, String> {
    git::abort_merge(&path)
}

#[tauri::command]
fn is_merging(path: String) -> Result<bool, String> {
    Ok(git::is_repo_merging(&path))
}

#[tauri::command]
fn get_merge_message(path: String) -> Result<Option<String>, String> {
    Ok(git::get_merge_message(&path))
}

#[tauri::command]
fn get_stashes(path: String) -> Result<Vec<StashEntry>, String> {
    git::get_stashes(&path)
}

#[tauri::command]
fn stash_save(
    path: String,
    message: Option<String>,
    include_untracked: bool,
    keep_index: bool,
) -> Result<String, String> {
    git::stash_save(&path, message.as_deref(), include_untracked, keep_index)
}

#[tauri::command]
fn stash_apply(path: String, reference: String) -> Result<String, String> {
    git::stash_apply(&path, &reference)
}

#[tauri::command]
fn stash_pop(path: String, reference: String) -> Result<String, String> {
    git::stash_pop(&path, &reference)
}

#[tauri::command]
fn stash_drop(path: String, reference: String) -> Result<String, String> {
    git::stash_drop(&path, &reference)
}

#[tauri::command]
fn get_stash_files(path: String, reference: String) -> Result<Vec<FileChange>, String> {
    git::get_stash_files(&path, &reference)
}

#[tauri::command]
fn get_stash_file_diff(
    path: String,
    reference: String,
    file_path: String,
) -> Result<String, String> {
    git::get_stash_file_diff(&path, &reference, &file_path)
}

#[tauri::command]
fn get_tags(path: String) -> Result<Vec<TagInfo>, String> {
    git::get_tags(&path)
}

#[tauri::command]
fn create_tag(
    path: String,
    name: String,
    target: Option<String>,
    message: Option<String>,
) -> Result<String, String> {
    git::create_tag(&path, &name, target.as_deref(), message.as_deref())
}

#[tauri::command]
fn delete_tag(path: String, name: String) -> Result<String, String> {
    git::delete_tag(&path, &name)
}

#[tauri::command]
fn delete_remote_tag(path: String, remote: String, name: String) -> Result<String, String> {
    git::delete_remote_tag(&path, &remote, &name)
}

#[tauri::command]
fn push_tag(path: String, remote: String, name: Option<String>) -> Result<String, String> {
    git::push_tag(&path, &remote, name.as_deref())
}

#[tauri::command]
fn check_remote_tag(path: String, remote: String, name: String) -> Result<bool, String> {
    git::check_remote_tag(&path, &remote, &name)
}

#[tauri::command]
fn checkout_commit(path: String, hash: String) -> Result<String, String> {
    git::checkout_commit(&path, &hash)
}

#[tauri::command]
fn cherry_pick_commit(path: String, hash: String) -> Result<MergeResult, String> {
    git::cherry_pick_commit(&path, &hash)
}

#[tauri::command]
fn revert_commit(path: String, hash: String) -> Result<MergeResult, String> {
    git::revert_commit(&path, &hash)
}

#[tauri::command]
fn reset_to_commit(path: String, hash: String, mode: String) -> Result<String, String> {
    git::reset_to_commit(&path, &hash, &mode)
}

#[tauri::command]
fn apply_hunk_patch(
    path: String,
    patch: String,
    cached: bool,
    reverse: bool,
) -> Result<(), String> {
    git::apply_hunk_patch(&path, &patch, cached, reverse)
}

#[tauri::command]
fn resolve_conflict(path: String, file_path: String, strategy: String) -> Result<String, String> {
    git::resolve_conflict(&path, &file_path, &strategy)
}

#[tauri::command]
fn get_workflow_config(path: String) -> Result<WorkflowConfig, String> {
    git::get_workflow_config(&path)
}

#[tauri::command]
fn init_workflow(path: String, config: WorkflowConfig) -> Result<WorkflowConfig, String> {
    git::init_workflow(&path, config)
}

#[tauri::command]
fn workflow_start(path: String, kind: String, name: String) -> Result<String, String> {
    git::workflow_start(&path, &kind, &name)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn workflow_finish(
    path: String,
    kind: String,
    branch_name: String,
    delete_branch: bool,
    squash: bool,
    create_tag: bool,
    tag_name: Option<String>,
    tag_message: Option<String>,
) -> Result<MergeResult, String> {
    git::workflow_finish(
        &path,
        &kind,
        &branch_name,
        delete_branch,
        squash,
        create_tag,
        tag_name.as_deref(),
        tag_message.as_deref(),
    )
}

#[tauri::command]
fn get_prepare_commit_msg_hook(path: String) -> Result<CommitHookStatus, String> {
    git::get_prepare_commit_msg_hook(&path)
}

#[tauri::command]
fn install_prepare_commit_msg_hook(
    path: String,
    content: String,
) -> Result<CommitHookStatus, String> {
    git::install_prepare_commit_msg_hook(&path, &content)
}

#[tauri::command]
fn remove_prepare_commit_msg_hook(path: String) -> Result<(), String> {
    git::remove_prepare_commit_msg_hook(&path)
}

#[tauri::command]
fn test_prepare_commit_msg_hook(
    path: String,
    content: String,
    sample_message: String,
    sample_branch: Option<String>,
) -> Result<String, String> {
    git::test_prepare_commit_msg_hook(&path, &content, &sample_message, sample_branch.as_deref())
}

#[tauri::command]
fn init_repository(path: String, initial_branch: Option<String>) -> Result<String, String> {
    git::init_repository(&path, initial_branch.as_deref())
}

#[tauri::command]
fn clone_repository(url: String, dest_path: String) -> Result<String, String> {
    git::clone_repository(&url, &dest_path)
}

#[tauri::command]
fn check_remote_repo_url(url: String) -> Result<bool, String> {
    git::check_remote_repo_url(&url)
}

#[tauri::command]
fn check_git_installed() -> Option<String> {
    git::check_git_installed()
}

#[tauri::command]
fn open_in_file_explorer(path: String) -> Result<(), String> {
    git::open_in_file_explorer(&path)
}

#[tauri::command]
fn open_remote_url(url: String) -> Result<(), String> {
    git::open_remote_url(&url)
}

#[tauri::command]
fn open_in_terminal(path: String) -> Result<(), String> {
    git::open_in_terminal(&path)
}

#[tauri::command]
fn get_repo_identity(path: String) -> Result<RepoIdentity, String> {
    git::get_repo_identity(&path)
}

#[tauri::command]
fn set_repo_identity(
    path: String,
    name: Option<String>,
    email: Option<String>,
) -> Result<RepoIdentity, String> {
    git::set_repo_identity(&path, name.as_deref(), email.as_deref())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            is_git_repo,
            open_repository,
            get_commits,
            get_commit_graph,
            find_commit_index,
            get_branches,
            get_commit_files,
            get_commit_file_diff,
            get_working_tree_status,
            get_working_file_diff,
            stage_file,
            unstage_file,
            stage_all,
            unstage_all,
            stage_files,
            unstage_files,
            discard_file_changes,
            discard_files,
            discard_all_changes,
            commit_changes,
            get_remotes,
            get_ahead_behind,
            fetch_remote,
            pull_changes,
            push_changes,
            add_remote,
            remove_remote,
            update_remote_url,
            checkout_branch,
            checkout_remote_branch,
            create_branch,
            delete_branch,
            delete_remote_branch,
            merge_branch,
            abort_merge,
            is_merging,
            get_merge_message,
            get_stashes,
            stash_save,
            stash_apply,
            stash_pop,
            stash_drop,
            get_stash_files,
            get_stash_file_diff,
            get_tags,
            create_tag,
            delete_tag,
            delete_remote_tag,
            push_tag,
            check_remote_tag,
            checkout_commit,
            cherry_pick_commit,
            revert_commit,
            reset_to_commit,
            apply_hunk_patch,
            resolve_conflict,
            get_workflow_config,
            init_workflow,
            workflow_start,
            workflow_finish,
            get_prepare_commit_msg_hook,
            install_prepare_commit_msg_hook,
            remove_prepare_commit_msg_hook,
            test_prepare_commit_msg_hook,
            init_repository,
            clone_repository,
            check_remote_repo_url,
            check_git_installed,
            open_in_file_explorer,
            open_remote_url,
            open_in_terminal,
            get_repo_identity,
            set_repo_identity
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
