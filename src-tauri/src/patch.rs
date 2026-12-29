use std::collections::HashSet;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PartialPatchMode {
    Stage,
    Unstage,
    Discard,
}

impl PartialPatchMode {
    pub fn parse(mode: &str) -> Result<Self, String> {
        match mode.trim().to_lowercase().as_str() {
            "stage" => Ok(Self::Stage),
            "unstage" => Ok(Self::Unstage),
            "discard" => Ok(Self::Discard),
            other => Err(format!("Invalid partial patch mode: '{}'", other)),
        }
    }

    pub fn is_cached(self) -> bool {
        matches!(self, Self::Stage | Self::Unstage)
    }

    pub fn is_reverse(self) -> bool {
        matches!(self, Self::Unstage | Self::Discard)
    }
}

struct ParsedHunkHeader {
    old_start: usize,
    new_start: usize,
    suffix: String,
}

fn parse_hunk_header(line: &str) -> Option<ParsedHunkHeader> {
    let rest = line.strip_prefix("@@ -")?;
    let end_marker = rest.find(" @@")?;
    let ranges = &rest[..end_marker];
    let suffix = rest[end_marker + 3..].to_string();

    let (old_part, new_part) = ranges.split_once(" +")?;
    let old_start = old_part
        .split_once(',')
        .map(|(s, _)| s)
        .unwrap_or(old_part)
        .parse::<usize>()
        .ok()?;
    let new_start = new_part
        .split_once(',')
        .map(|(s, _)| s)
        .unwrap_or(new_part)
        .parse::<usize>()
        .ok()?;

    Some(ParsedHunkHeader {
        old_start,
        new_start,
        suffix,
    })
}

/// Builds a valid unified diff patch containing only the selected changed lines
/// (`+` / `-`) from a single-hunk patch.
///
/// `selected_body_indices` are 0-based indices into the hunk body lines
/// (i.e. lines immediately following the `@@ ... @@` header).
pub fn build_partial_hunk_patch(
    hunk_patch: &str,
    selected_body_indices: &[usize],
    mode: PartialPatchMode,
) -> Result<String, String> {
    let raw_lines: Vec<&str> = hunk_patch
        .strip_suffix('\n')
        .unwrap_or(hunk_patch)
        .split('\n')
        .collect();

    let Some(hunk_header_pos) = raw_lines.iter().position(|l| l.starts_with("@@ -")) else {
        return Err("Invalid hunk patch: missing hunk header.".to_string());
    };

    let header_lines = &raw_lines[..hunk_header_pos];
    let hunk_header_line = raw_lines[hunk_header_pos];
    let body_lines = &raw_lines[hunk_header_pos + 1..];

    let parsed_header = parse_hunk_header(hunk_header_line)
        .ok_or_else(|| format!("Invalid hunk header: '{}'", hunk_header_line))?;

    let selected_set: HashSet<usize> = selected_body_indices.iter().copied().collect();

    let has_selected_change = body_lines.iter().enumerate().any(|(idx, line)| {
        selected_set.contains(&idx) && (line.starts_with('+') || line.starts_with('-'))
    });

    if !has_selected_change {
        return Err("No changed lines selected.".to_string());
    }

    let is_reverse = mode.is_reverse();
    let mut out_body: Vec<String> = Vec::with_capacity(body_lines.len());
    let mut old_count: usize = 0;
    let mut new_count: usize = 0;
    let mut prev_emitted = false;

    for (idx, line) in body_lines.iter().enumerate() {
        if line.starts_with('\\') {
            if prev_emitted {
                out_body.push((*line).to_string());
            }
            continue;
        }

        if let Some(rest) = line.strip_prefix('+') {
            if selected_set.contains(&idx) {
                out_body.push((*line).to_string());
                new_count += 1;
                prev_emitted = true;
            } else if is_reverse {
                // Unselected '+' still exists in the reverse target (index/worktree): keep as context
                out_body.push(format!(" {}", rest));
                old_count += 1;
                new_count += 1;
                prev_emitted = true;
            } else {
                // Unselected '+' in forward stage: omit from patch
                prev_emitted = false;
            }
        } else if let Some(rest) = line.strip_prefix('-') {
            if selected_set.contains(&idx) {
                out_body.push((*line).to_string());
                old_count += 1;
                prev_emitted = true;
            } else if is_reverse {
                // Unselected '-' does not exist in reverse target: omit from patch
                prev_emitted = false;
            } else {
                // Unselected '-' in forward stage still exists in index: keep as context
                out_body.push(format!(" {}", rest));
                old_count += 1;
                new_count += 1;
                prev_emitted = true;
            }
        } else {
            // Context line (preserve leading space or add one if empty)
            if line.starts_with(' ') {
                out_body.push((*line).to_string());
            } else {
                out_body.push(format!(" {}", line));
            }
            old_count += 1;
            new_count += 1;
            prev_emitted = true;
        }
    }

    let mut old_start = parsed_header.old_start;
    let mut new_start = parsed_header.new_start;
    if old_start == 0 && old_count > 0 {
        old_start = 1;
    }
    if new_start == 0 && new_count > 0 {
        new_start = 1;
    }

    // Adjust /dev/null headers when partially modifying a newly added or deleted file
    let plus_path = header_lines
        .iter()
        .find_map(|l| l.strip_prefix("+++ b/"))
        .map(|s| s.to_string());
    let minus_path = header_lines
        .iter()
        .find_map(|l| l.strip_prefix("--- a/"))
        .map(|s| s.to_string());

    let mut out_headers: Vec<String> = Vec::with_capacity(header_lines.len());
    for line in header_lines {
        if is_reverse && old_count > 0 && line.starts_with("new file mode ") {
            continue;
        }
        if !is_reverse && new_count > 0 && line.starts_with("deleted file mode ") {
            continue;
        }
        if is_reverse
            && old_count > 0
            && *line == "--- /dev/null"
            && let Some(ref p) = plus_path
        {
            out_headers.push(format!("--- a/{}", p));
            continue;
        }
        if !is_reverse
            && new_count > 0
            && *line == "+++ /dev/null"
            && let Some(ref p) = minus_path
        {
            out_headers.push(format!("+++ b/{}", p));
            continue;
        }
        out_headers.push((*line).to_string());
    }

    let new_hunk_header = format!(
        "@@ -{},{} +{},{} @@{}",
        old_start, old_count, new_start, new_count, parsed_header.suffix
    );

    let mut result = Vec::with_capacity(out_headers.len() + 1 + out_body.len());
    result.extend(out_headers);
    result.push(new_hunk_header);
    result.extend(out_body);

    Ok(format!("{}\n", result.join("\n")))
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE_MIXED_HUNK: &str = "\
diff --git a/src/demo.txt b/src/demo.txt
index 1111111..2222222 100644
--- a/src/demo.txt
+++ b/src/demo.txt
@@ -1,4 +1,4 @@
 line1
-oldA
-oldB
+newA
+newB
 line4
";

    #[test]
    fn stage_single_added_line() {
        let patch = build_partial_hunk_patch(SAMPLE_MIXED_HUNK, &[3], PartialPatchMode::Stage)
            .expect("should build partial stage patch");

        let expected = "\
diff --git a/src/demo.txt b/src/demo.txt
index 1111111..2222222 100644
--- a/src/demo.txt
+++ b/src/demo.txt
@@ -1,4 +1,5 @@
 line1
 oldA
 oldB
+newA
 line4
";
        assert_eq!(patch, expected);
    }

    #[test]
    fn stage_single_deleted_line() {
        let patch = build_partial_hunk_patch(SAMPLE_MIXED_HUNK, &[1], PartialPatchMode::Stage)
            .expect("should build partial stage patch");

        let expected = "\
diff --git a/src/demo.txt b/src/demo.txt
index 1111111..2222222 100644
--- a/src/demo.txt
+++ b/src/demo.txt
@@ -1,4 +1,3 @@
 line1
-oldA
 oldB
 line4
";
        assert_eq!(patch, expected);
    }

    #[test]
    fn stage_mixed_non_contiguous_lines() {
        let patch =
            build_partial_hunk_patch(SAMPLE_MIXED_HUNK, &[1, 4], PartialPatchMode::Stage)
                .expect("should build mixed partial stage patch");

        let expected = "\
diff --git a/src/demo.txt b/src/demo.txt
index 1111111..2222222 100644
--- a/src/demo.txt
+++ b/src/demo.txt
@@ -1,4 +1,4 @@
 line1
-oldA
 oldB
+newB
 line4
";
        assert_eq!(patch, expected);
    }

    #[test]
    fn discard_single_added_line() {
        let patch = build_partial_hunk_patch(SAMPLE_MIXED_HUNK, &[3], PartialPatchMode::Discard)
            .expect("should build partial discard patch");

        let expected = "\
diff --git a/src/demo.txt b/src/demo.txt
index 1111111..2222222 100644
--- a/src/demo.txt
+++ b/src/demo.txt
@@ -1,3 +1,4 @@
 line1
+newA
 newB
 line4
";
        assert_eq!(patch, expected);
    }

    #[test]
    fn discard_single_deleted_line() {
        let patch = build_partial_hunk_patch(SAMPLE_MIXED_HUNK, &[1], PartialPatchMode::Discard)
            .expect("should build partial discard patch");

        let expected = "\
diff --git a/src/demo.txt b/src/demo.txt
index 1111111..2222222 100644
--- a/src/demo.txt
+++ b/src/demo.txt
@@ -1,5 +1,4 @@
 line1
-oldA
 newA
 newB
 line4
";
        assert_eq!(patch, expected);
    }

    #[test]
    fn unstage_partial_lines_from_new_file() {
        let new_file_hunk = "\
diff --git a/new.txt b/new.txt
new file mode 100644
index 0000000..1234567
--- /dev/null
+++ b/new.txt
@@ -0,0 +1,3 @@
+alpha
+beta
+gamma
";
        let patch = build_partial_hunk_patch(new_file_hunk, &[0], PartialPatchMode::Unstage)
            .expect("should build partial unstage patch for new file");

        let expected = "\
diff --git a/new.txt b/new.txt
index 0000000..1234567
--- a/new.txt
+++ b/new.txt
@@ -1,2 +1,3 @@
+alpha
 beta
 gamma
";
        assert_eq!(patch, expected);
    }

    #[test]
    fn hunk_boundaries_first_and_last_lines() {
        let boundary_hunk = "\
diff --git a/b.txt b/b.txt
--- a/b.txt
+++ b/b.txt
@@ -1,3 +1,3 @@
-first_old
+first_new
 middle
-last_old
+last_new
";
        let patch = build_partial_hunk_patch(boundary_hunk, &[0, 4], PartialPatchMode::Stage)
            .expect("should handle boundary lines");

        let expected = "\
diff --git a/b.txt b/b.txt
--- a/b.txt
+++ b/b.txt
@@ -1,3 +1,3 @@
-first_old
 middle
 last_old
+last_new
";
        assert_eq!(patch, expected);
    }

    #[test]
    fn preserves_or_omits_no_newline_marker_correctly() {
        let no_nl_hunk = "\
diff --git a/eof.txt b/eof.txt
--- a/eof.txt
+++ b/eof.txt
@@ -1,2 +1,2 @@
 keep
-old_eof
\\ No newline at end of file
+new_eof
\\ No newline at end of file
";
        // Stage only -old_eof (index 1): +new_eof (index 3) and its marker (index 4) are omitted
        let patch = build_partial_hunk_patch(no_nl_hunk, &[1], PartialPatchMode::Stage)
            .expect("should handle no-newline marker");

        let expected = "\
diff --git a/eof.txt b/eof.txt
--- a/eof.txt
+++ b/eof.txt
@@ -1,2 +1,1 @@
 keep
-old_eof
\\ No newline at end of file
";
        assert_eq!(patch, expected);
    }

    #[test]
    fn errors_when_no_changed_lines_selected() {
        let err = build_partial_hunk_patch(SAMPLE_MIXED_HUNK, &[0, 5], PartialPatchMode::Stage)
            .expect_err("selecting only context lines should fail");
        assert!(err.contains("No changed lines selected"));
    }
}
