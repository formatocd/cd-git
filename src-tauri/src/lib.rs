mod git;
mod graph;
mod models;
mod patch;

use models::{
    AheadBehind, Branch, Commit, CommitFilter, CommitHookStatus, CommitWithGraph, FileChange,
    MergeResult, RemoteInfo, RepoIdentity, RepoSummary, StashEntry, TagInfo, WorkflowConfig,
    WorkingTreeStatus,
};

async fn run_blocking<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("Background task failed: {}", e))?
}

async fn run_blocking_infallible<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> T + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("Background task failed: {}", e))
}

#[tauri::command]
async fn is_git_repo(path: String) -> Result<bool, String> {
    run_blocking_infallible(move || git::is_git_repo(&path)).await
}

#[tauri::command]
async fn open_repository(path: String) -> Result<RepoSummary, String> {
    run_blocking(move || git::get_repo_summary(&path)).await
}

#[tauri::command]
async fn get_commits(
    path: String,
    limit: Option<usize>,
    order: Option<String>,
    filter: Option<CommitFilter>,
) -> Result<Vec<Commit>, String> {
    run_blocking(move || git::get_commits(&path, limit, order.as_deref(), filter.as_ref())).await
}

#[tauri::command]
async fn get_commit_graph(
    path: String,
    limit: Option<usize>,
    order: Option<String>,
    compact: Option<bool>,
    filter: Option<CommitFilter>,
) -> Result<Vec<CommitWithGraph>, String> {
    run_blocking(move || {
        git::get_commits_with_graph(&path, limit, order.as_deref(), compact, filter.as_ref())
    })
    .await
}

#[tauri::command]
async fn find_commit_index(
    path: String,
    target_hash: String,
    order: Option<String>,
) -> Result<Option<usize>, String> {
    run_blocking(move || git::find_commit_index(&path, &target_hash, order.as_deref())).await
}

#[tauri::command]
async fn get_branches(path: String) -> Result<Vec<Branch>, String> {
    run_blocking(move || git::get_branches(&path)).await
}

#[tauri::command]
async fn get_commit_files(
    path: String,
    hash: String,
    parent_hash: Option<String>,
) -> Result<Vec<FileChange>, String> {
    run_blocking(move || git::get_commit_files(&path, &hash, parent_hash.as_deref())).await
}

#[tauri::command]
async fn get_commit_file_diff(
    path: String,
    hash: String,
    parent_hash: Option<String>,
    file_path: String,
) -> Result<String, String> {
    run_blocking(move || {
        git::get_commit_file_diff(&path, &hash, parent_hash.as_deref(), &file_path)
    })
    .await
}

#[tauri::command]
async fn get_working_tree_status(path: String) -> Result<WorkingTreeStatus, String> {
    run_blocking(move || git::get_working_tree_status(&path)).await
}

#[tauri::command]
async fn get_working_file_diff(
    path: String,
    file_path: String,
    is_staged: bool,
) -> Result<String, String> {
    run_blocking(move || git::get_working_file_diff(&path, &file_path, is_staged)).await
}

#[tauri::command]
async fn stage_file(path: String, file_path: String) -> Result<(), String> {
    run_blocking(move || git::stage_file(&path, &file_path)).await
}

#[tauri::command]
async fn unstage_file(path: String, file_path: String) -> Result<(), String> {
    run_blocking(move || git::unstage_file(&path, &file_path)).await
}

#[tauri::command]
async fn stage_all(path: String) -> Result<(), String> {
    run_blocking(move || git::stage_all(&path)).await
}

#[tauri::command]
async fn unstage_all(path: String) -> Result<(), String> {
    run_blocking(move || git::unstage_all(&path)).await
}

#[tauri::command]
async fn stage_files(path: String, file_paths: Vec<String>) -> Result<(), String> {
    run_blocking(move || git::stage_files(&path, file_paths)).await
}

#[tauri::command]
async fn unstage_files(path: String, file_paths: Vec<String>) -> Result<(), String> {
    run_blocking(move || git::unstage_files(&path, file_paths)).await
}

#[tauri::command]
async fn discard_file_changes(path: String, file_path: String) -> Result<(), String> {
    run_blocking(move || git::discard_file_changes(&path, &file_path)).await
}

#[tauri::command]
async fn discard_files(path: String, file_paths: Vec<String>) -> Result<(), String> {
    run_blocking(move || git::discard_files(&path, file_paths)).await
}

#[tauri::command]
async fn discard_all_changes(path: String) -> Result<(), String> {
    run_blocking(move || git::discard_all_changes(&path)).await
}

#[tauri::command]
async fn commit_changes(path: String, message: String, amend: bool) -> Result<String, String> {
    run_blocking(move || git::commit_changes(&path, &message, amend)).await
}

#[tauri::command]
async fn get_last_commit_message(path: String) -> Result<Option<String>, String> {
    run_blocking(move || git::get_last_commit_message(&path)).await
}

#[tauri::command]
async fn get_remotes(path: String) -> Result<Vec<RemoteInfo>, String> {
    run_blocking(move || git::get_remotes(&path)).await
}

#[tauri::command]
async fn get_ahead_behind(path: String) -> Result<AheadBehind, String> {
    run_blocking(move || git::get_ahead_behind(&path)).await
}

#[tauri::command]
async fn fetch_remote(
    path: String,
    remote: Option<String>,
    prune: bool,
    op_id: Option<String>,
) -> Result<String, String> {
    run_blocking(move || git::fetch_remote(&path, remote.as_deref(), prune, op_id.as_deref())).await
}

#[tauri::command]
async fn pull_changes(
    path: String,
    remote: String,
    branch: String,
    rebase: bool,
    op_id: Option<String>,
) -> Result<String, String> {
    run_blocking(move || git::pull_changes(&path, &remote, &branch, rebase, op_id.as_deref())).await
}

#[tauri::command]
async fn push_changes(
    path: String,
    remote: String,
    branch: String,
    force_with_lease: bool,
    set_upstream: bool,
    op_id: Option<String>,
) -> Result<String, String> {
    run_blocking(move || {
        git::push_changes(
            &path,
            &remote,
            &branch,
            force_with_lease,
            set_upstream,
            op_id.as_deref(),
        )
    })
    .await
}

#[tauri::command]
async fn cancel_git_operation(op_id: String) -> Result<bool, String> {
    run_blocking(move || git::cancel_git_operation(&op_id)).await
}

#[tauri::command]
async fn add_remote(path: String, name: String, url: String) -> Result<(), String> {
    run_blocking(move || git::add_remote(&path, &name, &url)).await
}

#[tauri::command]
async fn remove_remote(path: String, name: String) -> Result<(), String> {
    run_blocking(move || git::remove_remote(&path, &name)).await
}

#[tauri::command]
async fn update_remote_url(path: String, name: String, new_url: String) -> Result<(), String> {
    run_blocking(move || git::update_remote_url(&path, &name, &new_url)).await
}

#[tauri::command]
async fn checkout_branch(path: String, branch: String) -> Result<String, String> {
    run_blocking(move || git::checkout_branch(&path, &branch)).await
}

#[tauri::command]
async fn checkout_remote_branch(
    path: String,
    local_branch: String,
    remote_branch: String,
    track: bool,
) -> Result<String, String> {
    run_blocking(move || {
        git::checkout_remote_branch(&path, &local_branch, &remote_branch, track)
    })
    .await
}

#[tauri::command]
async fn create_branch(
    path: String,
    name: String,
    target_hash: Option<String>,
    checkout: bool,
) -> Result<String, String> {
    run_blocking(move || git::create_branch(&path, &name, target_hash.as_deref(), checkout)).await
}

#[tauri::command]
async fn delete_branch(path: String, name: String, force: bool) -> Result<String, String> {
    run_blocking(move || git::delete_branch(&path, &name, force)).await
}

#[tauri::command]
async fn delete_remote_branch(
    path: String,
    remote: String,
    branch: String,
) -> Result<String, String> {
    run_blocking(move || git::delete_remote_branch(&path, &remote, &branch)).await
}

#[tauri::command]
async fn merge_branch(
    path: String,
    branch: String,
    no_ff: bool,
    squash: bool,
    message: Option<String>,
) -> Result<models::MergeResult, String> {
    run_blocking(move || git::merge_branch(&path, &branch, no_ff, squash, message.as_deref()))
        .await
}

#[tauri::command]
async fn abort_merge(path: String) -> Result<String, String> {
    run_blocking(move || git::abort_merge(&path)).await
}

#[tauri::command]
async fn is_merging(path: String) -> Result<bool, String> {
    run_blocking_infallible(move || git::is_repo_merging(&path)).await
}

#[tauri::command]
async fn get_merge_message(path: String) -> Result<Option<String>, String> {
    run_blocking_infallible(move || git::get_merge_message(&path)).await
}

#[tauri::command]
async fn get_stashes(path: String) -> Result<Vec<StashEntry>, String> {
    run_blocking(move || git::get_stashes(&path)).await
}

#[tauri::command]
async fn stash_save(
    path: String,
    message: Option<String>,
    include_untracked: bool,
    keep_index: bool,
) -> Result<String, String> {
    run_blocking(move || {
        git::stash_save(&path, message.as_deref(), include_untracked, keep_index)
    })
    .await
}

#[tauri::command]
async fn stash_apply(path: String, reference: String) -> Result<String, String> {
    run_blocking(move || git::stash_apply(&path, &reference)).await
}

#[tauri::command]
async fn stash_pop(path: String, reference: String) -> Result<String, String> {
    run_blocking(move || git::stash_pop(&path, &reference)).await
}

#[tauri::command]
async fn stash_drop(path: String, reference: String) -> Result<String, String> {
    run_blocking(move || git::stash_drop(&path, &reference)).await
}

#[tauri::command]
async fn get_stash_files(path: String, reference: String) -> Result<Vec<FileChange>, String> {
    run_blocking(move || git::get_stash_files(&path, &reference)).await
}

#[tauri::command]
async fn get_stash_file_diff(
    path: String,
    reference: String,
    file_path: String,
) -> Result<String, String> {
    run_blocking(move || git::get_stash_file_diff(&path, &reference, &file_path)).await
}

#[tauri::command]
async fn get_tags(path: String) -> Result<Vec<TagInfo>, String> {
    run_blocking(move || git::get_tags(&path)).await
}

#[tauri::command]
async fn create_tag(
    path: String,
    name: String,
    target: Option<String>,
    message: Option<String>,
) -> Result<String, String> {
    run_blocking(move || git::create_tag(&path, &name, target.as_deref(), message.as_deref()))
        .await
}

#[tauri::command]
async fn delete_tag(path: String, name: String) -> Result<String, String> {
    run_blocking(move || git::delete_tag(&path, &name)).await
}

#[tauri::command]
async fn delete_remote_tag(path: String, remote: String, name: String) -> Result<String, String> {
    run_blocking(move || git::delete_remote_tag(&path, &remote, &name)).await
}

#[tauri::command]
async fn push_tag(path: String, remote: String, name: Option<String>) -> Result<String, String> {
    run_blocking(move || git::push_tag(&path, &remote, name.as_deref())).await
}

#[tauri::command]
async fn check_remote_tag(path: String, remote: String, name: String) -> Result<bool, String> {
    run_blocking(move || git::check_remote_tag(&path, &remote, &name)).await
}

#[tauri::command]
async fn checkout_commit(path: String, hash: String) -> Result<String, String> {
    run_blocking(move || git::checkout_commit(&path, &hash)).await
}

#[tauri::command]
async fn cherry_pick_commit(path: String, hash: String) -> Result<MergeResult, String> {
    run_blocking(move || git::cherry_pick_commit(&path, &hash)).await
}

#[tauri::command]
async fn revert_commit(path: String, hash: String) -> Result<MergeResult, String> {
    run_blocking(move || git::revert_commit(&path, &hash)).await
}

#[tauri::command]
async fn reset_to_commit(path: String, hash: String, mode: String) -> Result<String, String> {
    run_blocking(move || git::reset_to_commit(&path, &hash, &mode)).await
}

#[tauri::command]
async fn apply_hunk_patch(
    path: String,
    patch: String,
    cached: bool,
    reverse: bool,
) -> Result<(), String> {
    run_blocking(move || git::apply_hunk_patch(&path, &patch, cached, reverse)).await
}

#[tauri::command]
async fn apply_partial_hunk_patch(
    path: String,
    hunk_patch: String,
    selected_indices: Vec<usize>,
    mode: String,
) -> Result<(), String> {
    run_blocking(move || {
        let parsed_mode = patch::PartialPatchMode::parse(&mode)?;
        let partial_patch =
            patch::build_partial_hunk_patch(&hunk_patch, &selected_indices, parsed_mode)?;
        git::apply_hunk_patch(
            &path,
            &partial_patch,
            parsed_mode.is_cached(),
            parsed_mode.is_reverse(),
        )
    })
    .await
}

#[tauri::command]
async fn resolve_conflict(
    path: String,
    file_path: String,
    strategy: String,
) -> Result<String, String> {
    run_blocking(move || git::resolve_conflict(&path, &file_path, &strategy)).await
}

#[tauri::command]
async fn open_conflict_in_external_tool(
    path: String,
    file_path: String,
    fallback_editor_cmd: Option<String>,
) -> Result<String, String> {
    run_blocking(move || {
        git::open_conflict_in_external_tool(&path, &file_path, fallback_editor_cmd.as_deref())
    })
    .await
}

#[tauri::command]
async fn get_workflow_config(path: String) -> Result<WorkflowConfig, String> {
    run_blocking(move || git::get_workflow_config(&path)).await
}

#[tauri::command]
async fn init_workflow(path: String, config: WorkflowConfig) -> Result<WorkflowConfig, String> {
    run_blocking(move || git::init_workflow(&path, config)).await
}

#[tauri::command]
async fn workflow_start(path: String, kind: String, name: String) -> Result<String, String> {
    run_blocking(move || git::workflow_start(&path, &kind, &name)).await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn workflow_finish(
    path: String,
    kind: String,
    branch_name: String,
    delete_branch: bool,
    squash: bool,
    create_tag: bool,
    tag_name: Option<String>,
    tag_message: Option<String>,
) -> Result<MergeResult, String> {
    run_blocking(move || {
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
    })
    .await
}

#[tauri::command]
async fn get_prepare_commit_msg_hook(path: String) -> Result<CommitHookStatus, String> {
    run_blocking(move || git::get_prepare_commit_msg_hook(&path)).await
}

#[tauri::command]
async fn install_prepare_commit_msg_hook(
    path: String,
    content: String,
) -> Result<CommitHookStatus, String> {
    run_blocking(move || git::install_prepare_commit_msg_hook(&path, &content)).await
}

#[tauri::command]
async fn remove_prepare_commit_msg_hook(path: String) -> Result<(), String> {
    run_blocking(move || git::remove_prepare_commit_msg_hook(&path)).await
}

#[tauri::command]
async fn test_prepare_commit_msg_hook(
    path: String,
    content: String,
    sample_message: String,
    sample_branch: Option<String>,
) -> Result<String, String> {
    run_blocking(move || {
        git::test_prepare_commit_msg_hook(
            &path,
            &content,
            &sample_message,
            sample_branch.as_deref(),
        )
    })
    .await
}

#[tauri::command]
async fn init_repository(path: String, initial_branch: Option<String>) -> Result<String, String> {
    run_blocking(move || git::init_repository(&path, initial_branch.as_deref())).await
}

#[tauri::command]
async fn clone_repository(url: String, dest_path: String) -> Result<String, String> {
    run_blocking(move || git::clone_repository(&url, &dest_path)).await
}

#[tauri::command]
async fn check_remote_repo_url(url: String) -> Result<bool, String> {
    run_blocking(move || git::check_remote_repo_url(&url)).await
}

#[tauri::command]
async fn check_git_installed() -> Result<Option<String>, String> {
    run_blocking_infallible(git::check_git_installed).await
}

#[tauri::command]
async fn open_in_file_explorer(path: String) -> Result<(), String> {
    run_blocking(move || git::open_in_file_explorer(&path)).await
}

#[tauri::command]
async fn open_remote_url(url: String) -> Result<(), String> {
    run_blocking(move || git::open_remote_url(&url)).await
}

#[tauri::command]
async fn open_in_terminal(path: String) -> Result<(), String> {
    run_blocking(move || git::open_in_terminal(&path)).await
}

#[tauri::command]
async fn get_repo_identity(path: String) -> Result<RepoIdentity, String> {
    run_blocking(move || git::get_repo_identity(&path)).await
}

#[tauri::command]
async fn set_repo_identity(
    path: String,
    name: Option<String>,
    email: Option<String>,
) -> Result<RepoIdentity, String> {
    run_blocking(move || git::set_repo_identity(&path, name.as_deref(), email.as_deref())).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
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
            get_last_commit_message,
            get_remotes,
            get_ahead_behind,
            fetch_remote,
            pull_changes,
            push_changes,
            cancel_git_operation,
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
            apply_partial_hunk_patch,
            resolve_conflict,
            open_conflict_in_external_tool,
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
