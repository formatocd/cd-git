use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::sync::{
    Arc, Mutex, OnceLock,
    atomic::{AtomicBool, Ordering},
};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use crate::models::{
    AheadBehind, Branch, Commit, CommitFilter, CommitHookStatus, CommitWithGraph, FileChange,
    MergeResult, RemoteInfo, RepoIdentity, RepoSummary, StashEntry, TagInfo, WorkflowConfig,
    WorkingFile, WorkingTreeStatus,
};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;
#[cfg(windows)]
const CREATE_NEW_CONSOLE: u32 = 0x00000010;

pub const OPERATION_CANCELLED_MSG: &str = "Operation cancelled by user.";

struct ActiveOperation {
    pid: u32,
    cancelled: Arc<AtomicBool>,
}

fn active_operations() -> &'static Mutex<HashMap<String, ActiveOperation>> {
    static OPS: OnceLock<Mutex<HashMap<String, ActiveOperation>>> = OnceLock::new();
    OPS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn terminate_process_tree(pid: u32) {
    #[cfg(windows)]
    {
        let mut kill_cmd = Command::new("taskkill");
        kill_cmd.args(["/PID", &pid.to_string(), "/T", "/F"]);
        kill_cmd.creation_flags(CREATE_NO_WINDOW);
        let _ = kill_cmd.output();
    }

    #[cfg(unix)]
    {
        let _ = Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .output();
    }
}

pub fn cancel_git_operation(op_id: &str) -> Result<bool, String> {
    let key = op_id.trim();
    if key.is_empty() {
        return Ok(false);
    }

    let pid_to_kill = {
        let map = active_operations()
            .lock()
            .map_err(|_| "Failed to access active operations registry.".to_string())?;
        if let Some(op) = map.get(key) {
            op.cancelled.store(true, Ordering::SeqCst);
            Some(op.pid)
        } else {
            None
        }
    };

    if let Some(pid) = pid_to_kill {
        terminate_process_tree(pid);
        Ok(true)
    } else {
        Ok(false)
    }
}

fn run_cancellable_git(
    mut cmd: Command,
    op_id: Option<&str>,
    action_label: &str,
) -> Result<Output, String> {
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let child = cmd
        .spawn()
        .map_err(|e| format!("Failed to execute {}: {}", action_label, e))?;

    let tracked_id = op_id.map(|s| s.trim()).filter(|s| !s.is_empty());
    let cancelled_flag = if let Some(id) = tracked_id {
        let flag = Arc::new(AtomicBool::new(false));
        if let Ok(mut map) = active_operations().lock() {
            map.insert(
                id.to_string(),
                ActiveOperation {
                    pid: child.id(),
                    cancelled: Arc::clone(&flag),
                },
            );
        }
        Some((id.to_string(), flag))
    } else {
        None
    };

    let output_res = child
        .wait_with_output()
        .map_err(|e| format!("Failed while waiting for {}: {}", action_label, e));

    if let Some((id, flag)) = cancelled_flag {
        if let Ok(mut map) = active_operations().lock() {
            map.remove(&id);
        }
        if flag.load(Ordering::SeqCst) {
            let already_succeeded = matches!(&output_res, Ok(out) if out.status.success());
            if !already_succeeded {
                return Err(OPERATION_CANCELLED_MSG.to_string());
            }
        }
    }

    output_res
}

fn create_git_command(repo_path: &str) -> Command {
    let mut cmd = Command::new("git");
    cmd.arg("-c").arg("core.quotepath=false");
    cmd.arg("-C").arg(repo_path);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

/// Validates that a repository-relative file path cannot escape `repo_path`
/// via absolute paths, parent traversal (`..`), or symlinks pointing outside.
fn resolve_repo_file_path(repo_path: &str, file_path: &str) -> Result<PathBuf, String> {
    if file_path.is_empty() || file_path.contains('\0') {
        return Err("Invalid file path.".to_string());
    }
    let rel = Path::new(file_path);
    if rel.is_absolute() {
        return Err("File path must be relative to the repository.".to_string());
    }
    for comp in rel.components() {
        if matches!(
            comp,
            Component::ParentDir | Component::RootDir | Component::Prefix(_)
        ) {
            return Err("File path cannot escape the repository directory.".to_string());
        }
    }

    let base = Path::new(repo_path);
    let joined = base.join(rel);
    if let (Ok(canon_base), Ok(canon_target)) = (fs::canonicalize(base), fs::canonicalize(&joined))
        && !canon_target.starts_with(&canon_base)
    {
        return Err("Resolved file path is outside the repository directory.".to_string());
    }
    Ok(joined)
}

/// Rejects git arguments that could be interpreted as CLI options (leading `-`) or contain NUL bytes.
fn validate_git_arg<'a>(value: &'a str, label: &str) -> Result<&'a str, String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(format!("{} cannot be empty.", label));
    }
    if trimmed.starts_with('-') || trimmed.contains('\0') {
        return Err(format!("Invalid {}: '{}'.", label, trimmed));
    }
    Ok(trimmed)
}

pub fn is_git_repo(path: &str) -> bool {
    let output = create_git_command(path)
        .args(["rev-parse", "--is-inside-work-tree"])
        .output();

    match output {
        Ok(out) => out.status.success(),
        Err(_) => false,
    }
}

pub fn get_repo_summary(path: &str) -> Result<RepoSummary, String> {
    if !is_git_repo(path) {
        return Err(format!(
            "The path '{}' is not a valid Git repository.",
            path
        ));
    }

    let p = Path::new(path);
    let name = p
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string());

    // Current branch
    let branch_output = create_git_command(path)
        .args(["rev-parse", "--abbrev-ref", "HEAD"])
        .output()
        .map_err(|e| format!("Failed to execute git: {}", e))?;

    let current_branch = if branch_output.status.success() {
        let branch = String::from_utf8_lossy(&branch_output.stdout)
            .trim()
            .to_string();
        if branch == "HEAD" {
            None // Detached HEAD
        } else {
            Some(branch)
        }
    } else {
        None
    };

    // Check status (clean or dirty)
    let status_output = create_git_command(path)
        .args(["status", "--porcelain"])
        .output()
        .map_err(|e| format!("Failed to get repo status: {}", e))?;

    let is_merging = is_repo_merging(path);
    let is_clean = !is_merging && status_output.status.success() && status_output.stdout.is_empty();

    Ok(RepoSummary {
        path: path.to_string(),
        name,
        current_branch,
        is_clean,
        is_merging,
    })
}

fn parse_git_log_commits(stdout: &str) -> Vec<Commit> {
    let mut commits = Vec::new();

    for record in stdout.split('\x01') {
        let record = record.trim();
        if record.is_empty() {
            continue;
        }

        let fields: Vec<&str> = record.split('\x00').collect();
        if fields.len() < 7 {
            continue;
        }

        let hash = fields[0].trim().to_string();
        let short_hash = if hash.len() >= 7 {
            hash[..7].to_string()
        } else {
            hash.clone()
        };

        let parents_str = fields[1].trim();
        let parents = if parents_str.is_empty() {
            Vec::new()
        } else {
            parents_str
                .split_whitespace()
                .map(|s| s.to_string())
                .collect()
        };

        let author_name = fields[2].trim().to_string();
        let author_email = fields[3].trim().to_string();
        let timestamp = fields[4].trim().parse::<i64>().unwrap_or(0);
        let summary = fields[5].trim().to_string();
        let body = fields[6].trim().to_string();

        let refs = if fields.len() > 7 {
            let ref_str = fields[7].trim();
            if ref_str.is_empty() {
                Vec::new()
            } else {
                ref_str
                    .split(',')
                    .map(|r| r.trim().to_string())
                    .filter(|r| !r.is_empty())
                    .collect()
            }
        } else {
            Vec::new()
        };

        commits.push(Commit {
            hash,
            short_hash,
            parents,
            author_name,
            author_email,
            timestamp,
            summary,
            body,
            refs,
        });
    }

    commits
}

fn run_git_log_query(
    path: &str,
    limit: Option<usize>,
    order_flag: &str,
    extra_args: &[String],
    pathspec: Option<&str>,
) -> Result<Vec<Commit>, String> {
    let format_str = "format:%H%x00%P%x00%an%x00%ae%x00%at%x00%s%x00%b%x00%D%x01";
    let mut cmd = create_git_command(path);
    cmd.args([
        "log",
        "--all",
        order_flag,
        &format!("--format={}", format_str),
    ]);

    for arg in extra_args {
        cmd.arg(arg);
    }

    if let Some(n) = limit {
        cmd.args(["-n", &n.to_string()]);
    }

    if let Some(p) = pathspec {
        cmd.arg("--").arg(p);
    }

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to execute git log: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        if stderr.contains("does not have any commits yet") || stderr.contains("unknown revision") {
            return Ok(Vec::new());
        }
        return Err(stderr.to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    Ok(parse_git_log_commits(&stdout))
}

fn find_commits_by_hash(
    path: &str,
    query: &str,
    limit: Option<usize>,
    order_flag: &str,
) -> Result<Vec<Commit>, String> {
    let q = query.trim();
    if q.is_empty() || q.len() > 40 || !q.chars().all(|c| c.is_ascii_hexdigit()) {
        return Ok(Vec::new());
    }

    let format_str = "format:%H%x00%P%x00%an%x00%ae%x00%at%x00%s%x00%b%x00%D%x01";

    // Fast path: unambiguous commit hash via rev-parse (4+ hex chars)
    if q.len() >= 4 {
        let rev = create_git_command(path)
            .args([
                "rev-parse",
                "--verify",
                "--quiet",
                &format!("{}^{{commit}}", q),
            ])
            .output();
        if let Ok(out) = rev
            && out.status.success()
        {
            let full_hash = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !full_hash.is_empty() {
                let show = create_git_command(path)
                    .args(["log", "-1", &format!("--format={}", format_str), &full_hash])
                    .output()
                    .map_err(|e| format!("Failed to load commit '{}': {}", full_hash, e))?;
                if show.status.success() {
                    let stdout = String::from_utf8_lossy(&show.stdout);
                    return Ok(parse_git_log_commits(&stdout));
                }
            }
        }
    }

    // Fallback: prefix scan across commit hashes
    let list_out = create_git_command(path)
        .args(["log", "--all", order_flag, "--format=%H"])
        .output()
        .map_err(|e| format!("Failed to search commit hashes: {}", e))?;

    if !list_out.status.success() {
        return Ok(Vec::new());
    }

    let q_lower = q.to_lowercase();
    let max_results = limit.unwrap_or(200);
    let matching_hashes: Vec<String> = String::from_utf8_lossy(&list_out.stdout)
        .lines()
        .map(|l| l.trim())
        .filter(|h| h.to_lowercase().starts_with(&q_lower))
        .take(max_results)
        .map(|h| h.to_string())
        .collect();

    if matching_hashes.is_empty() {
        return Ok(Vec::new());
    }

    let mut cmd = create_git_command(path);
    cmd.args([
        "log",
        "--no-walk=unsorted",
        &format!("--format={}", format_str),
    ]);
    for h in &matching_hashes {
        cmd.arg(h);
    }

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to fetch matching commits: {}", e))?;
    if !output.status.success() {
        return Ok(Vec::new());
    }

    Ok(parse_git_log_commits(&String::from_utf8_lossy(
        &output.stdout,
    )))
}

pub fn get_commits(
    path: &str,
    limit: Option<usize>,
    order: Option<&str>,
    filter: Option<&CommitFilter>,
) -> Result<Vec<Commit>, String> {
    if !is_git_repo(path) {
        return Err(format!("'{}' is not a Git repository", path));
    }

    let order_flag = match order {
        Some("topo") => "--topo-order",
        _ => "--date-order",
    };

    let active_filter = filter.and_then(|f| {
        let q = f.query.trim();
        if q.is_empty() {
            None
        } else {
            Some((q, f.field.trim()))
        }
    });

    let Some((query, field)) = active_filter else {
        return run_git_log_query(path, limit, order_flag, &[], None);
    };

    if query.contains('\0') {
        return Err("Invalid filter query.".to_string());
    }

    match field {
        "message" => {
            let args = vec![
                "--regexp-ignore-case".to_string(),
                "--fixed-strings".to_string(),
                format!("--grep={}", query),
            ];
            run_git_log_query(path, limit, order_flag, &args, None)
        }
        "author" => {
            let args = vec![
                "--regexp-ignore-case".to_string(),
                "--fixed-strings".to_string(),
                format!("--author={}", query),
            ];
            run_git_log_query(path, limit, order_flag, &args, None)
        }
        "hash" => find_commits_by_hash(path, query, limit, order_flag),
        "path" => {
            let normalized_path = query.replace('\\', "/");
            run_git_log_query(path, limit, order_flag, &[], Some(&normalized_path))
        }
        _ => {
            // "all": combine message, author, hash (if hex), and path (if path-like) matches
            let mut merged: Vec<Commit> = Vec::new();
            let mut seen = std::collections::HashSet::new();

            let mut push_unique = |items: Vec<Commit>| {
                for c in items {
                    if seen.insert(c.hash.clone()) {
                        merged.push(c);
                    }
                }
            };

            let msg_args = vec![
                "--regexp-ignore-case".to_string(),
                "--fixed-strings".to_string(),
                format!("--grep={}", query),
            ];
            push_unique(run_git_log_query(path, limit, order_flag, &msg_args, None)?);

            let author_args = vec![
                "--regexp-ignore-case".to_string(),
                "--fixed-strings".to_string(),
                format!("--author={}", query),
            ];
            push_unique(run_git_log_query(
                path,
                limit,
                order_flag,
                &author_args,
                None,
            )?);

            if query.len() >= 4 && query.len() <= 40 && query.chars().all(|c| c.is_ascii_hexdigit())
            {
                push_unique(find_commits_by_hash(path, query, limit, order_flag)?);
            }

            if query.contains('/') || query.contains('\\') || query.contains('.') {
                let normalized_path = query.replace('\\', "/");
                if let Ok(path_hits) =
                    run_git_log_query(path, limit, order_flag, &[], Some(&normalized_path))
                {
                    push_unique(path_hits);
                }
            }

            merged.sort_by_key(|a| std::cmp::Reverse(a.timestamp));
            if let Some(n) = limit {
                merged.truncate(n);
            }
            Ok(merged)
        }
    }
}

pub fn get_branches(path: &str) -> Result<Vec<Branch>, String> {
    if !is_git_repo(path) {
        return Err(format!("'{}' is not a Git repository", path));
    }

    let mut cmd = create_git_command(path);
    let args = [
        "branch",
        "-a",
        "--format=%(HEAD)%00%(refname:short)%00%(refname)%00%(objectname)",
    ];
    let output = cmd
        .args(args)
        .output()
        .map_err(|e| format!("Failed to execute git branch: {}", e))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut branches = Vec::new();

    for line in stdout.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }

        let parts: Vec<&str> = line.split('\x00').collect();
        if parts.len() < 4 {
            continue;
        }

        let is_current = parts[0].trim() == "*";
        let mut name = parts[1].trim().to_string();
        let full_ref = parts[2].trim();
        let target_hash = parts[3].trim().to_string();
        let is_remote = full_ref.starts_with("refs/remotes/");

        if is_remote && let Some(stripped) = full_ref.strip_prefix("refs/remotes/") {
            name = stripped.to_string();
        }

        branches.push(Branch {
            name,
            is_current,
            is_remote,
            target_hash,
        });
    }

    Ok(branches)
}

pub fn get_head_hash(path: &str) -> Result<String, String> {
    let output = create_git_command(path)
        .args(["rev-parse", "HEAD"])
        .output()
        .map_err(|e| format!("Failed to get HEAD hash: {}", e))?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).to_string())
    }
}

pub fn get_commits_with_graph(
    path: &str,
    limit: Option<usize>,
    order: Option<&str>,
    compact: Option<bool>,
    filter: Option<&CommitFilter>,
) -> Result<Vec<CommitWithGraph>, String> {
    let has_active_filter = filter.is_some_and(|f| !f.query.trim().is_empty());
    let mut commits = get_commits(path, limit, order, filter)?;

    if !has_active_filter
        && !commits.is_empty()
        && let Ok(summary) = get_repo_summary(path)
        && !summary.is_clean
        && let Ok(head_hash) = get_head_hash(path)
    {
        let uncommitted = Commit {
            hash: "uncommitted".to_string(),
            short_hash: "—".to_string(),
            parents: vec![head_hash],
            author_name: "—".to_string(),
            author_email: "".to_string(),
            timestamp: 0,
            summary: "Uncommitted changes".to_string(),
            body: "".to_string(),
            refs: vec![],
        };
        commits.insert(0, uncommitted);
    }

    Ok(crate::graph::compute_graph(
        commits,
        compact.unwrap_or(false),
    ))
}

pub fn find_commit_index(
    path: &str,
    target_hash: &str,
    order: Option<&str>,
) -> Result<Option<usize>, String> {
    if !is_git_repo(path) {
        return Err(format!("'{}' is not a Git repository", path));
    }

    let order_flag = match order {
        Some("topo") => "--topo-order",
        _ => "--date-order",
    };

    let output = create_git_command(path)
        .args(["log", "--all", order_flag, "--format=%H"])
        .output()
        .map_err(|e| format!("Failed to search commit index: {}", e))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    let target = target_hash.trim();
    if target.is_empty() {
        return Ok(None);
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    for (idx, line) in stdout.lines().enumerate() {
        let hash = line.trim();
        if hash == target || hash.starts_with(target) || target.starts_with(hash) {
            return Ok(Some(idx));
        }
    }

    Ok(None)
}

pub fn get_commit_files(
    path: &str,
    hash: &str,
    parent_hash: Option<&str>,
) -> Result<Vec<FileChange>, String> {
    if !is_git_repo(path) {
        return Err(format!("'{}' is not a Git repository", path));
    }

    if hash == "uncommitted" {
        return Ok(Vec::new());
    }

    let mut cmd = create_git_command(path);
    if let Some(parent) = parent_hash {
        cmd.args(["diff", "--name-status", "-M", parent, hash]);
    } else {
        cmd.args([
            "diff-tree",
            "-r",
            "--root",
            "--no-commit-id",
            "--name-status",
            "-M",
            hash,
        ]);
    }

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to get commit files: {}", e))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut files = Vec::new();

    for line in stdout.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }

        let parts: Vec<&str> = line.split('\t').collect();
        if parts.is_empty() {
            continue;
        }

        let raw_status = parts[0];
        let status_code = raw_status.chars().next().unwrap_or('M').to_string();

        let status = match status_code.as_str() {
            "A" => "A",
            "D" => "D",
            "R" => "R",
            _ => "M",
        }
        .to_string();

        if status == "R" && parts.len() >= 3 {
            files.push(FileChange {
                old_path: Some(parts[1].trim().to_string()),
                path: parts[2].trim().to_string(),
                status,
            });
        } else if parts.len() >= 2 {
            files.push(FileChange {
                old_path: None,
                path: parts[1].trim().to_string(),
                status,
            });
        }
    }

    Ok(files)
}

pub fn get_commit_file_diff(
    path: &str,
    hash: &str,
    parent_hash: Option<&str>,
    file_path: &str,
) -> Result<String, String> {
    if !is_git_repo(path) {
        return Err(format!("'{}' is not a Git repository", path));
    }

    if hash == "uncommitted" {
        return Ok(String::new());
    }

    let mut cmd = create_git_command(path);
    if let Some(parent) = parent_hash {
        cmd.args(["diff", "-U3", parent, hash, "--", file_path]);
    } else {
        cmd.args(["show", "-U3", "--format=", hash, "--", file_path]);
    }

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to get file diff: {}", e))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

// ---------------------------------------------------------
// Working Tree & Staging Operations
// ---------------------------------------------------------

pub fn get_working_tree_status(path: &str) -> Result<WorkingTreeStatus, String> {
    if !is_git_repo(path) {
        return Err(format!("'{}' is not a Git repository", path));
    }

    let output = create_git_command(path)
        .args(["status", "--porcelain=v1", "-uall"])
        .output()
        .map_err(|e| format!("Failed to get working tree status: {}", e))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut staged = Vec::new();
    let mut unstaged = Vec::new();

    for line in stdout.lines() {
        if line.len() < 3 {
            continue;
        }

        let bytes = line.as_bytes();
        let x = bytes[0] as char;
        let y = bytes[1] as char;
        let raw_path = line[3..].trim();

        let (file_path, old_path) = if let Some((old_p, new_p)) = raw_path.split_once(" -> ") {
            (new_p.to_string(), Some(old_p.to_string()))
        } else {
            (raw_path.to_string(), None)
        };

        // Untracked
        if x == '?' && y == '?' {
            unstaged.push(WorkingFile {
                path: file_path,
                status: "?".to_string(),
                is_staged: false,
                old_path: None,
            });
            continue;
        }

        // Unmerged / Conflicted files (DD, AU, UD, UA, DU, AA, UU)
        let is_unmerged = x == 'U' || y == 'U' || (x == 'A' && y == 'A') || (x == 'D' && y == 'D');
        if is_unmerged {
            unstaged.push(WorkingFile {
                path: file_path,
                status: "C".to_string(), // 'C' for Conflict
                is_staged: false,
                old_path: None,
            });
            continue;
        }

        // Staged part (X)
        if x != ' ' && x != '?' {
            staged.push(WorkingFile {
                path: file_path.clone(),
                status: x.to_string(),
                is_staged: true,
                old_path: old_path.clone(),
            });
        }

        // Unstaged part (Y)
        if y != ' ' && y != '?' {
            unstaged.push(WorkingFile {
                path: file_path,
                status: y.to_string(),
                is_staged: false,
                old_path,
            });
        }
    }

    Ok(WorkingTreeStatus { staged, unstaged })
}

pub fn get_working_file_diff(
    repo_path: &str,
    file_path: &str,
    is_staged: bool,
) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    // Check if the file on disk has unresolved merge conflict markers
    let full_path = resolve_repo_file_path(repo_path, file_path)?;
    if let Ok(content) = fs::read_to_string(&full_path)
        && content.contains("<<<<<<<")
        && content.contains("=======")
        && content.contains(">>>>>>>")
    {
        let lines: Vec<&str> = content.lines().collect();
        let mut diff = format!(
            "@@ -1,{} +1,{} @@ [CONFLICT MARKERS]\n",
            lines.len(),
            lines.len()
        );
        for line in lines {
            if line.starts_with("<<<<<<<")
                || line.starts_with("=======")
                || line.starts_with(">>>>>>>")
            {
                diff.push('!');
            } else {
                diff.push(' ');
            }
            diff.push_str(line);
            diff.push('\n');
        }
        return Ok(diff);
    }

    if is_staged {
        let output = create_git_command(repo_path)
            .args(["diff", "--cached", "-U3", "--", file_path])
            .output()
            .map_err(|e| format!("Failed to get staged diff: {}", e))?;

        if !output.status.success() {
            return Err(String::from_utf8_lossy(&output.stderr).to_string());
        }
        return Ok(String::from_utf8_lossy(&output.stdout).to_string());
    }

    // For unstaged: check if tracked
    let tracked_check = create_git_command(repo_path)
        .args(["ls-files", "--error-unmatch", "--", file_path])
        .output();

    let is_tracked = match tracked_check {
        Ok(out) => out.status.success(),
        Err(_) => false,
    };

    if is_tracked {
        let output = create_git_command(repo_path)
            .args(["diff", "-U3", "--", file_path])
            .output()
            .map_err(|e| format!("Failed to get unstaged diff: {}", e))?;

        if !output.status.success() {
            return Err(String::from_utf8_lossy(&output.stderr).to_string());
        }
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        // Untracked file: synthesize diff
        let full_path = resolve_repo_file_path(repo_path, file_path)?;
        match fs::read_to_string(&full_path) {
            Ok(content) => {
                let lines: Vec<&str> = content.lines().collect();
                let mut diff = format!("@@ -0,0 +1,{} @@\n", lines.len());
                for line in lines {
                    diff.push('+');
                    diff.push_str(line);
                    diff.push('\n');
                }
                Ok(diff)
            }
            Err(_) => Ok("New or binary file without text preview.".to_string()),
        }
    }
}

pub fn stage_file(repo_path: &str, file_path: &str) -> Result<(), String> {
    let output = create_git_command(repo_path)
        .args(["add", "--", file_path])
        .output()
        .map_err(|e| format!("Failed to stage file: {}", e))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }
    Ok(())
}

pub fn unstage_file(repo_path: &str, file_path: &str) -> Result<(), String> {
    let mut cmd = create_git_command(repo_path);
    cmd.args(["restore", "--staged", "--", file_path]);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to unstage file: {}", e))?;
    if !output.status.success() {
        let mut fallback = create_git_command(repo_path);
        fallback.args(["reset", "HEAD", "--", file_path]);
        let fb_output = fallback
            .output()
            .map_err(|e| format!("Failed to reset file: {}", e))?;
        if !fb_output.status.success() {
            return Err(String::from_utf8_lossy(&fb_output.stderr).to_string());
        }
    }
    Ok(())
}

pub fn stage_all(repo_path: &str) -> Result<(), String> {
    let output = create_git_command(repo_path)
        .args(["add", "-A"])
        .output()
        .map_err(|e| format!("Failed to stage all files: {}", e))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }
    Ok(())
}

pub fn unstage_all(repo_path: &str) -> Result<(), String> {
    let mut cmd = create_git_command(repo_path);
    cmd.args(["restore", "--staged", "."]);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to unstage all files: {}", e))?;
    if !output.status.success() {
        let mut fallback = create_git_command(repo_path);
        fallback.args(["reset", "HEAD"]);
        let fb_output = fallback
            .output()
            .map_err(|e| format!("Failed to reset HEAD: {}", e))?;
        if !fb_output.status.success() {
            return Err(String::from_utf8_lossy(&fb_output.stderr).to_string());
        }
    }
    Ok(())
}

pub fn stage_files(repo_path: &str, file_paths: Vec<String>) -> Result<(), String> {
    if file_paths.is_empty() {
        return Ok(());
    }
    let mut cmd = create_git_command(repo_path);
    cmd.args(["add", "--"]);
    for p in &file_paths {
        cmd.arg(p);
    }
    let output = cmd
        .output()
        .map_err(|e| format!("Failed to stage files: {}", e))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }
    Ok(())
}

pub fn unstage_files(repo_path: &str, file_paths: Vec<String>) -> Result<(), String> {
    if file_paths.is_empty() {
        return Ok(());
    }
    let mut cmd = create_git_command(repo_path);
    cmd.args(["restore", "--staged", "--"]);
    for p in &file_paths {
        cmd.arg(p);
    }
    let output = cmd
        .output()
        .map_err(|e| format!("Failed to unstage files: {}", e))?;
    if !output.status.success() {
        let mut fallback = create_git_command(repo_path);
        fallback.args(["reset", "HEAD", "--"]);
        for p in file_paths {
            fallback.arg(p);
        }
        let fb_output = fallback
            .output()
            .map_err(|e| format!("Failed to reset files: {}", e))?;
        if !fb_output.status.success() {
            return Err(String::from_utf8_lossy(&fb_output.stderr).to_string());
        }
    }
    Ok(())
}

pub fn discard_file_changes(repo_path: &str, file_path: &str) -> Result<(), String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let full_path = resolve_repo_file_path(repo_path, file_path)?;

    // Check if file exists in HEAD
    let in_head = create_git_command(repo_path)
        .args(["cat-file", "-e", &format!("HEAD:{}", file_path)])
        .output()
        .map(|out| out.status.success())
        .unwrap_or(false);

    if in_head {
        // First try to restore staged and worktree to HEAD
        let res = create_git_command(repo_path)
            .args(["checkout", "HEAD", "--", file_path])
            .output();

        if let Ok(out) = res
            && out.status.success()
        {
            return Ok(());
        }

        // Fallback: restore staged then restore worktree
        let _ = create_git_command(repo_path)
            .args(["restore", "--staged", "--", file_path])
            .output();

        let output = create_git_command(repo_path)
            .args(["restore", "--", file_path])
            .output()
            .map_err(|e| format!("Failed to restore file: {}", e))?;

        if !output.status.success() {
            return Err(String::from_utf8_lossy(&output.stderr).to_string());
        }
    } else {
        // Does not exist in HEAD (untracked or newly added staged file)
        let _ = create_git_command(repo_path)
            .args(["rm", "-f", "--cached", "--", file_path])
            .output();

        if full_path.is_file() {
            let _ = fs::remove_file(&full_path);
        } else if full_path.is_dir() {
            let _ = fs::remove_dir_all(&full_path);
        }
    }

    Ok(())
}

pub fn discard_files(repo_path: &str, file_paths: Vec<String>) -> Result<(), String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    for path in file_paths {
        discard_file_changes(repo_path, &path)?;
    }

    Ok(())
}

pub fn discard_all_changes(repo_path: &str) -> Result<(), String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    if is_repo_merging(repo_path) {
        let _ = abort_merge(repo_path);
    }

    let output_reset = create_git_command(repo_path)
        .args(["reset", "--hard", "HEAD"])
        .output()
        .map_err(|e| format!("Failed to reset repository: {}", e))?;

    if !output_reset.status.success() {
        return Err(String::from_utf8_lossy(&output_reset.stderr).to_string());
    }

    let _ = create_git_command(repo_path)
        .args(["clean", "-fd"])
        .output();

    Ok(())
}

pub fn commit_changes(repo_path: &str, message: &str, amend: bool) -> Result<String, String> {
    if message.trim().is_empty() {
        return Err("Commit message cannot be empty.".to_string());
    }

    let mut cmd = create_git_command(repo_path);
    cmd.arg("commit");

    if amend {
        cmd.arg("--amend");
    }

    cmd.args(["-m", message]);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to execute commit: {}", e))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

pub fn get_last_commit_message(repo_path: &str) -> Result<Option<String>, String> {
    let output = create_git_command(repo_path)
        .args(["log", "-1", "HEAD", "--format=%B"])
        .output()
        .map_err(|e| format!("Failed to read last commit message: {}", e))?;

    if !output.status.success() {
        return Ok(None);
    }

    let msg = String::from_utf8_lossy(&output.stdout)
        .trim_end_matches(&['\r', '\n'][..])
        .to_string();

    if msg.is_empty() {
        Ok(None)
    } else {
        Ok(Some(msg))
    }
}

// ---------------------------------------------------------
// Remote Operations
// ---------------------------------------------------------

pub fn get_remotes(repo_path: &str) -> Result<Vec<RemoteInfo>, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let mut cmd = create_git_command(repo_path);
    cmd.args(["remote", "-v"]);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to get remotes: {}", e))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut remotes_map = std::collections::BTreeMap::new();

    for line in stdout.lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() >= 2 {
            let name = parts[0].to_string();
            let url = parts[1].to_string();
            remotes_map.entry(name).or_insert(url);
        }
    }

    let remotes = remotes_map
        .into_iter()
        .map(|(name, url)| RemoteInfo {
            name,
            url: Some(url),
        })
        .collect();

    Ok(remotes)
}

pub fn get_ahead_behind(repo_path: &str) -> Result<AheadBehind, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    // Try against upstream
    let mut cmd = create_git_command(repo_path);
    cmd.args(["rev-list", "--left-right", "--count", "HEAD...@{upstream}"]);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to get ahead/behind count: {}", e))?;
    if output.status.success() {
        let stdout = String::from_utf8_lossy(&output.stdout);
        let counts: Vec<&str> = stdout.split_whitespace().collect();
        if counts.len() >= 2 {
            let ahead = counts[0].parse::<usize>().unwrap_or(0);
            let behind = counts[1].parse::<usize>().unwrap_or(0);
            return Ok(AheadBehind { ahead, behind });
        }
    }

    // Fallback: check if remote branch with same name exists (e.g. origin/<branch>)
    if let Ok(summary) = get_repo_summary(repo_path)
        && let Some(branch) = summary.current_branch
    {
        let target = format!("origin/{}", branch);
        let mut fallback_cmd = create_git_command(repo_path);
        fallback_cmd.args([
            "rev-list",
            "--left-right",
            "--count",
            &format!("HEAD...{}", target),
        ]);
        if let Ok(fb_output) = fallback_cmd.output()
            && fb_output.status.success()
        {
            let stdout = String::from_utf8_lossy(&fb_output.stdout);
            let counts: Vec<&str> = stdout.split_whitespace().collect();
            if counts.len() >= 2 {
                let ahead = counts[0].parse::<usize>().unwrap_or(0);
                let behind = counts[1].parse::<usize>().unwrap_or(0);
                return Ok(AheadBehind { ahead, behind });
            }
        }
    }

    Ok(AheadBehind {
        ahead: 0,
        behind: 0,
    })
}

pub fn fetch_remote(
    repo_path: &str,
    remote: Option<&str>,
    prune: bool,
    op_id: Option<&str>,
) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let mut cmd = create_git_command(repo_path);
    cmd.arg("fetch");

    if prune {
        cmd.arg("--prune");
    }

    match remote {
        Some(r) if !r.trim().is_empty() && r.trim() != "all" => {
            let remote_name = validate_git_arg(r, "Remote name")?;
            cmd.arg(remote_name);
        }
        _ => {
            cmd.arg("--all");
        }
    }

    let output = run_cancellable_git(cmd, op_id, "fetch")?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(if err.trim().is_empty() {
            String::from_utf8_lossy(&output.stdout).to_string()
        } else {
            err.to_string()
        });
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let combined = format!("{}\n{}", stdout.trim(), stderr.trim());
    Ok(combined.trim().to_string())
}

pub fn pull_changes(
    repo_path: &str,
    remote: &str,
    branch: &str,
    rebase: bool,
    op_id: Option<&str>,
) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let mut cmd = create_git_command(repo_path);
    cmd.arg("pull");

    if rebase {
        cmd.arg("--rebase");
    }

    if !remote.trim().is_empty() {
        cmd.arg(validate_git_arg(remote, "Remote name")?);
    }

    if !branch.trim().is_empty() {
        cmd.arg(validate_git_arg(branch, "Branch name")?);
    }

    let output = run_cancellable_git(cmd, op_id, "pull")?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let combined = match (stdout.trim().is_empty(), stderr.trim().is_empty()) {
        (false, false) => format!("{}\n{}", stderr.trim(), stdout.trim()),
        (true, false) => stderr.trim().to_string(),
        (false, true) => stdout.trim().to_string(),
        (true, true) => String::new(),
    };

    if !output.status.success() {
        return Err(if combined.is_empty() {
            "Pull failed.".to_string()
        } else {
            combined
        });
    }

    Ok(combined)
}

pub fn push_changes(
    repo_path: &str,
    remote: &str,
    branch: &str,
    force_with_lease: bool,
    set_upstream: bool,
    op_id: Option<&str>,
) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let mut cmd = create_git_command(repo_path);
    cmd.arg("push");

    if set_upstream {
        cmd.arg("-u");
    }

    if force_with_lease {
        cmd.arg("--force-with-lease");
    }

    if !remote.trim().is_empty() {
        cmd.arg(validate_git_arg(remote, "Remote name")?);
    }

    if !branch.trim().is_empty() {
        cmd.arg(validate_git_arg(branch, "Branch name")?);
    }

    let output = run_cancellable_git(cmd, op_id, "push")?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        let out = String::from_utf8_lossy(&output.stdout);
        let msg = if !err.trim().is_empty() {
            err.to_string()
        } else {
            out.to_string()
        };
        return Err(msg);
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let combined = format!("{}\n{}", stdout.trim(), stderr.trim());
    Ok(combined.trim().to_string())
}

pub fn add_remote(repo_path: &str, name: &str, url: &str) -> Result<(), String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let name = validate_git_arg(name, "Remote name")?;
    let url = validate_git_arg(url, "Remote URL")?;

    let mut cmd = create_git_command(repo_path);
    cmd.args(["remote", "add", "--", name, url]);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to add remote: {}", e))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(if err.trim().is_empty() {
            String::from_utf8_lossy(&output.stdout).to_string()
        } else {
            err.to_string()
        });
    }

    Ok(())
}

pub fn remove_remote(repo_path: &str, name: &str) -> Result<(), String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let name = validate_git_arg(name, "Remote name")?;
    let mut cmd = create_git_command(repo_path);
    cmd.args(["remote", "remove", name]);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to remove remote: {}", e))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(if err.trim().is_empty() {
            String::from_utf8_lossy(&output.stdout).to_string()
        } else {
            err.to_string()
        });
    }

    Ok(())
}

pub fn update_remote_url(repo_path: &str, name: &str, new_url: &str) -> Result<(), String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let name = validate_git_arg(name, "Remote name")?;
    let new_url = validate_git_arg(new_url, "Remote URL")?;
    let mut cmd = create_git_command(repo_path);
    cmd.args(["remote", "set-url", name, new_url]);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to update remote URL: {}", e))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(if err.trim().is_empty() {
            String::from_utf8_lossy(&output.stdout).to_string()
        } else {
            err.to_string()
        });
    }

    Ok(())
}

// ---------------------------------------------------------
// Branch Checkout & Management Operations
// ---------------------------------------------------------

pub fn checkout_branch(repo_path: &str, branch: &str) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let branch = validate_git_arg(branch, "Branch name")?;
    let mut cmd = create_git_command(repo_path);
    cmd.args(["checkout", branch]);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to checkout branch: {}", e))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        let out = String::from_utf8_lossy(&output.stdout);
        let msg = if !err.trim().is_empty() {
            err.to_string()
        } else {
            out.to_string()
        };
        return Err(msg);
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let combined = format!("{}\n{}", stdout.trim(), stderr.trim());
    Ok(combined.trim().to_string())
}

pub fn checkout_remote_branch(
    repo_path: &str,
    local_branch: &str,
    remote_branch: &str,
    track: bool,
) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let local_name = validate_git_arg(local_branch, "Local branch name")?;
    let remote_name = validate_git_arg(remote_branch, "Remote branch name")?;

    // Check if local branch already exists
    let check_cmd = create_git_command(repo_path)
        .args([
            "show-ref",
            "--verify",
            "--quiet",
            &format!("refs/heads/{}", local_name),
        ])
        .output();

    let local_exists = match check_cmd {
        Ok(out) => out.status.success(),
        Err(_) => false,
    };

    let mut cmd = create_git_command(repo_path);
    if local_exists {
        cmd.args(["checkout", local_name]);
    } else {
        if track {
            cmd.args(["checkout", "-b", local_name, "--track", remote_name]);
        } else {
            cmd.args(["checkout", "-b", local_name, remote_name]);
        }
    }

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to checkout remote branch: {}", e))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        let out = String::from_utf8_lossy(&output.stdout);
        let msg = if !err.trim().is_empty() {
            err.to_string()
        } else {
            out.to_string()
        };
        return Err(msg);
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let combined = format!("{}\n{}", stdout.trim(), stderr.trim());
    Ok(combined.trim().to_string())
}

pub fn create_branch(
    repo_path: &str,
    name: &str,
    target_hash: Option<&str>,
    checkout: bool,
) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let name = validate_git_arg(name, "Branch name")?;

    let mut cmd = create_git_command(repo_path);
    if checkout {
        cmd.args(["checkout", "-b", name]);
        if let Some(hash) = target_hash
            && !hash.trim().is_empty()
            && hash != "uncommitted"
        {
            cmd.arg(validate_git_arg(hash, "Target commit")?);
        }
    } else {
        cmd.args(["branch", name]);
        if let Some(hash) = target_hash
            && !hash.trim().is_empty()
            && hash != "uncommitted"
        {
            cmd.arg(validate_git_arg(hash, "Target commit")?);
        }
    }

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to create branch: {}", e))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        let out = String::from_utf8_lossy(&output.stdout);
        let msg = if !err.trim().is_empty() {
            err.to_string()
        } else {
            out.to_string()
        };
        return Err(msg);
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let combined = format!("{}\n{}", stdout.trim(), stderr.trim());
    Ok(combined.trim().to_string())
}

pub fn delete_branch(repo_path: &str, name: &str, force: bool) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let name = validate_git_arg(name, "Branch name")?;
    let mut cmd = create_git_command(repo_path);
    cmd.arg("branch");
    if force {
        cmd.arg("-D");
    } else {
        cmd.arg("-d");
    }
    cmd.arg(name);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to delete branch: {}", e))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        let out = String::from_utf8_lossy(&output.stdout);
        let msg = if !err.trim().is_empty() {
            err.to_string()
        } else {
            out.to_string()
        };
        return Err(msg);
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let combined = format!("{}\n{}", stdout.trim(), stderr.trim());
    Ok(combined.trim().to_string())
}

pub fn delete_remote_branch(repo_path: &str, remote: &str, branch: &str) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let remote = validate_git_arg(remote, "Remote name")?;
    let branch = validate_git_arg(branch, "Branch name")?;
    let mut cmd = create_git_command(repo_path);
    cmd.args(["push", remote, "--delete", branch]);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to delete remote branch: {}", e))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        let out = String::from_utf8_lossy(&output.stdout);
        let msg = if !err.trim().is_empty() {
            err.to_string()
        } else {
            out.to_string()
        };
        return Err(msg);
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let combined = format!("{}\n{}", stdout.trim(), stderr.trim());
    Ok(combined.trim().to_string())
}

// ---------------------------------------------------------
// Merge Operations
// ---------------------------------------------------------

pub fn is_repo_merging(repo_path: &str) -> bool {
    let git_dir_output = create_git_command(repo_path)
        .args(["rev-parse", "--git-dir"])
        .output();

    if let Ok(out) = git_dir_output
        && out.status.success()
    {
        let git_dir = String::from_utf8_lossy(&out.stdout).trim().to_string();
        let p = Path::new(repo_path);
        let merge_head = if Path::new(&git_dir).is_absolute() {
            PathBuf::from(git_dir).join("MERGE_HEAD")
        } else {
            p.join(git_dir).join("MERGE_HEAD")
        };
        return merge_head.exists();
    }

    Path::new(repo_path)
        .join(".git")
        .join("MERGE_HEAD")
        .exists()
}

pub fn get_merge_message(repo_path: &str) -> Option<String> {
    let git_dir_output = create_git_command(repo_path)
        .args(["rev-parse", "--git-dir"])
        .output();

    let git_dir = if let Ok(out) = git_dir_output {
        if out.status.success() {
            String::from_utf8_lossy(&out.stdout).trim().to_string()
        } else {
            ".git".to_string()
        }
    } else {
        ".git".to_string()
    };

    let p = Path::new(repo_path);
    let merge_msg = if Path::new(&git_dir).is_absolute() {
        PathBuf::from(git_dir).join("MERGE_MSG")
    } else {
        p.join(git_dir).join("MERGE_MSG")
    };

    if let Ok(content) = fs::read_to_string(merge_msg) {
        let trimmed = content.trim().to_string();
        if !trimmed.is_empty() {
            return Some(trimmed);
        }
    }
    None
}

pub fn merge_branch(
    repo_path: &str,
    branch: &str,
    no_ff: bool,
    squash: bool,
    message: Option<&str>,
) -> Result<MergeResult, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let mut cmd = create_git_command(repo_path);
    cmd.arg("merge");

    if squash {
        cmd.arg("--squash");
    } else if no_ff {
        cmd.arg("--no-ff");
    }

    if let Some(msg) = message
        && !msg.trim().is_empty()
    {
        cmd.args(["-m", msg.trim()]);
    }

    let branch = validate_git_arg(branch, "Branch name")?;
    cmd.arg(branch);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to execute git merge: {}", e))?;
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    let combined = format!("{}\n{}", stdout.trim(), stderr.trim())
        .trim()
        .to_string();

    let merging = is_repo_merging(repo_path);

    if !output.status.success() || merging {
        let mut conflicts = Vec::new();
        for line in combined.lines() {
            if line.contains("CONFLICT (content): Merge conflict in ") {
                let file = line
                    .replace("CONFLICT (content): Merge conflict in ", "")
                    .trim()
                    .to_string();
                conflicts.push(file);
            } else if let Some(idx) = line.find("Merge conflict in ") {
                let file = line[idx + "Merge conflict in ".len()..].trim().to_string();
                conflicts.push(file);
            }
        }

        // Also check git diff --name-only --diff-filter=U to ensure all conflict files are captured
        if let Ok(unmerged_output) = create_git_command(repo_path)
            .args(["diff", "--name-only", "--diff-filter=U"])
            .output()
            && unmerged_output.status.success()
        {
            let unmerged_stdout = String::from_utf8_lossy(&unmerged_output.stdout);
            for line in unmerged_stdout.lines() {
                let f = line.trim().to_string();
                if !f.is_empty() && !conflicts.contains(&f) {
                    conflicts.push(f);
                }
            }
        }

        if !conflicts.is_empty() || merging {
            return Ok(MergeResult {
                status: "conflict".to_string(),
                message: combined,
                conflicts,
            });
        }

        return Err(if !stderr.trim().is_empty() {
            stderr
        } else {
            stdout
        });
    }

    if stdout.contains("Already up to date") || stdout.contains("Already up-to-date") {
        return Ok(MergeResult {
            status: "already_up_to_date".to_string(),
            message: combined,
            conflicts: vec![],
        });
    }

    Ok(MergeResult {
        status: "success".to_string(),
        message: combined,
        conflicts: vec![],
    })
}

pub fn abort_merge(repo_path: &str) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let mut cmd = create_git_command(repo_path);
    cmd.args(["merge", "--abort"]);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to abort merge: {}", e))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(if !err.trim().is_empty() {
            err.to_string()
        } else {
            "Failed to abort merge".to_string()
        });
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    Ok(stdout.trim().to_string())
}

// ---------------------------------------------------------
// Stash Operations
// ---------------------------------------------------------

pub fn get_stashes(repo_path: &str) -> Result<Vec<StashEntry>, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let output = create_git_command(repo_path)
        .args(["stash", "list", "--format=%H%x00%gd%x00%at%x00%s"])
        .output()
        .map_err(|e| format!("Failed to list stashes: {}", e))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut stashes = Vec::new();

    for line in stdout.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let parts: Vec<&str> = line.split('\x00').collect();
        if parts.len() < 4 {
            continue;
        }

        let hash = parts[0].trim().to_string();
        let reference = parts[1].trim().to_string();
        let timestamp = parts[2].trim().parse::<i64>().unwrap_or(0);
        let raw_subject = parts[3].trim();

        let index = reference
            .strip_prefix("stash@{")
            .and_then(|s| s.strip_suffix('}'))
            .and_then(|s| s.parse::<usize>().ok())
            .unwrap_or(stashes.len());

        let (branch, message) = if let Some((prefix, rest)) = raw_subject.split_once(": ") {
            let b = prefix
                .strip_prefix("WIP on ")
                .or_else(|| prefix.strip_prefix("On "))
                .unwrap_or(prefix)
                .trim()
                .to_string();
            (b, rest.trim().to_string())
        } else {
            ("".to_string(), raw_subject.to_string())
        };

        stashes.push(StashEntry {
            index,
            reference,
            branch,
            message,
            hash,
            timestamp,
        });
    }

    Ok(stashes)
}

pub fn stash_save(
    repo_path: &str,
    message: Option<&str>,
    include_untracked: bool,
    keep_index: bool,
) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let mut cmd = create_git_command(repo_path);
    cmd.args(["stash", "push"]);

    if include_untracked {
        cmd.arg("-u");
    }
    if keep_index {
        cmd.arg("--keep-index");
    }
    if let Some(msg) = message
        && !msg.trim().is_empty()
    {
        cmd.args(["-m", msg.trim()]);
    }

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to save stash: {}", e))?;
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();

    if !output.status.success() {
        return Err(if !stderr.trim().is_empty() {
            stderr
        } else {
            stdout
        });
    }

    if stdout.contains("No local changes to save") {
        return Err("No local changes to save.".to_string());
    }

    Ok(stdout.trim().to_string())
}

pub fn stash_apply(repo_path: &str, reference: &str) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let output = create_git_command(repo_path)
        .args(["stash", "apply", reference.trim()])
        .output()
        .map_err(|e| format!("Failed to apply stash: {}", e))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        let out = String::from_utf8_lossy(&output.stdout);
        return Err(if !err.trim().is_empty() {
            err.to_string()
        } else {
            out.to_string()
        });
    }

    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

pub fn stash_pop(repo_path: &str, reference: &str) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let output = create_git_command(repo_path)
        .args(["stash", "pop", reference.trim()])
        .output()
        .map_err(|e| format!("Failed to pop stash: {}", e))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        let out = String::from_utf8_lossy(&output.stdout);
        return Err(if !err.trim().is_empty() {
            err.to_string()
        } else {
            out.to_string()
        });
    }

    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

pub fn stash_drop(repo_path: &str, reference: &str) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let output = create_git_command(repo_path)
        .args(["stash", "drop", reference.trim()])
        .output()
        .map_err(|e| format!("Failed to drop stash: {}", e))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        let out = String::from_utf8_lossy(&output.stdout);
        return Err(if !err.trim().is_empty() {
            err.to_string()
        } else {
            out.to_string()
        });
    }

    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

pub fn get_stash_files(repo_path: &str, reference: &str) -> Result<Vec<FileChange>, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let mut output = create_git_command(repo_path)
        .args([
            "stash",
            "show",
            "--name-status",
            "--include-untracked",
            reference.trim(),
        ])
        .output()
        .map_err(|e| format!("Failed to get stash files: {}", e))?;

    if !output.status.success() {
        output = create_git_command(repo_path)
            .args(["stash", "show", "--name-status", reference.trim()])
            .output()
            .map_err(|e| format!("Failed to get stash files: {}", e))?;
    }

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut files = Vec::new();

    for line in stdout.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let parts: Vec<&str> = line.split('\t').collect();
        if parts.is_empty() {
            continue;
        }
        let raw_status = parts[0];
        let status = raw_status.chars().next().unwrap_or('M').to_string();

        if status == "R" || status == "C" {
            if parts.len() >= 3 {
                files.push(FileChange {
                    path: parts[2].to_string(),
                    status,
                    old_path: Some(parts[1].to_string()),
                });
            }
        } else if parts.len() >= 2 {
            files.push(FileChange {
                path: parts[1].to_string(),
                status,
                old_path: None,
            });
        }
    }

    Ok(files)
}

pub fn get_stash_file_diff(
    repo_path: &str,
    reference: &str,
    file_path: &str,
) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let mut output = create_git_command(repo_path)
        .args([
            "stash",
            "show",
            "-p",
            "--include-untracked",
            "-U3",
            reference.trim(),
            "--",
            file_path,
        ])
        .output()
        .map_err(|e| format!("Failed to get stash file diff: {}", e))?;

    if !output.status.success() {
        output = create_git_command(repo_path)
            .args([
                "stash",
                "show",
                "-p",
                "-U3",
                reference.trim(),
                "--",
                file_path,
            ])
            .output()
            .map_err(|e| format!("Failed to get stash file diff: {}", e))?;
    }

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

// ---------------------------------------------------------
// Tag Operations
// ---------------------------------------------------------

pub fn get_tags(repo_path: &str) -> Result<Vec<TagInfo>, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let output = create_git_command(repo_path)
        .args([
            "for-each-ref",
            "--sort=-creatordate",
            "--format=%(refname:short)%00%(objecttype)%00%(*objectname)%00%(objectname)%00%(subject)%00%(taggername)%00%(creatordate:unix)",
            "refs/tags",
        ])
        .output()
        .map_err(|e| format!("Failed to list tags: {}", e))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut tags = Vec::new();

    for line in stdout.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let parts: Vec<&str> = line.split('\x00').collect();
        if parts.len() < 7 {
            continue;
        }

        let name = parts[0].trim().to_string();
        let object_type = parts[1].trim();
        let deref_hash = parts[2].trim();
        let obj_hash = parts[3].trim();
        let subject = parts[4].trim();
        let tagger = parts[5].trim().to_string();
        let timestamp = parts[6].trim().parse::<i64>().unwrap_or(0);

        let is_annotated = object_type == "tag";
        let target_hash = if !deref_hash.is_empty() {
            deref_hash.to_string()
        } else {
            obj_hash.to_string()
        };
        let message = if is_annotated {
            subject.to_string()
        } else {
            String::new()
        };

        tags.push(TagInfo {
            name,
            target_hash,
            message,
            is_annotated,
            tagger,
            timestamp,
        });
    }

    Ok(tags)
}

pub fn create_tag(
    repo_path: &str,
    name: &str,
    target: Option<&str>,
    message: Option<&str>,
) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let tag_name = validate_git_arg(name, "Tag name")?;

    let mut args: Vec<String> = vec!["tag".to_string()];
    if let Some(msg) = message {
        let trimmed_msg = msg.trim();
        if !trimmed_msg.is_empty() {
            args.push("-a".to_string());
            args.push(tag_name.to_string());
            args.push("-m".to_string());
            args.push(trimmed_msg.to_string());
        } else {
            args.push(tag_name.to_string());
        }
    } else {
        args.push(tag_name.to_string());
    }

    if let Some(t) = target {
        let trimmed_target = t.trim();
        if !trimmed_target.is_empty() {
            validate_git_arg(trimmed_target, "Tag target")?;
            args.push(trimmed_target.to_string());
        }
    }

    let output = create_git_command(repo_path)
        .args(&args)
        .output()
        .map_err(|e| format!("Failed to create tag: {}", e))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if !err.is_empty() {
            err
        } else {
            "Failed to create tag.".to_string()
        });
    }

    Ok(format!("Created tag '{}'", tag_name))
}

pub fn delete_tag(repo_path: &str, name: &str) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let tag_name = validate_git_arg(name, "Tag name")?;
    let output = create_git_command(repo_path)
        .args(["tag", "-d", tag_name])
        .output()
        .map_err(|e| format!("Failed to delete tag: {}", e))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if !err.is_empty() {
            err
        } else {
            "Failed to delete tag.".to_string()
        });
    }

    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

pub fn delete_remote_tag(repo_path: &str, remote: &str, name: &str) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let remote_name = validate_git_arg(remote, "Remote name")?;
    let tag_name = validate_git_arg(name, "Tag name")?;
    let ref_spec = format!("refs/tags/{}", tag_name);
    let output = create_git_command(repo_path)
        .args(["push", remote_name, "--delete", &ref_spec])
        .output()
        .map_err(|e| format!("Failed to delete remote tag: {}", e))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if !err.is_empty() {
            err
        } else {
            "Failed to delete remote tag.".to_string()
        });
    }

    Ok(format!(
        "Deleted remote tag '{}' from '{}'",
        name.trim(),
        remote.trim()
    ))
}

pub fn push_tag(repo_path: &str, remote: &str, name: Option<&str>) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let remote_name = validate_git_arg(remote, "Remote name")?;
    let mut args = vec!["push".to_string(), remote_name.to_string()];
    if let Some(tag_name) = name {
        let trimmed = tag_name.trim();
        if !trimmed.is_empty() {
            let valid_tag = validate_git_arg(trimmed, "Tag name")?;
            args.push(format!("refs/tags/{}", valid_tag));
        } else {
            args.push("--tags".to_string());
        }
    } else {
        args.push("--tags".to_string());
    }

    let output = create_git_command(repo_path)
        .args(&args)
        .output()
        .map_err(|e| format!("Failed to push tag(s): {}", e))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if !err.is_empty() {
            err
        } else {
            "Failed to push tag(s).".to_string()
        });
    }

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let combined = format!("{}\n{}", stdout, stderr).trim().to_string();
    Ok(if combined.is_empty() {
        "Tags pushed successfully".to_string()
    } else {
        combined
    })
}

pub fn check_remote_tag(repo_path: &str, remote: &str, name: &str) -> Result<bool, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let remote_name = validate_git_arg(remote, "Remote name")?;
    let tag_name = validate_git_arg(name, "Tag name")?;
    let ref_spec = format!("refs/tags/{}", tag_name);
    let output = create_git_command(repo_path)
        .args(["ls-remote", "--tags", remote_name, &ref_spec])
        .output()
        .map_err(|e| format!("Failed to check remote tag: {}", e))?;

    if !output.status.success() {
        return Ok(false);
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    Ok(!stdout.trim().is_empty())
}

// ---------------------------------------------------------
// Commit Context Actions (Checkout, Cherry-pick, Revert, Reset)
// ---------------------------------------------------------

pub fn checkout_commit(repo_path: &str, hash: &str) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let commit_hash = validate_git_arg(hash, "Commit hash")?;
    let output = create_git_command(repo_path)
        .args(["checkout", commit_hash])
        .output()
        .map_err(|e| format!("Failed to checkout commit: {}", e))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if !err.is_empty() {
            err
        } else {
            "Failed to checkout commit.".to_string()
        });
    }

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let combined = format!("{}\n{}", stdout, stderr).trim().to_string();
    Ok(if combined.is_empty() {
        format!("Checked out commit '{}'", hash.trim())
    } else {
        combined
    })
}

fn collect_unmerged_conflicts(repo_path: &str) -> Vec<String> {
    let mut conflicts = Vec::new();
    if let Ok(unmerged_output) = create_git_command(repo_path)
        .args(["diff", "--name-only", "--diff-filter=U"])
        .output()
        && unmerged_output.status.success()
    {
        let unmerged_stdout = String::from_utf8_lossy(&unmerged_output.stdout);
        for line in unmerged_stdout.lines() {
            let f = line.trim().to_string();
            if !f.is_empty() && !conflicts.contains(&f) {
                conflicts.push(f);
            }
        }
    }
    conflicts
}

pub fn cherry_pick_commit(repo_path: &str, hash: &str) -> Result<MergeResult, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let commit_hash = validate_git_arg(hash, "Commit hash")?;
    let output = create_git_command(repo_path)
        .args(["cherry-pick", commit_hash])
        .output()
        .map_err(|e| format!("Failed to cherry-pick commit: {}", e))?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let combined = format!("{}\n{}", stdout, stderr).trim().to_string();

    if !output.status.success() {
        let conflicts = collect_unmerged_conflicts(repo_path);
        let in_progress = Path::new(repo_path).join(".git/CHERRY_PICK_HEAD").exists();
        if !conflicts.is_empty() || in_progress {
            return Ok(MergeResult {
                status: "conflict".to_string(),
                message: combined,
                conflicts,
            });
        }
        return Err(if !stderr.is_empty() { stderr } else { stdout });
    }

    Ok(MergeResult {
        status: "success".to_string(),
        message: combined,
        conflicts: vec![],
    })
}

pub fn revert_commit(repo_path: &str, hash: &str) -> Result<MergeResult, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let commit_hash = validate_git_arg(hash, "Commit hash")?;
    let output = create_git_command(repo_path)
        .args(["revert", "--no-edit", commit_hash])
        .output()
        .map_err(|e| format!("Failed to revert commit: {}", e))?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let combined = format!("{}\n{}", stdout, stderr).trim().to_string();

    if !output.status.success() {
        let conflicts = collect_unmerged_conflicts(repo_path);
        let in_progress = Path::new(repo_path).join(".git/REVERT_HEAD").exists();
        if !conflicts.is_empty() || in_progress {
            return Ok(MergeResult {
                status: "conflict".to_string(),
                message: combined,
                conflicts,
            });
        }
        return Err(if !stderr.is_empty() { stderr } else { stdout });
    }

    Ok(MergeResult {
        status: "success".to_string(),
        message: combined,
        conflicts: vec![],
    })
}

pub fn reset_to_commit(repo_path: &str, hash: &str, mode: &str) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let flag = match mode.trim().to_lowercase().as_str() {
        "soft" => "--soft",
        "mixed" => "--mixed",
        "hard" => "--hard",
        other => return Err(format!("Invalid reset mode: '{}'", other)),
    };

    let commit_hash = validate_git_arg(hash, "Commit hash")?;
    let output = create_git_command(repo_path)
        .args(["reset", flag, commit_hash])
        .output()
        .map_err(|e| format!("Failed to reset to commit: {}", e))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if !err.is_empty() {
            err
        } else {
            "Failed to reset to commit.".to_string()
        });
    }

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let combined = format!("{}\n{}", stdout, stderr).trim().to_string();
    Ok(if combined.is_empty() {
        format!("Reset ({}) to '{}'", mode, hash.trim())
    } else {
        combined
    })
}

// ---------------------------------------------------------
// Hunk Staging / Discarding & Conflict Resolution
// ---------------------------------------------------------

pub fn apply_hunk_patch(
    repo_path: &str,
    patch: &str,
    cached: bool,
    reverse: bool,
) -> Result<(), String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let mut args = vec!["apply", "--whitespace=nowarn"];
    if cached {
        args.push("--cached");
    }
    if reverse {
        args.push("--reverse");
    }
    args.push("-");

    let mut cmd = create_git_command(repo_path);
    cmd.args(&args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn git apply: {}", e))?;

    let normalized = if patch.ends_with('\n') {
        patch.to_string()
    } else {
        format!("{}\n", patch)
    };

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(normalized.as_bytes())
            .map_err(|e| format!("Failed to write patch to git apply: {}", e))?;
    }

    let output = child
        .wait_with_output()
        .map_err(|e| format!("Failed to wait for git apply: {}", e))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if !err.is_empty() {
            err
        } else {
            "Failed to apply hunk patch.".to_string()
        });
    }

    Ok(())
}

pub fn resolve_conflict(
    repo_path: &str,
    file_path: &str,
    strategy: &str,
) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let file = file_path.trim();
    match strategy.trim() {
        "ours" | "theirs" => {
            let flag = if strategy.trim() == "ours" {
                "--ours"
            } else {
                "--theirs"
            };
            let checkout_out = create_git_command(repo_path)
                .args(["checkout", flag, "--", file])
                .output()
                .map_err(|e| format!("Failed to resolve conflict ({}): {}", strategy, e))?;

            if !checkout_out.status.success() {
                let err = String::from_utf8_lossy(&checkout_out.stderr)
                    .trim()
                    .to_string();
                return Err(if !err.is_empty() {
                    err
                } else {
                    format!("Failed to checkout {} version.", strategy)
                });
            }

            let add_out = create_git_command(repo_path)
                .args(["add", "--", file])
                .output()
                .map_err(|e| format!("Failed to stage resolved file: {}", e))?;

            if !add_out.status.success() {
                let err = String::from_utf8_lossy(&add_out.stderr).trim().to_string();
                return Err(if !err.is_empty() {
                    err
                } else {
                    "Failed to stage resolved file.".to_string()
                });
            }

            Ok(format!("Resolved '{}' using {}", file, strategy))
        }
        "mark_resolved" => {
            let add_out = create_git_command(repo_path)
                .args(["add", "--", file])
                .output()
                .map_err(|e| format!("Failed to mark file as resolved: {}", e))?;

            if !add_out.status.success() {
                let err = String::from_utf8_lossy(&add_out.stderr).trim().to_string();
                return Err(if !err.is_empty() {
                    err
                } else {
                    "Failed to stage resolved file.".to_string()
                });
            }

            Ok(format!("Marked '{}' as resolved", file))
        }
        other => Err(format!("Invalid conflict resolution strategy: '{}'", other)),
    }
}

/// Splits a user-configured command string into program + arguments, supporting
/// single and double quotes without invoking a system shell.
fn parse_command_tokens(raw: &str) -> Result<Vec<String>, String> {
    if raw.contains('\0') {
        return Err("External editor command contains invalid NUL character.".to_string());
    }

    let mut tokens = Vec::new();
    let mut current = String::new();
    let mut in_single = false;
    let mut in_double = false;
    let mut token_started = false;

    for ch in raw.chars() {
        if in_single {
            if ch == '\'' {
                in_single = false;
            } else {
                current.push(ch);
            }
        } else if in_double {
            if ch == '"' {
                in_double = false;
            } else {
                current.push(ch);
            }
        } else {
            match ch {
                '\'' => {
                    in_single = true;
                    token_started = true;
                }
                '"' => {
                    in_double = true;
                    token_started = true;
                }
                c if c.is_whitespace() => {
                    if token_started {
                        tokens.push(std::mem::take(&mut current));
                        token_started = false;
                    }
                }
                c => {
                    current.push(c);
                    token_started = true;
                }
            }
        }
    }

    if in_single || in_double {
        return Err("Unclosed quote in external editor command.".to_string());
    }
    if token_started {
        tokens.push(current);
    }

    if tokens.is_empty() {
        return Err("External editor command cannot be empty.".to_string());
    }

    Ok(tokens)
}

fn get_effective_git_config_value(repo_path: &str, key: &str) -> Option<String> {
    let output = create_git_command(repo_path)
        .args(["config", "--get", key])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let val = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if val.is_empty() { None } else { Some(val) }
}

pub fn open_conflict_in_external_tool(
    repo_path: &str,
    file_path: &str,
    fallback_editor_cmd: Option<&str>,
) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let file = file_path.trim();
    let full_path = resolve_repo_file_path(repo_path, file)?;

    // 1. Prefer Git's configured merge.tool if present
    if let Some(merge_tool) = get_effective_git_config_value(repo_path, "merge.tool") {
        let output = create_git_command(repo_path)
            .args(["mergetool", "--no-prompt", "--", file])
            .output()
            .map_err(|e| format!("Failed to launch git mergetool ({}): {}", merge_tool, e))?;

        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
            let out = String::from_utf8_lossy(&output.stdout).trim().to_string();
            let detail = if !err.is_empty() { err } else { out };
            if !detail.is_empty() {
                return Err(format!("git mergetool ({}) failed: {}", merge_tool, detail));
            }
        }

        return Ok(format!(
            "Finished git mergetool ({}) for '{}'",
            merge_tool, file
        ));
    }

    // 2. Fallback to external editor configured in Application Settings
    let fallback = fallback_editor_cmd
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            "No Git merge.tool is configured and no fallback external editor is set. Configure 'merge.tool' in Git or set an External Merge Tool / Editor command in Application Settings."
                .to_string()
        })?;

    let tokens = parse_command_tokens(fallback)?;
    let program = &tokens[0];
    let extra_args = &tokens[1..];

    let spawn_editor = |bin: &str| {
        let mut cmd = Command::new(bin);
        cmd.current_dir(repo_path).args(extra_args).arg(&full_path);
        #[cfg(windows)]
        if bin.to_lowercase().ends_with(".cmd") || bin.to_lowercase().ends_with(".bat") {
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        cmd.output()
    };

    let output = match spawn_editor(program) {
        Ok(out) => out,
        Err(first_err) if first_err.kind() == std::io::ErrorKind::NotFound => {
            #[cfg(windows)]
            {
                let has_ext_or_sep =
                    program.contains('.') || program.contains('\\') || program.contains('/');
                if !has_ext_or_sep {
                    let cmd_bin = format!("{}.cmd", program);
                    if let Ok(out) = spawn_editor(&cmd_bin) {
                        out
                    } else {
                        let exe_bin = format!("{}.exe", program);
                        spawn_editor(&exe_bin).map_err(|_| {
                            format!(
                                "Could not find external editor '{}'. Make sure it is in your PATH or provide its full path in Application Settings.",
                                program
                            )
                        })?
                    }
                } else {
                    return Err(format!(
                        "Could not find external editor '{}'. Verify the path in Application Settings.",
                        program
                    ));
                }
            }
            #[cfg(not(windows))]
            {
                return Err(format!(
                    "Could not find external editor '{}': {}",
                    program, first_err
                ));
            }
        }
        Err(err) => {
            return Err(format!(
                "Failed to launch external editor '{}': {}",
                program, err
            ));
        }
    };

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        if !err.is_empty() {
            return Err(format!(
                "External editor '{}' exited with error: {}",
                program, err
            ));
        }
    }

    Ok(format!(
        "Closed external editor '{}' for '{}'",
        program, file
    ))
}

// ---------------------------------------------------------
// Workflow Operations (GitHub Flow & Git Flow)
// ---------------------------------------------------------

fn get_git_config_value(repo_path: &str, key: &str) -> Option<String> {
    let output = create_git_command(repo_path)
        .args(["config", "--local", "--get", key])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let val = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if val.is_empty() { None } else { Some(val) }
}

fn set_git_config_value(repo_path: &str, key: &str, value: &str) -> Result<(), String> {
    let output = create_git_command(repo_path)
        .args(["config", "--local", key, value])
        .output()
        .map_err(|e| format!("Failed to set git config '{}': {}", key, e))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if !err.is_empty() {
            err
        } else {
            format!("Failed to set git config '{}'", key)
        });
    }
    Ok(())
}

fn local_branch_exists(repo_path: &str, branch: &str) -> bool {
    create_git_command(repo_path)
        .args([
            "show-ref",
            "--verify",
            "--quiet",
            &format!("refs/heads/{}", branch.trim()),
        ])
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

pub fn get_workflow_config(repo_path: &str) -> Result<WorkflowConfig, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let explicit_mode = get_git_config_value(repo_path, "easygit.workflow.mode");
    let cfg_master = get_git_config_value(repo_path, "gitflow.branch.master");
    let cfg_develop = get_git_config_value(repo_path, "gitflow.branch.develop");

    let initialized = explicit_mode.is_some() || (cfg_master.is_some() && cfg_develop.is_some());

    let mode = if let Some(m) = explicit_mode {
        m
    } else if cfg_develop.is_some() {
        "gitflow".to_string()
    } else {
        "githubflow".to_string()
    };

    let default_main = if local_branch_exists(repo_path, "main") {
        "main".to_string()
    } else if local_branch_exists(repo_path, "master") {
        "master".to_string()
    } else {
        "main".to_string()
    };

    let main_branch = cfg_master.unwrap_or(default_main);
    let develop_branch = cfg_develop.unwrap_or_else(|| "develop".to_string());
    let feature_prefix = get_git_config_value(repo_path, "gitflow.prefix.feature")
        .unwrap_or_else(|| "feature/".to_string());
    let release_prefix =
        get_git_config_value(repo_path, "gitflow.prefix.release").unwrap_or_else(|| {
            if mode == "githubflow" {
                "fix/".to_string()
            } else {
                "release/".to_string()
            }
        });
    let hotfix_prefix = get_git_config_value(repo_path, "gitflow.prefix.hotfix")
        .unwrap_or_else(|| "hotfix/".to_string());
    let version_tag_prefix =
        get_git_config_value(repo_path, "gitflow.prefix.versiontag").unwrap_or_default();

    Ok(WorkflowConfig {
        initialized,
        mode,
        main_branch,
        develop_branch,
        feature_prefix,
        release_prefix,
        hotfix_prefix,
        version_tag_prefix,
    })
}

pub fn init_workflow(repo_path: &str, config: WorkflowConfig) -> Result<WorkflowConfig, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let mode = if config.mode.trim() == "gitflow" {
        "gitflow"
    } else {
        "githubflow"
    };
    let main_branch = config.main_branch.trim();
    let develop_branch = config.develop_branch.trim();

    if main_branch.is_empty() {
        return Err("Main branch name cannot be empty.".to_string());
    }
    if mode == "gitflow" && develop_branch.is_empty() {
        return Err("Develop branch name cannot be empty in Git Flow mode.".to_string());
    }

    set_git_config_value(repo_path, "easygit.workflow.mode", mode)?;
    set_git_config_value(repo_path, "gitflow.branch.master", main_branch)?;
    if mode == "gitflow" {
        set_git_config_value(repo_path, "gitflow.branch.develop", develop_branch)?;
    }
    set_git_config_value(
        repo_path,
        "gitflow.prefix.feature",
        config.feature_prefix.trim(),
    )?;
    set_git_config_value(
        repo_path,
        "gitflow.prefix.release",
        config.release_prefix.trim(),
    )?;
    set_git_config_value(
        repo_path,
        "gitflow.prefix.hotfix",
        config.hotfix_prefix.trim(),
    )?;
    set_git_config_value(
        repo_path,
        "gitflow.prefix.versiontag",
        config.version_tag_prefix.trim(),
    )?;

    // Ensure main branch exists if HEAD exists
    if !local_branch_exists(repo_path, main_branch) && get_head_hash(repo_path).is_ok() {
        let out = create_git_command(repo_path)
            .args(["branch", main_branch])
            .output()
            .map_err(|e| format!("Failed to create '{}' branch: {}", main_branch, e))?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
        }
    }

    // Ensure develop branch exists in Git Flow mode
    if mode == "gitflow"
        && !local_branch_exists(repo_path, develop_branch)
        && local_branch_exists(repo_path, main_branch)
    {
        let out = create_git_command(repo_path)
            .args(["branch", develop_branch, main_branch])
            .output()
            .map_err(|e| format!("Failed to create '{}' branch: {}", develop_branch, e))?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
        }
    }

    get_workflow_config(repo_path)
}

pub fn workflow_start(repo_path: &str, kind: &str, name: &str) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let cfg = get_workflow_config(repo_path)?;
    let trimmed_name = name.trim();
    if trimmed_name.is_empty() {
        return Err("Branch name cannot be empty.".to_string());
    }

    let (prefix, base_branch) = match kind.trim() {
        "feature" => (
            cfg.feature_prefix.as_str(),
            if cfg.mode == "gitflow" {
                cfg.develop_branch.as_str()
            } else {
                cfg.main_branch.as_str()
            },
        ),
        "release" => (
            cfg.release_prefix.as_str(),
            if cfg.mode == "gitflow" {
                cfg.develop_branch.as_str()
            } else {
                cfg.main_branch.as_str()
            },
        ),
        "hotfix" => (cfg.hotfix_prefix.as_str(), cfg.main_branch.as_str()),
        other => return Err(format!("Unknown workflow branch kind: '{}'", other)),
    };

    let full_branch = if !prefix.is_empty() && trimmed_name.starts_with(prefix) {
        trimmed_name.to_string()
    } else {
        format!("{}{}", prefix, trimmed_name)
    };

    let output = create_git_command(repo_path)
        .args(["checkout", "-b", &full_branch, base_branch])
        .output()
        .map_err(|e| format!("Failed to start {} branch: {}", kind, e))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if !err.is_empty() {
            err
        } else {
            format!("Failed to create branch '{}'", full_branch)
        });
    }

    Ok(format!(
        "Created and switched to '{}' from '{}'",
        full_branch, base_branch
    ))
}

fn merge_into_branch(
    repo_path: &str,
    target_branch: &str,
    source_branch: &str,
    squash: bool,
) -> Result<Result<String, MergeResult>, String> {
    checkout_branch(repo_path, target_branch)?;

    if squash {
        let sq = create_git_command(repo_path)
            .args(["merge", "--squash", source_branch])
            .output()
            .map_err(|e| format!("Failed to squash merge '{}': {}", source_branch, e))?;

        let stdout = String::from_utf8_lossy(&sq.stdout).trim().to_string();
        let stderr = String::from_utf8_lossy(&sq.stderr).trim().to_string();
        let combined = format!("{}\n{}", stdout, stderr).trim().to_string();

        if !sq.status.success() {
            let conflicts = collect_unmerged_conflicts(repo_path);
            if !conflicts.is_empty() {
                return Ok(Err(MergeResult {
                    status: "conflict".to_string(),
                    message: combined,
                    conflicts,
                }));
            }
            return Err(if !stderr.is_empty() { stderr } else { stdout });
        }

        let commit_msg = format!(
            "Merge branch '{}' into {} (squash)",
            source_branch, target_branch
        );
        let commit_out = create_git_command(repo_path)
            .args(["commit", "-m", &commit_msg])
            .output()
            .map_err(|e| format!("Failed to commit squashed merge: {}", e))?;

        if !commit_out.status.success() {
            let c_err = String::from_utf8_lossy(&commit_out.stderr)
                .trim()
                .to_string();
            let c_out = String::from_utf8_lossy(&commit_out.stdout)
                .trim()
                .to_string();
            if c_out.contains("nothing to commit") || c_err.contains("nothing to commit") {
                return Ok(Ok("Already up to date.".to_string()));
            }
            return Err(if !c_err.is_empty() { c_err } else { c_out });
        }

        return Ok(Ok(String::from_utf8_lossy(&commit_out.stdout)
            .trim()
            .to_string()));
    }

    let merge_msg = format!("Merge branch '{}' into {}", source_branch, target_branch);
    let output = create_git_command(repo_path)
        .args(["merge", "--no-ff", source_branch, "-m", &merge_msg])
        .output()
        .map_err(|e| {
            format!(
                "Failed to merge '{}' into '{}': {}",
                source_branch, target_branch, e
            )
        })?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let combined = format!("{}\n{}", stdout, stderr).trim().to_string();

    if !output.status.success() {
        let conflicts = collect_unmerged_conflicts(repo_path);
        let merging = Path::new(repo_path).join(".git/MERGE_HEAD").exists();
        if !conflicts.is_empty() || merging {
            return Ok(Err(MergeResult {
                status: "conflict".to_string(),
                message: combined,
                conflicts,
            }));
        }
        return Err(if !stderr.is_empty() { stderr } else { stdout });
    }

    Ok(Ok(combined))
}

#[allow(clippy::too_many_arguments)]
pub fn workflow_finish(
    repo_path: &str,
    kind: &str,
    branch_name: &str,
    delete_branch: bool,
    squash: bool,
    create_tag_opt: bool,
    tag_name: Option<&str>,
    tag_message: Option<&str>,
) -> Result<MergeResult, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let status_out = create_git_command(repo_path)
        .args(["status", "--porcelain"])
        .output()
        .map_err(|e| format!("Failed to check working tree status: {}", e))?;
    if !String::from_utf8_lossy(&status_out.stdout)
        .trim()
        .is_empty()
    {
        return Err("Working tree has uncommitted changes. Please commit or stash them before finishing a workflow branch.".to_string());
    }

    let cfg = get_workflow_config(repo_path)?;
    let branch = branch_name.trim();
    let mut messages: Vec<String> = Vec::new();

    if cfg.mode == "gitflow" && (kind == "release" || kind == "hotfix") {
        // 1. Merge into main
        match merge_into_branch(repo_path, &cfg.main_branch, branch, false)? {
            Ok(msg) => {
                if !msg.is_empty() {
                    messages.push(format!("[{}] {}", cfg.main_branch, msg));
                }
            }
            Err(conflict_res) => return Ok(conflict_res),
        }

        // 2. Optional tag on main
        if create_tag_opt {
            let resolved_tag = tag_name
                .map(|t| t.trim().to_string())
                .filter(|t| !t.is_empty())
                .unwrap_or_else(|| {
                    let prefix = if kind == "release" {
                        &cfg.release_prefix
                    } else {
                        &cfg.hotfix_prefix
                    };
                    let stripped = branch.strip_prefix(prefix).unwrap_or(branch);
                    format!("{}{}", cfg.version_tag_prefix, stripped)
                });
            let tag_out = create_tag(repo_path, &resolved_tag, None, tag_message)?;
            messages.push(tag_out);
        }

        // 3. Merge back into develop
        match merge_into_branch(repo_path, &cfg.develop_branch, branch, false)? {
            Ok(msg) => {
                if !msg.is_empty() {
                    messages.push(format!("[{}] {}", cfg.develop_branch, msg));
                }
            }
            Err(conflict_res) => return Ok(conflict_res),
        }
    } else {
        let target = if cfg.mode == "gitflow" {
            cfg.develop_branch.clone()
        } else {
            cfg.main_branch.clone()
        };

        match merge_into_branch(repo_path, &target, branch, squash)? {
            Ok(msg) => {
                if !msg.is_empty() {
                    messages.push(format!("[{}] {}", target, msg));
                }
            }
            Err(conflict_res) => return Ok(conflict_res),
        }

        if create_tag_opt {
            let resolved_tag = tag_name
                .map(|t| t.trim().to_string())
                .filter(|t| !t.is_empty())
                .unwrap_or_else(|| format!("{}{}", cfg.version_tag_prefix, branch));
            let tag_out = create_tag(repo_path, &resolved_tag, None, tag_message)?;
            messages.push(tag_out);
        }
    }

    if delete_branch {
        let del_flag = if squash { "-D" } else { "-d" };
        let del_out = create_git_command(repo_path)
            .args(["branch", del_flag, branch])
            .output()
            .map_err(|e| format!("Failed to delete branch '{}': {}", branch, e))?;
        if del_out.status.success() {
            messages.push(format!("Deleted branch '{}'", branch));
        }
    }

    Ok(MergeResult {
        status: "success".to_string(),
        message: messages.join("\n"),
        conflicts: vec![],
    })
}

// ---------------------------------------------------------
// Git Hooks (prepare-commit-msg)
// ---------------------------------------------------------

fn resolve_prepare_commit_msg_path(repo_path: &str) -> Result<PathBuf, String> {
    let output = create_git_command(repo_path)
        .args(["rev-parse", "--git-path", "hooks/prepare-commit-msg"])
        .output()
        .map_err(|e| format!("Failed to resolve hook path: {}", e))?;

    if output.status.success() {
        let rel = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if !rel.is_empty() {
            let p = PathBuf::from(&rel);
            return Ok(if p.is_absolute() {
                p
            } else {
                Path::new(repo_path).join(p)
            });
        }
    }

    Ok(Path::new(repo_path)
        .join(".git")
        .join("hooks")
        .join("prepare-commit-msg"))
}

pub fn get_prepare_commit_msg_hook(repo_path: &str) -> Result<CommitHookStatus, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let hook_path = resolve_prepare_commit_msg_path(repo_path)?;
    if !hook_path.exists() {
        return Ok(CommitHookStatus {
            exists: false,
            is_executable: false,
            managed_by_easygit: false,
            preset: "none".to_string(),
            content: String::new(),
        });
    }

    let content = fs::read_to_string(&hook_path)
        .map_err(|e| format!("Failed to read prepare-commit-msg hook: {}", e))?;

    #[cfg(unix)]
    let is_executable = {
        use std::os::unix::fs::PermissionsExt;
        fs::metadata(&hook_path)
            .map(|m| (m.permissions().mode() & 0o111) != 0)
            .unwrap_or(false)
    };
    #[cfg(not(unix))]
    let is_executable = true;

    let managed_by_easygit = content.contains("# Managed by easy-git");
    let preset = if content.contains("# easy-git-preset: github") {
        "github".to_string()
    } else if content.contains("# easy-git-preset: jira") {
        "jira".to_string()
    } else {
        "custom".to_string()
    };

    Ok(CommitHookStatus {
        exists: true,
        is_executable,
        managed_by_easygit,
        preset,
        content,
    })
}

pub fn install_prepare_commit_msg_hook(
    repo_path: &str,
    content: &str,
) -> Result<CommitHookStatus, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let hook_path = resolve_prepare_commit_msg_path(repo_path)?;
    if let Some(parent) = hook_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create hooks directory: {}", e))?;
    }

    let normalized = content.replace("\r\n", "\n");
    fs::write(&hook_path, normalized.as_bytes())
        .map_err(|e| format!("Failed to write prepare-commit-msg hook: {}", e))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut perms = fs::metadata(&hook_path)
            .map_err(|e| format!("Failed to read hook permissions: {}", e))?
            .permissions();
        perms.set_mode(0o755);
        fs::set_permissions(&hook_path, perms)
            .map_err(|e| format!("Failed to set executable permissions on hook: {}", e))?;
    }

    get_prepare_commit_msg_hook(repo_path)
}

pub fn remove_prepare_commit_msg_hook(repo_path: &str) -> Result<(), String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let hook_path = resolve_prepare_commit_msg_path(repo_path)?;
    if hook_path.exists() {
        fs::remove_file(&hook_path)
            .map_err(|e| format!("Failed to remove prepare-commit-msg hook: {}", e))?;
    }
    Ok(())
}

pub fn test_prepare_commit_msg_hook(
    repo_path: &str,
    content: &str,
    sample_message: &str,
    sample_branch: Option<&str>,
) -> Result<String, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_dir = std::env::temp_dir();
    let script_path = tmp_dir.join(format!("easy_git_hook_test_{}.sh", ts));
    let msg_path = tmp_dir.join(format!("easy_git_msg_test_{}.txt", ts));

    let normalized = content.replace("\r\n", "\n");
    let sample_branch_clean = sample_branch.map(|b| b.trim()).filter(|b| !b.is_empty());
    let script_to_run = if sample_branch_clean.is_some() {
        let shim = "git() {\n  if [ \"$1\" = \"symbolic-ref\" ] || [ \"$1\" = \"rev-parse\" ]; then\n    printf \"%s\\n\" \"$CDGIT_SAMPLE_BRANCH\"\n    return 0\n  fi\n  command git \"$@\"\n}\n";
        if let Some(rest) = normalized.strip_prefix("#!/bin/sh\n") {
            format!("#!/bin/sh\n{}{}", shim, rest)
        } else {
            format!("{}{}", shim, normalized)
        }
    } else {
        normalized
    };

    fs::write(&script_path, script_to_run.as_bytes())
        .map_err(|e| format!("Failed to write temp hook script: {}", e))?;
    fs::write(&msg_path, format!("{}\n", sample_message.trim_end()))
        .map_err(|e| format!("Failed to write temp message file: {}", e))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(meta) = fs::metadata(&script_path) {
            let mut perms = meta.permissions();
            perms.set_mode(0o755);
            let _ = fs::set_permissions(&script_path, perms);
        }
    }

    let run_with_shell = |shell_bin: &str| {
        let mut cmd = Command::new(shell_bin);
        cmd.current_dir(repo_path)
            .arg(&script_path)
            .arg(&msg_path)
            .arg("");
        if let Some(branch) = sample_branch_clean {
            cmd.env("CDGIT_SAMPLE_BRANCH", branch);
        }
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.output()
    };

    let output = match run_with_shell("sh") {
        Ok(o) => o,
        Err(first_err) => {
            #[cfg(windows)]
            {
                let git_sh = "C:\\Program Files\\Git\\bin\\sh.exe";
                if Path::new(git_sh).exists() {
                    run_with_shell(git_sh)
                        .map_err(|e| format!("Failed to execute hook with Git sh: {}", e))?
                } else {
                    let _ = fs::remove_file(&script_path);
                    let _ = fs::remove_file(&msg_path);
                    return Err(format!("Shell interpreter 'sh' not found: {}", first_err));
                }
            }
            #[cfg(not(windows))]
            {
                let _ = fs::remove_file(&script_path);
                let _ = fs::remove_file(&msg_path);
                return Err(format!("Failed to execute 'sh': {}", first_err));
            }
        }
    };

    let resulting_msg = fs::read_to_string(&msg_path)
        .unwrap_or_else(|_| sample_message.to_string())
        .trim()
        .to_string();

    let _ = fs::remove_file(&script_path);
    let _ = fs::remove_file(&msg_path);

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if !err.is_empty() {
            err
        } else {
            format!("Hook exited with status {}", output.status)
        });
    }

    Ok(resulting_msg)
}

// ---------------------------------------------------------
// Repository Creation & Cloning
// ---------------------------------------------------------

pub fn init_repository(path: &str, initial_branch: Option<&str>) -> Result<String, String> {
    let target = path.trim();
    if target.is_empty() {
        return Err("Repository path cannot be empty.".to_string());
    }

    fs::create_dir_all(target)
        .map_err(|e| format!("Failed to create directory '{}': {}", target, e))?;

    let branch = initial_branch
        .map(|b| b.trim())
        .filter(|b| !b.is_empty())
        .unwrap_or("main");

    let mut cmd = create_git_command(target);
    cmd.args(["init", "-b", branch]);
    let mut output = cmd
        .output()
        .map_err(|e| format!("Failed to initialize Git repository: {}", e))?;

    if !output.status.success() {
        // Fallback for older Git versions without -b
        let mut fallback = create_git_command(target);
        fallback.args(["init"]);
        output = fallback
            .output()
            .map_err(|e| format!("Failed to initialize Git repository: {}", e))?;
        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if !err.is_empty() {
                err
            } else {
                "Failed to initialize Git repository.".to_string()
            });
        }
        let _ = create_git_command(target)
            .args(["symbolic-ref", "HEAD", &format!("refs/heads/{}", branch)])
            .output();
    }

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    Ok(if stdout.is_empty() {
        format!("Initialized empty Git repository in '{}'", target)
    } else {
        stdout
    })
}

pub fn clone_repository(url: &str, dest_path: &str) -> Result<String, String> {
    let src = url.trim();
    let dest = dest_path.trim();

    if src.is_empty() {
        return Err("Repository URL cannot be empty.".to_string());
    }
    if dest.is_empty() {
        return Err("Destination path cannot be empty.".to_string());
    }

    let dest_p = Path::new(dest);
    if dest_p.exists() {
        if !dest_p.is_dir() {
            return Err(format!("Destination path '{}' is not a directory.", dest));
        }
        let mut entries = fs::read_dir(dest_p)
            .map_err(|e| format!("Failed to inspect destination directory: {}", e))?;
        if entries.next().is_some() {
            return Err(
                "Destination directory is not empty. Please select an empty folder to clone into."
                    .to_string(),
            );
        }
    }

    if let Some(parent) = dest_p.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create parent directory: {}", e))?;
    }

    if src.starts_with('-') {
        return Err("Invalid repository URL.".to_string());
    }

    let mut cmd = Command::new("git");
    cmd.args(["clone", "--", src, dest]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to execute git clone: {}", e))?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let combined = format!("{}\n{}", stdout, stderr).trim().to_string();

    if !output.status.success() {
        return Err(if !combined.is_empty() {
            combined
        } else {
            "Failed to clone repository.".to_string()
        });
    }

    Ok(if combined.is_empty() {
        format!("Cloned '{}' into '{}'", src, dest)
    } else {
        combined
    })
}

pub fn check_remote_repo_url(url: &str) -> Result<bool, String> {
    let src = url.trim();
    if src.is_empty() || src.starts_with('-') {
        return Ok(false);
    }

    let mut cmd = Command::new("git");
    cmd.args(["ls-remote", "--exit-code", "--", src])
        .env("GIT_TERMINAL_PROMPT", "0");
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to check remote URL: {}", e))?;

    // Exit code 0 = valid repo with refs; exit code 2 with empty stderr = valid empty repo;
    // any other non-zero exit (128, etc.) = invalid/unreachable repo.
    if output.status.success() {
        return Ok(true);
    }

    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if output.status.code() == Some(2) && stderr.is_empty() {
        return Ok(true);
    }

    Err(if !stderr.is_empty() {
        stderr
    } else {
        "Repository not found or inaccessible.".to_string()
    })
}

// ---------------------------------------------------------
// System Utilities (File Explorer, Remote URL, Terminal)
// ---------------------------------------------------------

pub fn check_git_installed() -> Option<String> {
    let mut cmd = Command::new("git");
    cmd.arg("--version");
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = cmd.output().ok()?;
    if !output.status.success() {
        return None;
    }

    let ver = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if ver.is_empty() {
        Some("git".to_string())
    } else {
        Some(ver)
    }
}

pub fn open_in_file_explorer(path: &str) -> Result<(), String> {
    let target = path.trim();
    if target.is_empty() || !Path::new(target).exists() {
        return Err(format!("Path '{}' does not exist.", target));
    }

    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(target)
            .spawn()
            .map_err(|e| format!("Failed to open File Explorer: {}", e))?;
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(target)
            .spawn()
            .map_err(|e| format!("Failed to open Finder: {}", e))?;
    }

    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open")
            .arg(target)
            .spawn()
            .map_err(|e| format!("Failed to open file manager: {}", e))?;
    }

    Ok(())
}

fn normalize_remote_url_to_web(raw_url: &str) -> Result<String, String> {
    let trimmed = raw_url.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("Remote URL is empty.".to_string());
    }
    if trimmed.chars().any(|c| {
        c.is_control()
            || c.is_whitespace()
            || matches!(
                c,
                '"' | '\'' | '&' | '|' | ';' | '<' | '>' | '^' | '`' | '$' | '(' | ')'
            )
    }) {
        return Err("Remote URL contains invalid characters.".to_string());
    }

    let mut web_url = if let Some((scheme, rest)) = trimmed.split_once("://")
        && (scheme == "http" || scheme == "https")
    {
        // Strip optional credentials (e.g. https://user@bitbucket.org/org/repo.git)
        let cleaned_rest = if let Some(slash_idx) = rest.find('/') {
            let (authority, path_part) = rest.split_at(slash_idx);
            let clean_auth = authority
                .rsplit_once('@')
                .map(|(_, host)| host)
                .unwrap_or(authority);
            format!("{}{}", clean_auth, path_part)
        } else {
            rest.rsplit_once('@')
                .map(|(_, host)| host)
                .unwrap_or(rest)
                .to_string()
        };
        format!("{}://{}", scheme, cleaned_rest)
    } else if let Some(rest) = trimmed.strip_prefix("ssh://") {
        let cleaned = rest
            .split_once('/')
            .map(|(authority, path_part)| {
                let without_user = authority
                    .rsplit_once('@')
                    .map(|(_, h)| h)
                    .unwrap_or(authority);
                let host_only = without_user
                    .split_once(':')
                    .map(|(h, _)| h)
                    .unwrap_or(without_user);
                format!("{}/{}", host_only, path_part)
            })
            .unwrap_or_else(|| rest.to_string());
        format!("https://{}", cleaned)
    } else if let Some(rest) = trimmed.strip_prefix("git://") {
        format!("https://{}", rest)
    } else if let Some((left, path_part)) = trimmed.split_once(':') {
        // SCP-like SSH syntax: git@github.com:org/repo.git, git@gitlab.com:group/sub/repo.git, git@bitbucket.org:ws/repo.git
        let host = left.rsplit_once('@').map(|(_, h)| h).unwrap_or(left);
        format!("https://{}/{}", host, path_part.trim_start_matches('/'))
    } else {
        return Err(format!("Unsupported remote URL format: '{}'", trimmed));
    };

    if let Some(stripped) = web_url.strip_suffix(".git") {
        web_url = stripped.to_string();
    }

    if !web_url.starts_with("http://") && !web_url.starts_with("https://") {
        return Err(format!(
            "Could not convert remote URL to a web URL: '{}'",
            trimmed
        ));
    }

    Ok(web_url)
}

pub fn open_remote_url(raw_url: &str) -> Result<(), String> {
    let web_url = normalize_remote_url_to_web(raw_url)?;

    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("rundll32");
        cmd.args(["url.dll,FileProtocolHandler", &web_url]);
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.spawn()
            .map_err(|e| format!("Failed to open browser: {}", e))?;
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&web_url)
            .spawn()
            .map_err(|e| format!("Failed to open browser: {}", e))?;
    }

    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open")
            .arg(&web_url)
            .spawn()
            .map_err(|e| format!("Failed to open browser: {}", e))?;
    }

    Ok(())
}

pub fn open_in_terminal(path: &str) -> Result<(), String> {
    let target = path.trim();
    if target.is_empty() || !Path::new(target).exists() {
        return Err(format!("Path '{}' does not exist.", target));
    }

    #[cfg(target_os = "windows")]
    {
        // 1. Priority: Git Bash
        let git_bash_candidates = [
            "C:\\Program Files\\Git\\git-bash.exe",
            "C:\\Program Files (x86)\\Git\\git-bash.exe",
            "git-bash.exe",
        ];

        for candidate in git_bash_candidates {
            let is_path_candidate = candidate.contains('\\');
            if is_path_candidate && !Path::new(candidate).exists() {
                continue;
            }
            if Command::new(candidate)
                .arg(format!("--cd={}", target))
                .spawn()
                .is_ok()
            {
                return Ok(());
            }
        }

        // 2. Fallback: PowerShell (pwsh / powershell) — direct spawn without cmd.exe
        for ps_bin in ["pwsh.exe", "powershell.exe"] {
            if Command::new(ps_bin)
                .arg("-NoExit")
                .current_dir(target)
                .creation_flags(CREATE_NEW_CONSOLE)
                .spawn()
                .is_ok()
            {
                return Ok(());
            }
        }

        // 3. Fallback: WSL — direct spawn without cmd.exe
        if Command::new("wsl.exe")
            .args(["--cd", target])
            .creation_flags(CREATE_NEW_CONSOLE)
            .spawn()
            .is_ok()
        {
            return Ok(());
        }

        Err("Could not launch Git Bash, PowerShell, or WSL.".to_string())
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .args(["-a", "Terminal", target])
            .spawn()
            .map_err(|e| format!("Failed to open Terminal: {}", e))?;
        Ok(())
    }

    #[cfg(target_os = "linux")]
    {
        let candidates: &[(&str, Vec<String>)] = &[
            ("x-terminal-emulator", vec![]),
            (
                "gnome-terminal",
                vec![format!("--working-directory={}", target)],
            ),
            ("konsole", vec!["--workdir".to_string(), target.to_string()]),
            (
                "xfce4-terminal",
                vec![format!("--working-directory={}", target)],
            ),
            ("kitty", vec!["--directory".to_string(), target.to_string()]),
            (
                "alacritty",
                vec!["--working-directory".to_string(), target.to_string()],
            ),
            ("xterm", vec![]),
        ];

        for (bin, args) in candidates {
            let mut cmd = Command::new(bin);
            cmd.current_dir(target);
            if !args.is_empty() {
                cmd.args(args);
            }
            if cmd.spawn().is_ok() {
                return Ok(());
            }
        }

        Err("No supported terminal emulator found on Linux.".to_string())
    }
}

// ---------------------------------------------------------
// Repository Identity (user.name / user.email)
// ---------------------------------------------------------

fn get_global_git_config_value(repo_path: &str, key: &str) -> Option<String> {
    let output = create_git_command(repo_path)
        .args(["config", "--global", "--get", key])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let val = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if val.is_empty() { None } else { Some(val) }
}

pub fn get_repo_identity(repo_path: &str) -> Result<RepoIdentity, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    Ok(RepoIdentity {
        local_name: get_git_config_value(repo_path, "user.name"),
        local_email: get_git_config_value(repo_path, "user.email"),
        global_name: get_global_git_config_value(repo_path, "user.name"),
        global_email: get_global_git_config_value(repo_path, "user.email"),
    })
}

pub fn set_repo_identity(
    repo_path: &str,
    name: Option<&str>,
    email: Option<&str>,
) -> Result<RepoIdentity, String> {
    if !is_git_repo(repo_path) {
        return Err(format!("'{}' is not a Git repository", repo_path));
    }

    match name.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        Some(val) => set_git_config_value(repo_path, "user.name", val)?,
        None => {
            let _ = create_git_command(repo_path)
                .args(["config", "--local", "--unset", "user.name"])
                .output();
        }
    }

    match email.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        Some(val) => set_git_config_value(repo_path, "user.email", val)?,
        None => {
            let _ = create_git_command(repo_path)
                .args(["config", "--local", "--unset", "user.email"])
                .output();
        }
    }

    get_repo_identity(repo_path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_command_tokens_simple() {
        let tokens = parse_command_tokens("code --wait").expect("should parse simple command");
        assert_eq!(tokens, vec!["code", "--wait"]);
    }

    #[test]
    fn parse_command_tokens_quoted_path() {
        let tokens = parse_command_tokens("\"C:\\Program Files\\Meld\\Meld.exe\" --diff 'a b'")
            .expect("should parse quoted path");
        assert_eq!(
            tokens,
            vec!["C:\\Program Files\\Meld\\Meld.exe", "--diff", "a b"]
        );
    }

    #[test]
    fn parse_command_tokens_rejects_unclosed_quote() {
        let err = parse_command_tokens("code \"--wait").expect_err("should fail on unclosed quote");
        assert!(err.contains("Unclosed quote"));
    }

    #[test]
    fn parse_command_tokens_rejects_empty() {
        let err = parse_command_tokens("   ").expect_err("should fail on empty command");
        assert!(err.contains("cannot be empty"));
    }
}
