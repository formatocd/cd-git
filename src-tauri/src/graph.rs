use crate::models::{Commit, CommitWithGraph, GraphSegment};

pub const NUM_COLORS: usize = 8;

pub fn compute_graph(commits: Vec<Commit>, compact: bool) -> Vec<CommitWithGraph> {
    let mut active_lanes: Vec<Option<String>> = Vec::new();
    let mut lane_colors: Vec<usize> = Vec::new();
    let mut next_color: usize = 0;

    let mut result = Vec::with_capacity(commits.len());

    for commit in commits {
        let mut segments = Vec::new();

        // 1. Identify which column the current commit sits in
        let node_col = if let Some(idx) = active_lanes
            .iter()
            .position(|l| l.as_deref() == Some(&commit.hash))
        {
            idx
        } else if let Some(idx) = active_lanes.iter().position(|l| l.is_none()) {
            lane_colors[idx] = next_color % NUM_COLORS;
            next_color += 1;
            idx
        } else {
            active_lanes.push(None);
            lane_colors.push(next_color % NUM_COLORS);
            next_color += 1;
            active_lanes.len() - 1
        };

        let node_color = lane_colors[node_col];

        // 2. Incoming lines from top (y = 0)
        // Passing lanes are recorded separately so their bottom column can be remapped if compacting
        let mut converged_cols = Vec::new();
        let mut passing_lanes: Vec<(usize, usize)> = Vec::new(); // (from_col, color)
        for col in 0..active_lanes.len() {
            if let Some(expected) = active_lanes[col].as_deref() {
                let color = lane_colors[col];
                if col == node_col {
                    // Line terminates at this commit's node (from Top to Center)
                    segments.push(GraphSegment {
                        from_col: col,
                        from_y: 0,
                        to_col: col,
                        to_y: 1,
                        color_index: color,
                    });
                } else if expected == commit.hash {
                    // Additional branch converging onto this same commit
                    segments.push(GraphSegment {
                        from_col: col,
                        from_y: 0,
                        to_col: node_col,
                        to_y: 1,
                        color_index: color,
                    });
                    converged_cols.push(col);
                } else {
                    // Passing branch continues to bottom (target col finalized after optional compaction)
                    passing_lanes.push((col, color));
                }
            }
        }

        // Current commit is resolved, clear its slot(s) in active_lanes
        active_lanes[node_col] = None;
        for col in converged_cols {
            active_lanes[col] = None;
        }

        // 3. Connect to parents towards bottom (y = 2)
        // Store (pre_compaction_target_col, color) so target cols can be remapped if compacting
        let mut parent_edges: Vec<(usize, usize)> = Vec::new();
        if !commit.parents.is_empty() {
            // Keep first parent in the current lane so the branch line continues down
            // to the actual parent commit row and converges directly into its node.
            let p0 = &commit.parents[0];
            active_lanes[node_col] = Some(p0.clone());
            parent_edges.push((node_col, node_color));

            // Subsequent parents (merge commit)
            for p in &commit.parents[1..] {
                if let Some(existing) = active_lanes.iter().position(|l| l.as_deref() == Some(p)) {
                    parent_edges.push((existing, lane_colors[existing]));
                } else {
                    let new_col = if let Some(idx) = active_lanes.iter().position(|l| l.is_none()) {
                        lane_colors[idx] = next_color % NUM_COLORS;
                        next_color += 1;
                        idx
                    } else {
                        active_lanes.push(None);
                        lane_colors.push(next_color % NUM_COLORS);
                        next_color += 1;
                        active_lanes.len() - 1
                    };
                    active_lanes[new_col] = Some(p.clone());
                    parent_edges.push((new_col, lane_colors[new_col]));
                }
            }
        }

        // 4. Compact lanes or trim trailing None slots, and finalize bottom segments
        if compact {
            let mut old_to_new: Vec<Option<usize>> = vec![None; active_lanes.len()];
            let mut compacted_lanes = Vec::with_capacity(active_lanes.len());
            let mut compacted_colors = Vec::with_capacity(lane_colors.len());

            for (old_col, (lane, color)) in active_lanes.into_iter().zip(lane_colors).enumerate() {
                if lane.is_some() {
                    let new_col = compacted_lanes.len();
                    old_to_new[old_col] = Some(new_col);
                    compacted_lanes.push(lane);
                    compacted_colors.push(color);
                }
            }

            active_lanes = compacted_lanes;
            lane_colors = compacted_colors;

            for (from_col, color) in passing_lanes {
                let to_col = old_to_new[from_col].unwrap_or(from_col);
                segments.push(GraphSegment {
                    from_col,
                    from_y: 0,
                    to_col,
                    to_y: 2,
                    color_index: color,
                });
            }

            for (pre_to_col, color) in parent_edges {
                let to_col = old_to_new[pre_to_col].unwrap_or(pre_to_col);
                segments.push(GraphSegment {
                    from_col: node_col,
                    from_y: 1,
                    to_col,
                    to_y: 2,
                    color_index: color,
                });
            }
        } else {
            for (from_col, color) in passing_lanes {
                segments.push(GraphSegment {
                    from_col,
                    from_y: 0,
                    to_col: from_col,
                    to_y: 2,
                    color_index: color,
                });
            }

            for (to_col, color) in parent_edges {
                segments.push(GraphSegment {
                    from_col: node_col,
                    from_y: 1,
                    to_col,
                    to_y: 2,
                    color_index: color,
                });
            }

            // Clean up trailing None values from active_lanes
            while active_lanes.last() == Some(&None) {
                active_lanes.pop();
                lane_colors.pop();
            }
        }

        // Calculate max_col in this row for SVG bounding box width
        let mut max_col = node_col;
        for s in &segments {
            max_col = max_col.max(s.from_col).max(s.to_col);
        }

        result.push(CommitWithGraph {
            commit,
            node_col,
            color_index: node_color,
            max_col,
            segments,
        });
    }

    result
}
