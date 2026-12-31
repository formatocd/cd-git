import { useState, useEffect, useCallback, useRef } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import {
  isGitRepo,
  openRepository,
  getCommitGraph,
  findCommitIndex,
  getBranches,
  getCommitFiles,
  getCommitFileDiff,
  getRemotes,
  getAheadBehind,
  fetchRemote,
  cancelGitOperation,
  createOperationId,
  isOperationCancelledError,
  checkoutBranch,
  checkoutRemoteBranch,
  deleteBranch,
  deleteRemoteBranch,
  abortMerge,
  discardAllChanges,
  getStashes,
  stashSave,
  stashApply,
  stashPop,
  stashDrop,
  getStashFiles,
  getStashFileDiff,
  getTags,
  deleteTag,
  deleteRemoteTag,
  pushTag,
  checkoutCommit,
  cherryPickCommit,
  revertCommit,
  resetToCommit,
  workflowStart,
  workflowFinish,
  initRepository,
  cloneRepository,
  checkGitInstalled,
  openInFileExplorer,
  openRemoteUrl,
  openInTerminal,
  MergeResult,
  RepoSummary,
  CommitWithGraph,
  CommitFilter,
  CommitFilterField,
  GraphOrder,
  GraphLanesMode,
  Branch,
  FileChange,
  RemoteInfo,
  AheadBehind,
  StashEntry,
  TagInfo,
} from "./api/git";
import { GraphCell } from "./components/GraphCell";
import { DiffViewer } from "./components/DiffViewer";
import { FileTree } from "./components/FileTree";
import { WorkingCopyView } from "./components/WorkingCopyView";
import { BranchTree } from "./components/BranchTree";
import { PullModal } from "./components/PullModal";
import { PushModal } from "./components/PushModal";
import { ManageRemotesModal } from "./components/ManageRemotesModal";
import { CreateBranchModal } from "./components/CreateBranchModal";
import { CheckoutRemoteModal } from "./components/CheckoutRemoteModal";
import { MergeModal } from "./components/MergeModal";
import { ErrorModal } from "./components/ErrorModal";
import {
  ConfirmCheckoutModal,
  CheckoutChangesStrategy,
} from "./components/ConfirmCheckoutModal";
import { StashModal } from "./components/StashModal";
import { StashList } from "./components/StashList";
import { CreateTagModal } from "./components/CreateTagModal";
import { TagList } from "./components/TagList";
import { DeleteTagModal } from "./components/DeleteTagModal";
import { DeleteBranchModal } from "./components/DeleteBranchModal";
import { OperationModal, OperationModalState } from "./components/OperationModal";
import { ResetCommitModal } from "./components/ResetCommitModal";
import { WorkflowModal } from "./components/WorkflowModal";
import { HooksModal } from "./components/HooksModal";
import { NewTabModal } from "./components/NewTabModal";
import { RepoSettingsModal } from "./components/RepoSettingsModal";
import {
  AppSettingsModal,
  ThemeMode,
  MonoFontId,
  MONO_FONT_OPTIONS,
} from "./components/AppSettingsModal";
import { AboutModal } from "./components/AboutModal";
import { UpdateModal } from "./components/UpdateModal";
import { UpdateInfo, checkForUpdates } from "./utils/updates";
import {
  Folder,
  FolderOpen,
  ChevronDown,
  ChevronRight,
  X,
  GitBranch,
  GitCommit,
  GitPullRequest,
  ArrowDown,
  ArrowUp,
  Archive,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Tag,
  Clock,
  User,
  FileDiff,
  Layers,
  Copy,
  Cloud,
  RefreshCw,
  Plus,
  Play,
  Trash2,
  Undo2,
  Hash,
  Terminal,
  Settings,
  Search,
  Info,
  ExternalLink,
} from "./components/Icons";
import "./App.css";

interface OpenRepoTab {
  path: string;
  name: string;
}

interface RecentRepo {
  path: string;
  name: string;
  lastOpened: number;
}

type HistoryColumnId = "graph" | "description" | "hash" | "author" | "date";
type SidebarSectionKey = "local" | "remote" | "tags" | "stashes";

interface RepoSidebarState {
  sections: Record<SidebarSectionKey, boolean>;
  localExpanded: string[];
  remoteExpanded: string[];
}

const DEFAULT_REPO_SIDEBAR_STATE: RepoSidebarState = {
  sections: {
    local: false,
    remote: false,
    tags: false,
    stashes: false,
  },
  localExpanded: [],
  remoteExpanded: [],
};

const DEFAULT_HISTORY_COLUMNS: HistoryColumnId[] = [
  "graph",
  "description",
  "hash",
  "author",
  "date",
];

const HISTORY_COLUMN_LABELS: Record<HistoryColumnId, string> = {
  graph: "Graph",
  description: "Description",
  hash: "Hash",
  author: "Author",
  date: "Date",
};

const DEFAULT_HISTORY_COLUMN_WIDTHS: Record<HistoryColumnId, number> = {
  graph: 96,
  description: 460,
  hash: 76,
  author: 140,
  date: 140,
};

const MIN_HISTORY_COLUMN_WIDTHS: Record<HistoryColumnId, number> = {
  graph: 56,
  description: 140,
  hash: 60,
  author: 80,
  date: 96,
};

const IS_DEV = import.meta.env.DEV;
const STORAGE_TABS_KEY = IS_DEV ? "cdgit.dev.openTabs" : "easygit.openTabs";
const STORAGE_ACTIVE_KEY = IS_DEV ? "cdgit.dev.activeRepoPath" : "easygit.activeRepoPath";
const STORAGE_RECENT_KEY = IS_DEV ? "cdgit.dev.recentRepos" : "easygit.recentRepos";
const STORAGE_THEME_KEY = IS_DEV ? "cdgit.dev.theme" : "cdgit.theme";
const STORAGE_MONO_FONT_KEY = IS_DEV ? "cdgit.dev.monoFont" : "cdgit.monoFont";
const STORAGE_AUTO_CHECK_UPDATES_KEY = IS_DEV
  ? "cdgit.dev.autoCheckUpdates"
  : "cdgit.autoCheckUpdates";
const STORAGE_EXTERNAL_EDITOR_KEY = IS_DEV
  ? "cdgit.dev.externalEditor"
  : "cdgit.externalEditor";
const STORAGE_GRAPH_ORDER_KEY = IS_DEV ? "cdgit.dev.graphOrder" : "cdgit.graphOrder";
const STORAGE_GRAPH_LANES_KEY = IS_DEV ? "cdgit.dev.graphLanes" : "cdgit.graphLanes";
const STORAGE_HISTORY_COLUMNS_KEY = IS_DEV ? "cdgit.dev.historyColumns" : "cdgit.historyColumns";
const STORAGE_HISTORY_COL_WIDTHS_KEY = IS_DEV ? "cdgit.dev.historyColWidths" : "cdgit.historyColWidths";
const STORAGE_SIDEBAR_STATE_KEY = IS_DEV ? "cdgit.dev.sidebarState" : "cdgit.sidebarState";
const STORAGE_DEFAULT_REMOTES_KEY = IS_DEV ? "cdgit.dev.defaultRemotes" : "cdgit.defaultRemotes";
const STORAGE_SIDEBAR_WIDTH_KEY = IS_DEV ? "cdgit.dev.sidebarWidth" : "cdgit.sidebarWidth";
const DEFAULT_SIDEBAR_WIDTH = 224;
const MIN_SIDEBAR_WIDTH = 170;
const MAX_SIDEBAR_WIDTH = 520;
const HISTORY_ROW_HEIGHT = 20;
const HISTORY_OVERSCAN = 15;
const INITIAL_COMMIT_LIMIT = 200;
const COMMIT_PAGE_STEP = 300;

function getRepoFolderName(repoPath: string): string {
  const cleaned = repoPath.replace(/[\\/]+$/, "");
  const parts = cleaned.split(/[\\/]/);
  return parts[parts.length - 1] || repoPath;
}

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function App() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === "dark" || saved === "light" || saved === "system") {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return "dark";
  });

  const [monoFont, setMonoFont] = useState<MonoFontId>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_MONO_FONT_KEY);
      if (MONO_FONT_OPTIONS.some((opt) => opt.id === saved)) {
        return saved as MonoFontId;
      }
    } catch {
      // ignore storage errors
    }
    return "jetbrains-mono";
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MONO_FONT_KEY, monoFont);
    } catch {
      // ignore storage errors
    }
    const selected =
      MONO_FONT_OPTIONS.find((opt) => opt.id === monoFont) ?? MONO_FONT_OPTIONS[0];
    document.documentElement.style.setProperty("--app-mono-font", selected.family);
  }, [monoFont]);

  const [graphOrder, setGraphOrder] = useState<GraphOrder>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_GRAPH_ORDER_KEY);
      if (saved === "date" || saved === "topo") {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return "date";
  });
  const graphOrderRef = useRef<GraphOrder>(graphOrder);

  const [graphLanes, setGraphLanes] = useState<GraphLanesMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_GRAPH_LANES_KEY);
      if (saved === "fixed" || saved === "compact") {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return "fixed";
  });
  const graphLanesRef = useRef<GraphLanesMode>(graphLanes);

  const historyScrollRef = useRef<HTMLDivElement | null>(null);
  const commitLimitRef = useRef<number>(INITIAL_COMMIT_LIMIT);
  const isLoadingMoreCommitsRef = useRef<boolean>(false);
  const [hasMoreCommits, setHasMoreCommits] = useState<boolean>(true);
  const [isLoadingMoreCommits, setIsLoadingMoreCommits] = useState<boolean>(false);
  const [historyScrollTop, setHistoryScrollTop] = useState<number>(0);
  const [historyViewportHeight, setHistoryViewportHeight] = useState<number>(500);
  const [scrollTargetHash, setScrollTargetHash] = useState<string | null>(null);
  const [jumpingTarget, setJumpingTarget] = useState<{ label: string; tagName?: string } | null>(null);

  // History search & filter state
  const [historyFilterQuery, setHistoryFilterQuery] = useState<string>("");
  const [historyFilterField, setHistoryFilterField] = useState<CommitFilterField>("all");
  const [isFilteringCommits, setIsFilteringCommits] = useState<boolean>(false);
  const historyFilterRef = useRef<CommitFilter | null>(null);
  const historyFilterReqIdRef = useRef<number>(0);
  const historySearchInputRef = useRef<HTMLInputElement | null>(null);

  const getActiveCommitFilter = useCallback((): CommitFilter | null => {
    const f = historyFilterRef.current;
    return f && f.query.trim() ? f : null;
  }, []);

  const reloadGraphOnly = async (nextOrder: GraphOrder, nextLanes: GraphLanesMode) => {
    const targetPath = activeRepoPathRef.current;
    if (!targetPath) return;
    try {
      const requestedLimit = commitLimitRef.current;
      const activeFilter = getActiveCommitFilter();
      const repoCommits = await getCommitGraph(
        targetPath,
        requestedLimit,
        nextOrder,
        nextLanes === "compact",
        activeFilter,
      );
      if (
        activeRepoPathRef.current === targetPath &&
        graphOrderRef.current === nextOrder &&
        graphLanesRef.current === nextLanes
      ) {
        setCommits(repoCommits);
        const realCount = repoCommits.filter((c) => c.hash !== "uncommitted").length;
        setHasMoreCommits(realCount >= requestedLimit);
      }
    } catch (err) {
      setError(String(err));
    }
  };

  const handleGraphOrderChange = async (nextOrder: GraphOrder) => {
    if (nextOrder === graphOrderRef.current) return;
    graphOrderRef.current = nextOrder;
    setGraphOrder(nextOrder);
    try {
      localStorage.setItem(STORAGE_GRAPH_ORDER_KEY, nextOrder);
    } catch {
      // ignore storage errors
    }
    await reloadGraphOnly(nextOrder, graphLanesRef.current);
  };

  const handleGraphLanesChange = async (nextLanes: GraphLanesMode) => {
    if (nextLanes === graphLanesRef.current) return;
    graphLanesRef.current = nextLanes;
    setGraphLanes(nextLanes);
    try {
      localStorage.setItem(STORAGE_GRAPH_LANES_KEY, nextLanes);
    } catch {
      // ignore storage errors
    }
    await reloadGraphOnly(graphOrderRef.current, nextLanes);
  };

  const [historyColumns, setHistoryColumns] = useState<HistoryColumnId[]>(() => {
    const saved = readJsonStorage<unknown>(STORAGE_HISTORY_COLUMNS_KEY, null);
    if (
      Array.isArray(saved) &&
      saved.length === DEFAULT_HISTORY_COLUMNS.length &&
      DEFAULT_HISTORY_COLUMNS.every((id) => saved.includes(id))
    ) {
      return saved as HistoryColumnId[];
    }
    return DEFAULT_HISTORY_COLUMNS;
  });

  const [historyColumnWidths, setHistoryColumnWidths] = useState<Record<HistoryColumnId, number>>(() => {
    const saved = readJsonStorage<Record<string, unknown>>(STORAGE_HISTORY_COL_WIDTHS_KEY, {});
    const merged = { ...DEFAULT_HISTORY_COLUMN_WIDTHS };
    for (const id of DEFAULT_HISTORY_COLUMNS) {
      const val = saved?.[id];
      if (typeof val === "number" && Number.isFinite(val)) {
        merged[id] = Math.max(MIN_HISTORY_COLUMN_WIDTHS[id], Math.round(val));
      }
    }
    return merged;
  });

  const historyColHeaderRefs = useRef<Map<HistoryColumnId, HTMLTableCellElement>>(new Map());
  const historyColumnWidthsRef = useRef(historyColumnWidths);
  historyColumnWidthsRef.current = historyColumnWidths;
  const [draggingHistoryCol, setDraggingHistoryCol] = useState<HistoryColumnId | null>(null);
  const [historyColDropIndicator, setHistoryColDropIndicator] = useState<{
    colId: HistoryColumnId;
    side: "left" | "right";
  } | null>(null);

  const [sidebarStatesByRepo, setSidebarStatesByRepo] = useState<Record<string, RepoSidebarState>>(() => {
    const saved = readJsonStorage<Record<string, RepoSidebarState>>(STORAGE_SIDEBAR_STATE_KEY, {});
    return saved && typeof saved === "object" ? saved : {};
  });

  const [defaultRemotesByRepo, setDefaultRemotesByRepo] = useState<Record<string, string>>(() => {
    const saved = readJsonStorage<Record<string, string>>(STORAGE_DEFAULT_REMOTES_KEY, {});
    return saved && typeof saved === "object" ? saved : {};
  });

  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_SIDEBAR_WIDTH_KEY);
      if (raw) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          return Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, Math.round(parsed)));
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SIDEBAR_WIDTH;
  });
  const sidebarWidthRef = useRef(sidebarWidth);
  sidebarWidthRef.current = sidebarWidth;

  const handleSidebarResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidthRef.current;
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    let latestWidth = startWidth;

    const onMouseMove = (ev: MouseEvent) => {
      latestWidth = Math.max(
        MIN_SIDEBAR_WIDTH,
        Math.min(MAX_SIDEBAR_WIDTH, Math.round(startWidth + (ev.clientX - startX))),
      );
      setSidebarWidth(latestWidth);
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      try {
        localStorage.setItem(STORAGE_SIDEBAR_WIDTH_KEY, String(latestWidth));
      } catch {
        // ignore storage errors
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  const handleHistoryColumnResizeStart = (
    e: React.MouseEvent,
    colId: HistoryColumnId,
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const colIdx = historyColumns.indexOf(colId);
    const nextColId = colIdx >= 0 ? historyColumns[colIdx + 1] : undefined;
    if (!nextColId) return;

    const startX = e.clientX;
    // Snapshot every column's current rendered pixel width so non-adjacent columns stay locked
    const snapshotWidths = { ...historyColumnWidthsRef.current };
    for (const id of historyColumns) {
      const el = historyColHeaderRefs.current.get(id);
      if (el) {
        snapshotWidths[id] = Math.round(el.getBoundingClientRect().width);
      }
    }

    const startLeft = snapshotWidths[colId];
    const startRight = snapshotWidths[nextColId];
    const minLeft = MIN_HISTORY_COLUMN_WIDTHS[colId];
    const minRight = MIN_HISTORY_COLUMN_WIDTHS[nextColId];

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    let latestWidths = { ...snapshotWidths };

    const onMouseMove = (ev: MouseEvent) => {
      const rawDx = ev.clientX - startX;
      const clampedDx = Math.max(
        -(startLeft - minLeft),
        Math.min(startRight - minRight, rawDx),
      );
      const nextLeft = Math.round(startLeft + clampedDx);
      const nextRight = Math.round(startRight - clampedDx);

      latestWidths = {
        ...snapshotWidths,
        [colId]: nextLeft,
        [nextColId]: nextRight,
      };
      setHistoryColumnWidths(latestWidths);
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      try {
        localStorage.setItem(STORAGE_HISTORY_COL_WIDTHS_KEY, JSON.stringify(latestWidths));
      } catch {
        // ignore storage errors
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  const handleHistoryColumnDragStart = (
    e: React.MouseEvent,
    colId: HistoryColumnId,
  ) => {
    if (e.button !== 0) return;
    const startX = e.clientX;
    let isDragging = false;
    let currentIndicator: { colId: HistoryColumnId; side: "left" | "right" } | null = null;
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;

    const onMouseMove = (ev: MouseEvent) => {
      if (!isDragging && Math.abs(ev.clientX - startX) > 5) {
        isDragging = true;
        setDraggingHistoryCol(colId);
        document.body.style.cursor = "grabbing";
        document.body.style.userSelect = "none";
      }
      if (!isDragging) return;

      let bestTarget: { colId: HistoryColumnId; side: "left" | "right" } | null = null;
      for (const candidate of historyColumns) {
        const el = historyColHeaderRefs.current.get(candidate);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (ev.clientX >= rect.left && ev.clientX <= rect.right) {
          const mid = rect.left + rect.width / 2;
          bestTarget = {
            colId: candidate,
            side: ev.clientX < mid ? "left" : "right",
          };
          break;
        }
      }
      if (!bestTarget && historyColumns.length > 0) {
        const firstEl = historyColHeaderRefs.current.get(historyColumns[0]);
        const lastEl = historyColHeaderRefs.current.get(historyColumns[historyColumns.length - 1]);
        if (firstEl && ev.clientX < firstEl.getBoundingClientRect().left) {
          bestTarget = { colId: historyColumns[0], side: "left" };
        } else if (lastEl && ev.clientX > lastEl.getBoundingClientRect().right) {
          bestTarget = { colId: historyColumns[historyColumns.length - 1], side: "right" };
        }
      }

      if (bestTarget && bestTarget.colId === colId) {
        bestTarget = null;
      }
      currentIndicator = bestTarget;
      setHistoryColDropIndicator(bestTarget);
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      if (isDragging) {
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        if (currentIndicator) {
          const { colId: targetId, side } = currentIndicator;
          setHistoryColumns((prev) => {
            const without = prev.filter((id) => id !== colId);
            const targetIdx = without.indexOf(targetId);
            if (targetIdx === -1) return prev;
            const insertIdx = side === "left" ? targetIdx : targetIdx + 1;
            without.splice(insertIdx, 0, colId);
            try {
              localStorage.setItem(STORAGE_HISTORY_COLUMNS_KEY, JSON.stringify(without));
            } catch {
              // ignore storage errors
            }
            return without;
          });
        }
      }
      setDraggingHistoryCol(null);
      setHistoryColDropIndicator(null);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_THEME_KEY, themeMode);
    } catch {
      // ignore storage errors
    }

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const resolved =
        themeMode === "system"
          ? mediaQuery.matches
            ? "dark"
            : "light"
          : themeMode;
      document.documentElement.dataset.theme = resolved;
    };

    applyTheme();

    if (themeMode === "system") {
      mediaQuery.addEventListener("change", applyTheme);
      return () => mediaQuery.removeEventListener("change", applyTheme);
    }
  }, [themeMode]);

  const [autoCheckUpdates, setAutoCheckUpdates] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_AUTO_CHECK_UPDATES_KEY);
      if (saved === "false") return false;
      if (saved === "true") return true;
    } catch {
      // ignore storage errors
    }
    return true;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_AUTO_CHECK_UPDATES_KEY, String(autoCheckUpdates));
    } catch {
      // ignore storage errors
    }
  }, [autoCheckUpdates]);

  const [externalEditor, setExternalEditor] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_EXTERNAL_EDITOR_KEY) || "";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_EXTERNAL_EDITOR_KEY, externalEditor);
    } catch {
      // ignore storage errors
    }
  }, [externalEditor]);

  const [isAppSettingsOpen, setIsAppSettingsOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [gitAvailable, setGitAvailable] = useState<boolean | null>(null);
  const [gitVersion, setGitVersion] = useState<string | null>(null);
  const [checkingGit, setCheckingGit] = useState(false);
  const gitAvailableRef = useRef<boolean | null>(null);

  const [repoPath, setRepoPath] = useState("");
  const [summary, setSummary] = useState<RepoSummary | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [commits, setCommits] = useState<CommitWithGraph[]>([]);
  const [selectedCommit, setSelectedCommit] = useState<CommitWithGraph | null>(null);
  const [remotes, setRemotes] = useState<RemoteInfo[]>([]);
  const [aheadBehind, setAheadBehind] = useState<AheadBehind>({ ahead: 0, behind: 0 });
  const [stashes, setStashes] = useState<StashEntry[]>([]);
  const [tags, setTags] = useState<TagInfo[]>([]);

  // Modals & Remote Operations State
  const [isPullOpen, setIsPullOpen] = useState(false);
  const [isPushOpen, setIsPushOpen] = useState(false);
  const [isManageRemotesOpen, setIsManageRemotesOpen] = useState(false);
  const [isCreateBranchOpen, setIsCreateBranchOpen] = useState(false);
  const [isMergeOpen, setIsMergeOpen] = useState(false);
  const [isStashModalOpen, setIsStashModalOpen] = useState(false);
  const [isCreateTagOpen, setIsCreateTagOpen] = useState(false);
  const [isWorkflowOpen, setIsWorkflowOpen] = useState(false);
  const [isHooksOpen, setIsHooksOpen] = useState(false);
  const [tagTargetHash, setTagTargetHash] = useState<string | null>(null);
  const [selectedTagName, setSelectedTagName] = useState<string | null>(null);
  const [deleteTagTarget, setDeleteTagTarget] = useState<TagInfo | null>(null);
  const [deleteBranchTarget, setDeleteBranchTarget] = useState<Branch | null>(null);
  const [branchBaseCommit, setBranchBaseCommit] = useState<CommitWithGraph | null>(null);
  const [branchBaseOption, setBranchBaseOption] = useState<"head" | "commit">("head");
  const [resetTargetCommit, setResetTargetCommit] = useState<CommitWithGraph | null>(null);
  const [commitContextMenu, setCommitContextMenu] = useState<{
    x: number;
    y: number;
    commit: CommitWithGraph;
  } | null>(null);
  const [mergeSourceBranch, setMergeSourceBranch] = useState<string | null>(null);
  const [isAbortingMerge, setIsAbortingMerge] = useState(false);
  const [checkoutRemoteTarget, setCheckoutRemoteTarget] = useState<Branch | null>(null);
  const [confirmCheckoutTarget, setConfirmCheckoutTarget] = useState<
    | {
        kind: "local";
        branchName: string;
        conflictDetected: boolean;
        conflictDetails?: string;
      }
    | {
        kind: "remote";
        localBranch: string;
        remoteBranch: string;
        track: boolean;
        conflictDetected: boolean;
        conflictDetails?: string;
      }
    | null
  >(null);
  const [errorModal, setErrorModal] = useState<{ title: string; message: string } | null>(null);
  const [operationModal, setOperationModal] = useState<OperationModalState | null>(null);

  const showError = useCallback((title: string, message: string) => {
    setErrorModal({ title, message });
  }, []);

  const showToast = useCallback((message: string, type: "success" | "error" = "success", duration = 3500) => {
    setFetchToast({ message, type });
    setTimeout(() => setFetchToast(null), duration);
  }, []);
  const [isFetching, setIsFetching] = useState(false);
  const [fetchToast, setFetchToast] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const [refreshKey, setRefreshKey] = useState<number>(0);
  const inFlightRefreshRef = useRef<Promise<void> | null>(null);
  const activeRepoPathRef = useRef<string>("");

  // Active view: "history" (Commit DAG), "working_copy" (Staging & Commit), or "stash" (Stash preview)
  const [activeView, setActiveView] = useState<"history" | "working_copy" | "stash">("history");

  // File changes & Diff state for History View
  const [commitFiles, setCommitFiles] = useState<FileChange[]>([]);
  const [selectedFile, setSelectedFile] = useState<FileChange | null>(null);
  const [diffText, setDiffText] = useState<string | null>(null);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [loadingDiff, setLoadingDiff] = useState(false);

  // Stash preview state
  const [selectedStash, setSelectedStash] = useState<StashEntry | null>(null);
  const [stashFiles, setStashFiles] = useState<FileChange[]>([]);
  const [selectedStashFile, setSelectedStashFile] = useState<FileChange | null>(null);
  const [stashDiffText, setStashDiffText] = useState<string | null>(null);
  const [loadingStashFiles, setLoadingStashFiles] = useState(false);
  const [loadingStashDiff, setLoadingStashDiff] = useState(false);
  const [isStashOperating, setIsStashOperating] = useState(false);

  // Resizable panel sizes configured to match the user's layout by default:
  // - bottomHeightPercent: 50% (50/50 vertical split between commits table and bottom panels)
  // - fileListPercent: 42% (horizontal split: left column for commit info/files vs right for diff viewer)
  // - commitInfoPercent: 40% (vertical split inside left column: commit info vs file tree)
  const [bottomHeightPercent, setBottomHeightPercent] = useState<number>(50);
  const [fileListPercent, setFileListPercent] = useState<number>(42);
  const [commitInfoPercent, setCommitInfoPercent] = useState<number>(40);
  const [copiedHash, setCopiedHash] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadingRepoPath, setLoadingRepoPath] = useState<string | null>(null);
  const [loadingRepoName, setLoadingRepoName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openTabs, setOpenTabs] = useState<OpenRepoTab[]>(() =>
    readJsonStorage<OpenRepoTab[]>(STORAGE_TABS_KEY, []),
  );
  const [recentRepos, setRecentRepos] = useState<RecentRepo[]>(() =>
    readJsonStorage<RecentRepo[]>(STORAGE_RECENT_KEY, []),
  );
  const [isNewTabModalOpen, setIsNewTabModalOpen] = useState(false);
  const [isRepoMenuOpen, setIsRepoMenuOpen] = useState(false);
  const [isRepoSettingsOpen, setIsRepoSettingsOpen] = useState(false);
  const [draggingTabPath, setDraggingTabPath] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    index: number;
    side: "left" | "right";
  } | null>(null);
  const tabElementRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const justDraggedTabRef = useRef(false);
  const [invalidRepoPaths, setInvalidRepoPaths] = useState<Set<string>>(new Set());
  const [missingActiveRepoError, setMissingActiveRepoError] = useState<string | null>(null);

  const validateKnownRepos = useCallback(async (paths: string[]) => {
    const unique = Array.from(new Set(paths.map((p) => p.trim()).filter(Boolean)));
    if (unique.length === 0) return;

    const results = await Promise.all(
      unique.map(async (p) => {
        try {
          const ok = await isGitRepo(p);
          return { path: p, ok };
        } catch {
          return { path: p, ok: false };
        }
      }),
    );

    setInvalidRepoPaths((prev) => {
      const next = new Set(prev);
      for (const r of results) {
        const key = r.path.toLowerCase();
        if (r.ok) {
          next.delete(key);
        } else {
          next.add(key);
        }
      }
      return next;
    });
  }, []);

  function formatDate(timestamp: number) {
    if (!timestamp) return "—";
    const date = new Date(timestamp * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  async function loadRepository(
    path: string,
    options?: { switchEvenIfInvalid?: boolean; customName?: string },
  ) {
    if (!path.trim()) return false;
    activeRepoPathRef.current = path;
    const knownTabName = openTabs.find(
      (t) => t.path.toLowerCase() === path.toLowerCase(),
    )?.name;
    const knownRecentName = recentRepos.find(
      (r) => r.path.toLowerCase() === path.toLowerCase(),
    )?.name;
    setLoading(true);
    setLoadingRepoPath(path);
    setLoadingRepoName(
      options?.customName?.trim() ||
        knownTabName ||
        knownRecentName ||
        getRepoFolderName(path),
    );
    setError(null);
    setMissingActiveRepoError(null);

    try {
      commitLimitRef.current = INITIAL_COMMIT_LIMIT;
      setHasMoreCommits(true);
      historyFilterReqIdRef.current += 1;
      historyFilterRef.current = null;
      setHistoryFilterQuery("");
      setIsFilteringCommits(false);
      const repoSummary = await openRepository(path);
      const [repoBranches, repoCommits, repoRemotes, ab, repoStashes, repoTags] = await Promise.all([
        getBranches(path),
        getCommitGraph(path, INITIAL_COMMIT_LIMIT, graphOrderRef.current, graphLanesRef.current === "compact"),
        getRemotes(path).catch(() => []),
        getAheadBehind(path).catch(() => ({ ahead: 0, behind: 0 })),
        getStashes(path).catch(() => []),
        getTags(path).catch(() => []),
      ]);

      // Ignore stale load if user already switched to another tab
      if (activeRepoPathRef.current !== path) {
        return false;
      }

      const realCount = repoCommits.filter((c) => c.hash !== "uncommitted").length;
      setHasMoreCommits(realCount >= INITIAL_COMMIT_LIMIT);
      setHistoryScrollTop(0);
      if (historyScrollRef.current) {
        historyScrollRef.current.scrollTop = 0;
      }

      setSummary(repoSummary);
      setBranches(repoBranches);
      setCommits(repoCommits);
      setRemotes(repoRemotes);
      setAheadBehind(ab);
      setStashes(repoStashes);
      setTags(repoTags);
      setSelectedTagName(null);
      setSelectedStash(null);
      setStashFiles([]);
      setSelectedStashFile(null);
      setStashDiffText(null);
      setRepoPath(path);
      setRefreshKey((k) => k + 1);

      setInvalidRepoPaths((prev) => {
        const key = path.toLowerCase();
        if (!prev.has(key)) return prev;
        const next = new Set(prev);
        next.delete(key);
        return next;
      });

      const existingTab = openTabs.find(
        (t) => t.path.toLowerCase() === path.toLowerCase(),
      );
      const resolvedName =
        options?.customName?.trim() ||
        existingTab?.name ||
        repoSummary.name ||
        getRepoFolderName(path);

      setOpenTabs((prev) => {
        const exists = prev.some((t) => t.path.toLowerCase() === path.toLowerCase());
        const next = exists
          ? prev.map((t) =>
              t.path.toLowerCase() === path.toLowerCase()
                ? { path, name: resolvedName }
                : t,
            )
          : [...prev, { path, name: resolvedName }];
        localStorage.setItem(STORAGE_TABS_KEY, JSON.stringify(next));
        return next;
      });

      setRecentRepos((prev) => {
        const filtered = prev.filter(
          (r) => r.path.toLowerCase() !== path.toLowerCase(),
        );
        const next = [
          { path, name: resolvedName, lastOpened: Date.now() },
          ...filtered,
        ].slice(0, 15);
        localStorage.setItem(STORAGE_RECENT_KEY, JSON.stringify(next));
        return next;
      });

      localStorage.setItem(STORAGE_ACTIVE_KEY, path);

      if (repoCommits.length > 0) {
        const firstRealCommit = repoCommits.find((c) => c.hash !== "uncommitted") || null;
        setSelectedCommit(firstRealCommit);
      } else {
        setSelectedCommit(null);
        setCommitFiles([]);
        setSelectedFile(null);
        setDiffText(null);
      }
      return true;
    } catch (err: unknown) {
      const msg = typeof err === "string" ? err : String(err);
      setInvalidRepoPaths((prev) => {
        const next = new Set(prev);
        next.add(path.toLowerCase());
        return next;
      });

      if (options?.switchEvenIfInvalid) {
        setRepoPath(path);
        setSummary(null);
        setBranches([]);
        setCommits([]);
        setRemotes([]);
        setStashes([]);
        setTags([]);
        setSelectedCommit(null);
        setMissingActiveRepoError(msg);
        localStorage.setItem(STORAGE_ACTIVE_KEY, path);
      } else {
        showError("Failed to Open Repository", msg);
      }
      return false;
    } finally {
      setLoading(false);
      setLoadingRepoPath(null);
      setLoadingRepoName(null);
    }
  }

  async function handleSelectRecentRepo(rec: RecentRepo) {
    const valid = await isGitRepo(rec.path).catch(() => false);
    if (!valid) {
      setInvalidRepoPaths((prev) => {
        const next = new Set(prev);
        next.add(rec.path.toLowerCase());
        return next;
      });

      const removeIt = await ask(
        `The repository '${rec.name}' could not be found at:\n${rec.path}\n\nDo you want to remove it from Recent Repositories?`,
        {
          title: "Repository Not Found",
          kind: "warning",
          okLabel: "Remove from Recent",
          cancelLabel: "Keep",
        },
      );

      if (removeIt) {
        setRecentRepos((prev) => {
          const next = prev.filter((r) => r.path.toLowerCase() !== rec.path.toLowerCase());
          localStorage.setItem(STORAGE_RECENT_KEY, JSON.stringify(next));
          return next;
        });
      }
      return;
    }

    await loadRepository(rec.path, { customName: rec.name });
  }

  async function handleCloneRepository(
    url: string,
    destPath: string,
    repoName: string,
  ) {
    setOperationModal({
      status: "running",
      title: "Clone Repository",
      message: `Cloning '${repoName}' from ${url}...`,
    });

    try {
      const output = await cloneRepository(url, destPath);
      await loadRepository(destPath, { customName: repoName });
      setOperationModal({
        status: "success",
        title: "Repository Cloned",
        message: `Repository '${repoName}' cloned successfully.`,
        output,
      });
    } catch (err: unknown) {
      setOperationModal(null);
      const msg = typeof err === "string" ? err : String(err);
      showError("Clone Repository Error", msg);
    }
  }

  async function handleCreateRepository(
    destPath: string,
    repoName: string,
    initialBranch: string,
  ) {
    setOperationModal({
      status: "running",
      title: "Create Repository",
      message: `Initializing '${repoName}' on branch '${initialBranch}'...`,
    });

    try {
      const output = await initRepository(destPath, initialBranch);
      await loadRepository(destPath, { customName: repoName });
      setOperationModal({
        status: "success",
        title: "Repository Created",
        message: `Created Git repository '${repoName}' successfully.`,
        output,
      });
    } catch (err: unknown) {
      setOperationModal(null);
      const msg = typeof err === "string" ? err : String(err);
      showError("Create Repository Error", msg);
    }
  }

  async function handleCloseTab(tabPath: string, e: React.MouseEvent) {
    e.stopPropagation();
    const remaining = openTabs.filter((t) => t.path !== tabPath);
    setOpenTabs(remaining);
    localStorage.setItem(STORAGE_TABS_KEY, JSON.stringify(remaining));

    if (repoPath === tabPath) {
      if (remaining.length > 0) {
        await loadRepository(remaining[remaining.length - 1].path, {
          switchEvenIfInvalid: true,
        });
      } else {
        activeRepoPathRef.current = "";
        setRepoPath("");
        localStorage.removeItem(STORAGE_ACTIVE_KEY);
        setSummary(null);
        setBranches([]);
        setCommits([]);
        setSelectedCommit(null);
        setRemotes([]);
        setAheadBehind({ ahead: 0, behind: 0 });
        setStashes([]);
        setTags([]);
        setSelectedStash(null);
        setMissingActiveRepoError(null);
        setError(null);
      }
    }
  }

  function handleRemoveRecent(targetPath: string, e: React.MouseEvent) {
    e.stopPropagation();
    setRecentRepos((prev) => {
      const next = prev.filter((r) => r.path !== targetPath);
      localStorage.setItem(STORAGE_RECENT_KEY, JSON.stringify(next));
      return next;
    });
  }

  function handleClearRecents() {
    setRecentRepos([]);
    localStorage.removeItem(STORAGE_RECENT_KEY);
  }

  function handleRenameRepoTitle(newTitle: string) {
    const trimmed = newTitle.trim();
    if (!trimmed || !repoPath) return;

    setOpenTabs((prev) => {
      const next = prev.map((t) =>
        t.path.toLowerCase() === repoPath.toLowerCase()
          ? { ...t, name: trimmed }
          : t,
      );
      localStorage.setItem(STORAGE_TABS_KEY, JSON.stringify(next));
      return next;
    });

    setRecentRepos((prev) => {
      const next = prev.map((r) =>
        r.path.toLowerCase() === repoPath.toLowerCase()
          ? { ...r, name: trimmed }
          : r,
      );
      localStorage.setItem(STORAGE_RECENT_KEY, JSON.stringify(next));
      return next;
    });
  }

  // When a commit is selected in History, load its changed files
  useEffect(() => {
    if (!selectedCommit || !repoPath) {
      setCommitFiles([]);
      setSelectedFile(null);
      setDiffText(null);
      return;
    }

    let isCancelled = false;
    async function fetchFiles() {
      setLoadingFiles(true);
      try {
        const parent = selectedCommit?.parents[0] || null;
        const files = await getCommitFiles(repoPath, selectedCommit!.hash, parent);
        if (!isCancelled) {
          setCommitFiles(files);
          if (files.length > 0) {
            setSelectedFile(files[0]);
          } else {
            setSelectedFile(null);
            setDiffText(null);
          }
        }
      } catch (err) {
        if (!isCancelled) {
          console.error("Error loading commit files:", err);
          setCommitFiles([]);
          setSelectedFile(null);
          setDiffText(null);
        }
      } finally {
        if (!isCancelled) setLoadingFiles(false);
      }
    }

    fetchFiles();
    return () => {
      isCancelled = true;
    };
  }, [selectedCommit?.hash, repoPath]);

  // When a file is selected in History, load its diff
  useEffect(() => {
    if (!selectedCommit || !selectedFile || !repoPath) {
      setDiffText(null);
      return;
    }

    let isCancelled = false;
    async function fetchDiff() {
      setLoadingDiff(true);
      try {
        const parent = selectedCommit?.parents[0] || null;
        const diff = await getCommitFileDiff(
          repoPath,
          selectedCommit!.hash,
          selectedFile!.path,
          parent,
        );
        if (!isCancelled) {
          setDiffText(diff);
        }
      } catch (err) {
        if (!isCancelled) {
          console.error("Error loading diff:", err);
          setDiffText("Error loading file diff.");
        }
      } finally {
        if (!isCancelled) setLoadingDiff(false);
      }
    }

    fetchDiff();
    return () => {
      isCancelled = true;
    };
  }, [selectedCommit?.hash, selectedFile?.path, repoPath]);

  // When a stash is selected, load its changed files
  useEffect(() => {
    if (!selectedStash || !repoPath) {
      setStashFiles([]);
      setSelectedStashFile(null);
      setStashDiffText(null);
      return;
    }

    let isCancelled = false;
    async function fetchStashFiles() {
      setLoadingStashFiles(true);
      try {
        const files = await getStashFiles(repoPath, selectedStash!.reference);
        if (!isCancelled) {
          setStashFiles(files);
          if (files.length > 0) {
            setSelectedStashFile(files[0]);
          } else {
            setSelectedStashFile(null);
            setStashDiffText(null);
          }
        }
      } catch (err) {
        if (!isCancelled) {
          console.error("Error loading stash files:", err);
          setStashFiles([]);
          setSelectedStashFile(null);
          setStashDiffText(null);
        }
      } finally {
        if (!isCancelled) setLoadingStashFiles(false);
      }
    }

    fetchStashFiles();
    return () => {
      isCancelled = true;
    };
  }, [selectedStash?.reference, selectedStash?.hash, repoPath]);

  // When a file is selected inside Stash preview, load its diff
  useEffect(() => {
    if (!selectedStash || !selectedStashFile || !repoPath) {
      setStashDiffText(null);
      return;
    }

    let isCancelled = false;
    async function fetchStashDiff() {
      setLoadingStashDiff(true);
      try {
        const diff = await getStashFileDiff(
          repoPath,
          selectedStash!.reference,
          selectedStashFile!.path,
        );
        if (!isCancelled) {
          setStashDiffText(diff);
        }
      } catch (err) {
        if (!isCancelled) {
          console.error("Error loading stash diff:", err);
          setStashDiffText("Error loading stash file diff.");
        }
      } finally {
        if (!isCancelled) setLoadingStashDiff(false);
      }
    }

    fetchStashDiff();
    return () => {
      isCancelled = true;
    };
  }, [selectedStash?.reference, selectedStash?.hash, selectedStashFile?.path, repoPath]);

  const initializeSavedRepositories = useCallback(() => {
    const savedActive = localStorage.getItem(STORAGE_ACTIVE_KEY);
    const savedTabs = readJsonStorage<OpenRepoTab[]>(STORAGE_TABS_KEY, []);
    const savedRecent = readJsonStorage<RecentRepo[]>(STORAGE_RECENT_KEY, []);
    const initialPath = savedActive || savedTabs[0]?.path || "";

    validateKnownRepos([
      ...savedTabs.map((t) => t.path),
      ...savedRecent.map((r) => r.path),
    ]);

    if (initialPath) {
      loadRepository(initialPath, { switchEvenIfInvalid: true });
    }
  }, []);

  const verifyGitAvailability = useCallback(async (): Promise<boolean> => {
    setCheckingGit(true);
    try {
      const version = await checkGitInstalled();
      const wasUnavailable = gitAvailableRef.current === false;
      const available = version !== null;
      gitAvailableRef.current = available;
      setGitAvailable(available);
      setGitVersion(version);
      if (available && wasUnavailable) {
        if (activeRepoPathRef.current) {
          loadRepository(activeRepoPathRef.current, { switchEvenIfInvalid: true });
        } else {
          initializeSavedRepositories();
        }
      }
      return available;
    } catch {
      gitAvailableRef.current = false;
      setGitAvailable(false);
      setGitVersion(null);
      return false;
    } finally {
      setCheckingGit(false);
    }
  }, [initializeSavedRepositories]);

  // Verify Git is installed on startup before loading repositories
  useEffect(() => {
    verifyGitAvailability().then((available) => {
      if (available) {
        initializeSavedRepositories();
      }
    });
  }, []);

  // Silent background check for app updates via GitHub Releases (when enabled in settings)
  useEffect(() => {
    if (!autoCheckUpdates) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      checkForUpdates()
        .then((info) => {
          if (!cancelled && info.hasUpdate) {
            setUpdateInfo(info);
          }
        })
        .catch(() => {
          // Silently ignore network or API errors on startup
        });
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  // Re-validate tabs & recent repos when opening the New Tab modal
  useEffect(() => {
    if (!isNewTabModalOpen) return;
    validateKnownRepos([
      ...openTabs.map((t) => t.path),
      ...recentRepos.map((r) => r.path),
    ]);
  }, [isNewTabModalOpen, openTabs, recentRepos, validateKnownRepos]);

  const lastFocusRefreshRef = useRef<number>(0);

  const refreshAll = useCallback(async (force = false, bumpRefreshKey = true) => {
    const targetPath = repoPath;
    if (!targetPath) return;
    if (inFlightRefreshRef.current) {
      if (!force) {
        return inFlightRefreshRef.current;
      }
      await inFlightRefreshRef.current;
    }

    const promise = (async () => {
      try {
        const requestedLimit = commitLimitRef.current;
        const activeFilter = getActiveCommitFilter();
        const [repoSummary, repoBranches, repoCommits, repoRemotes, ab, repoStashes, repoTags] = await Promise.all([
          openRepository(targetPath),
          getBranches(targetPath),
          getCommitGraph(
            targetPath,
            requestedLimit,
            graphOrderRef.current,
            graphLanesRef.current === "compact",
            activeFilter,
          ),
          getRemotes(targetPath).catch(() => []),
          getAheadBehind(targetPath).catch(() => ({ ahead: 0, behind: 0 })),
          getStashes(targetPath).catch(() => []),
          getTags(targetPath).catch(() => []),
        ]);

        // Discard stale refresh if the active repository tab changed while fetching
        if (activeRepoPathRef.current !== targetPath) {
          return;
        }

        const realCount = repoCommits.filter((c) => c.hash !== "uncommitted").length;
        setHasMoreCommits(realCount >= requestedLimit);

        setSummary(repoSummary);
        setBranches(repoBranches);
        setCommits(repoCommits);
        setRemotes(repoRemotes);
        setAheadBehind(ab);
        setStashes(repoStashes);
        setTags(repoTags);
        if (bumpRefreshKey) {
          setRefreshKey((k) => k + 1);
        }

        setSelectedStash((prev) => {
          if (!prev) return null;
          return repoStashes.find((s) => s.hash === prev.hash) || null;
        });

        setSelectedCommit((prev) => {
          if (!prev) {
            return repoCommits.find((c) => c.hash !== "uncommitted") || null;
          }
          const matching = repoCommits.find((c) => c.hash === prev.hash);
          return matching || repoCommits.find((c) => c.hash !== "uncommitted") || null;
        });
      } catch (err) {
        console.error("Auto-refresh error:", err);
      } finally {
        inFlightRefreshRef.current = null;
      }
    })();

    inFlightRefreshRef.current = promise;
    return promise;
  }, [repoPath]);

  // Auto-refresh when window regains focus or becomes visible (with cooldown)
  useEffect(() => {
    const FOCUS_REFRESH_COOLDOWN_MS = 5000;

    const handleCheckAndRefresh = async () => {
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < FOCUS_REFRESH_COOLDOWN_MS) {
        return;
      }
      lastFocusRefreshRef.current = now;

      const available =
        gitAvailableRef.current === true ? true : await verifyGitAvailability();
      if (available && activeRepoPathRef.current) {
        refreshAll();
      }
    };

    const handleFocus = () => {
      void handleCheckAndRefresh();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void handleCheckAndRefresh();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [repoPath, refreshAll, verifyGitAvailability]);

  // When a commit finishes in WorkingCopyView, reload repo and show the graph
  const handleCommitSuccess = () => {
    refreshAll();
    setActiveView("history");
  };

  const handleSwitchToHistory = useCallback(() => {
    setActiveView("history");
    refreshAll();
  }, [refreshAll]);

  const runOperation = useCallback(
    async <T,>(options: {
      title: string;
      runningMessage: string;
      errorTitle: string;
      showResultModal?: boolean;
      successTitle?: string;
      getSuccessMessage?: (result: T) => string;
      getOutput?: (result: T) => string | undefined;
      action: () => Promise<T>;
    }): Promise<T | undefined> => {
      setOperationModal({
        status: "running",
        title: options.title,
        message: options.runningMessage,
      });

      try {
        const result = await options.action();
        await refreshAll(true);

        if (options.showResultModal) {
          setOperationModal({
            status: "success",
            title: options.successTitle || options.title,
            message: options.getSuccessMessage
              ? options.getSuccessMessage(result)
              : "Operation completed successfully.",
            output: options.getOutput ? options.getOutput(result) : undefined,
          });
        } else {
          setOperationModal(null);
          if (options.getSuccessMessage) {
            showToast(options.getSuccessMessage(result), "success");
          }
        }
        return result;
      } catch (err: unknown) {
        await refreshAll(true);
        setOperationModal(null);
        const msg = typeof err === "string" ? err : String(err);
        showError(options.errorTitle, msg);
        return undefined;
      }
    },
    [refreshAll, showError, showToast],
  );

  useEffect(() => {
    const closeMenu = () => {
      setCommitContextMenu(null);
      setIsRepoMenuOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCommitContextMenu(null);
        setIsRepoMenuOpen(false);
      }
    };
    window.addEventListener("click", closeMenu);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("click", closeMenu);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleOpenCreateTag = (explicitHash?: string | null) => {
    const target =
      explicitHash !== undefined
        ? explicitHash
        : selectedCommit && selectedCommit.hash !== "uncommitted"
        ? selectedCommit.hash
        : null;
    setTagTargetHash(target);
    setIsCreateTagOpen(true);
  };

  const handleCheckoutCommit = async (commit: CommitWithGraph) => {
    if (!repoPath) return;
    const confirmed = await ask(
      `Check out commit ${commit.short_hash} ("${commit.summary}")?\n\nThis will put your repository into a detached HEAD state.`,
      {
        title: "Checkout Commit",
        kind: "warning",
        okLabel: "Checkout",
        cancelLabel: "Cancel",
      },
    );
    if (!confirmed) return;

    await runOperation({
      title: "Checkout Commit",
      runningMessage: `Checking out commit ${commit.short_hash}...`,
      errorTitle: "Checkout Commit Error",
      showResultModal: false,
      getSuccessMessage: () => `Checked out commit ${commit.short_hash} (detached HEAD).`,
      action: () => checkoutCommit(repoPath, commit.hash),
    });
  };

  const handleCreateBranchFromCommit = (commit: CommitWithGraph) => {
    setBranchBaseCommit(commit);
    setBranchBaseOption("commit");
    setIsCreateBranchOpen(true);
  };

  const handleCherryPickCommit = async (commit: CommitWithGraph) => {
    if (!repoPath) return;
    const confirmed = await ask(
      `Cherry-pick commit ${commit.short_hash} ("${commit.summary}") onto '${summary?.current_branch || "HEAD"}'?`,
      {
        title: "Cherry-pick Commit",
        kind: "info",
        okLabel: "Cherry-pick",
        cancelLabel: "Cancel",
      },
    );
    if (!confirmed) return;

    const res = await runOperation({
      title: "Cherry-pick Commit",
      runningMessage: `Cherry-picking ${commit.short_hash}...`,
      errorTitle: "Cherry-pick Error",
      showResultModal: true,
      successTitle: "Cherry-pick Completed",
      getSuccessMessage: (r) =>
        r.status === "conflict"
          ? `Cherry-pick resulted in conflicts in ${r.conflicts.length} file(s). Please resolve them in File Status.`
          : `Cherry-picked ${commit.short_hash} successfully.`,
      getOutput: (r) => (r.status === "conflict" ? r.conflicts.join("\n") : r.message),
      action: () => cherryPickCommit(repoPath, commit.hash),
    });

    if (res?.status === "conflict") {
      setActiveView("working_copy");
    }
  };

  const handleRevertCommit = async (commit: CommitWithGraph) => {
    if (!repoPath) return;
    const confirmed = await ask(
      `Revert commit ${commit.short_hash} ("${commit.summary}")?\n\nThis will create a new commit that undoes the changes introduced by ${commit.short_hash}.`,
      {
        title: "Revert Commit",
        kind: "warning",
        okLabel: "Revert",
        cancelLabel: "Cancel",
      },
    );
    if (!confirmed) return;

    const res = await runOperation({
      title: "Revert Commit",
      runningMessage: `Reverting ${commit.short_hash}...`,
      errorTitle: "Revert Commit Error",
      showResultModal: true,
      successTitle: "Commit Reverted",
      getSuccessMessage: (r) =>
        r.status === "conflict"
          ? `Revert resulted in conflicts in ${r.conflicts.length} file(s). Please resolve them in File Status.`
          : `Reverted ${commit.short_hash} successfully.`,
      getOutput: (r) => (r.status === "conflict" ? r.conflicts.join("\n") : r.message),
      action: () => revertCommit(repoPath, commit.hash),
    });

    if (res?.status === "conflict") {
      setActiveView("working_copy");
    }
  };

  const handleConfirmResetCommit = async (
    commit: CommitWithGraph,
    mode: "soft" | "mixed" | "hard",
  ) => {
    if (!repoPath) return;
    await runOperation({
      title: "Reset Branch",
      runningMessage: `Resetting (${mode}) to ${commit.short_hash}...`,
      errorTitle: "Reset Error",
      showResultModal: true,
      successTitle: "Reset Completed",
      getSuccessMessage: () => `Branch reset (${mode}) to ${commit.short_hash}.`,
      getOutput: (out) => out,
      action: () => resetToCommit(repoPath, commit.hash, mode),
    });
  };

  const handleStartWorkflowBranch = async (
    kind: "feature" | "release" | "hotfix",
    name: string,
  ) => {
    if (!repoPath) return;
    await runOperation({
      title: "Workflow Start",
      runningMessage: `Starting ${kind} branch '${name}'...`,
      errorTitle: "Workflow Start Error",
      showResultModal: false,
      getSuccessMessage: (msg) => msg,
      action: () => workflowStart(repoPath, kind, name),
    });
  };

  const handleFinishWorkflowBranch = async (params: {
    kind: "feature" | "release" | "hotfix";
    branchName: string;
    deleteBranch: boolean;
    squash: boolean;
    createTag: boolean;
    tagName?: string;
    tagMessage?: string;
  }) => {
    if (!repoPath) return;
    const res = await runOperation({
      title: "Workflow Finish",
      runningMessage: `Finishing '${params.branchName}'...`,
      errorTitle: "Workflow Finish Error",
      showResultModal: true,
      successTitle: "Workflow Finish Completed",
      getSuccessMessage: (r) =>
        r.status === "conflict"
          ? `Merge conflict in ${r.conflicts.length} file(s). Please resolve conflicts in File Status.`
          : `Finished '${params.branchName}' successfully.`,
      getOutput: (r) => (r.status === "conflict" ? r.conflicts.join("\n") : r.message),
      action: () =>
        workflowFinish(
          repoPath,
          params.kind,
          params.branchName,
          params.deleteBranch,
          params.squash,
          params.createTag,
          params.tagName,
          params.tagMessage,
        ),
    });

    if (res?.status === "conflict") {
      setActiveView("working_copy");
    }
  };

  useEffect(() => {
    const el = historyScrollRef.current;
    if (!el || activeView !== "history") return;
    const updateHeight = () => {
      setHistoryViewportHeight(el.clientHeight || 500);
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeView, selectedCommit !== null]);

  useEffect(() => {
    if (activeView !== "history" || !scrollTargetHash) return;
    const idx = commits.findIndex((c) => c.hash === scrollTargetHash);
    const container = historyScrollRef.current;
    if (idx !== -1 && container) {
      const headerHeight = 26;
      const targetTop = Math.max(
        0,
        idx * HISTORY_ROW_HEIGHT -
          Math.max(0, (container.clientHeight - headerHeight) / 2) +
          HISTORY_ROW_HEIGHT / 2,
      );
      container.scrollTo({ top: targetTop, behavior: "smooth" });
      setHistoryScrollTop(targetTop);
      setScrollTargetHash(null);
    }
  }, [activeView, scrollTargetHash, commits]);

  const applyHistoryFilter = useCallback(
    async (query: string, field: CommitFilterField) => {
      const targetPath = activeRepoPathRef.current;
      const trimmed = query.trim();
      const nextFilter: CommitFilter | null = trimmed ? { query: trimmed, field } : null;
      historyFilterRef.current = nextFilter;

      if (!targetPath) return;

      const reqId = ++historyFilterReqIdRef.current;
      setIsFilteringCommits(true);
      try {
        commitLimitRef.current = INITIAL_COMMIT_LIMIT;
        const filteredCommits = await getCommitGraph(
          targetPath,
          INITIAL_COMMIT_LIMIT,
          graphOrderRef.current,
          graphLanesRef.current === "compact",
          nextFilter,
        );
        if (
          activeRepoPathRef.current !== targetPath ||
          historyFilterReqIdRef.current !== reqId
        ) {
          return;
        }
        setCommits(filteredCommits);
        const realCount = filteredCommits.filter((c) => c.hash !== "uncommitted").length;
        setHasMoreCommits(realCount >= INITIAL_COMMIT_LIMIT);
        setHistoryScrollTop(0);
        if (historyScrollRef.current) {
          historyScrollRef.current.scrollTop = 0;
        }
        setSelectedCommit((prev) => {
          if (prev && filteredCommits.some((c) => c.hash === prev.hash)) {
            return prev;
          }
          return filteredCommits.find((c) => c.hash !== "uncommitted") || null;
        });
      } catch (err) {
        if (historyFilterReqIdRef.current === reqId) {
          setError(String(err));
        }
      } finally {
        if (historyFilterReqIdRef.current === reqId) {
          setIsFilteringCommits(false);
        }
      }
    },
    [],
  );

  // Debounced commit history search
  const isFirstFilterMountRef = useRef(true);
  useEffect(() => {
    if (isFirstFilterMountRef.current) {
      isFirstFilterMountRef.current = false;
      return;
    }
    if (!repoPath) return;
    const timer = window.setTimeout(() => {
      void applyHistoryFilter(historyFilterQuery, historyFilterField);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [historyFilterQuery, historyFilterField, repoPath, applyHistoryFilter]);

  // Ctrl+F / Cmd+F focuses history search when viewing History
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        if (activeView === "history" && repoPath && historySearchInputRef.current) {
          e.preventDefault();
          historySearchInputRef.current.focus();
          historySearchInputRef.current.select();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeView, repoPath]);

  const handleClearHistoryFilter = useCallback(() => {
    setHistoryFilterQuery("");
    historyFilterRef.current = null;
    void applyHistoryFilter("", historyFilterField);
  }, [applyHistoryFilter, historyFilterField]);

  const loadMoreCommits = useCallback(async () => {
    const targetPath = activeRepoPathRef.current;
    if (!targetPath || isLoadingMoreCommitsRef.current || !hasMoreCommits) return;
    isLoadingMoreCommitsRef.current = true;
    setIsLoadingMoreCommits(true);
    const nextLimit = commitLimitRef.current + COMMIT_PAGE_STEP;
    try {
      const moreCommits = await getCommitGraph(
        targetPath,
        nextLimit,
        graphOrderRef.current,
        graphLanesRef.current === "compact",
        getActiveCommitFilter(),
      );
      if (activeRepoPathRef.current !== targetPath) return;
      commitLimitRef.current = nextLimit;
      setCommits(moreCommits);
      const realCount = moreCommits.filter((c) => c.hash !== "uncommitted").length;
      setHasMoreCommits(realCount >= nextLimit);
    } catch (err) {
      console.error("Failed to load more commits:", err);
    } finally {
      isLoadingMoreCommitsRef.current = false;
      setIsLoadingMoreCommits(false);
    }
  }, [hasMoreCommits, getActiveCommitFilter]);

  const handleHistoryScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      setHistoryScrollTop(el.scrollTop);
      if (
        hasMoreCommits &&
        !isLoadingMoreCommitsRef.current &&
        el.scrollHeight - el.scrollTop - el.clientHeight < 300
      ) {
        void loadMoreCommits();
      }
    },
    [hasMoreCommits, loadMoreCommits],
  );

  const jumpToCommitHash = useCallback(
    async (targetHash: string, label?: string, tagName?: string) => {
      if (!targetHash) return;
      setActiveView("history");

      // Clear active history filter so target branch/tag commit is always reachable
      if (historyFilterRef.current?.query.trim()) {
        historyFilterReqIdRef.current += 1;
        historyFilterRef.current = null;
        setHistoryFilterQuery("");
        setIsFilteringCommits(false);
      }

      const findMatch = (list: CommitWithGraph[]) =>
        list.find(
          (c) =>
            c.hash === targetHash ||
            c.hash.startsWith(targetHash) ||
            targetHash.startsWith(c.hash),
        );

      const existing = findMatch(commits);
      if (existing) {
        setSelectedCommit(existing);
        setScrollTargetHash(existing.hash);
        return;
      }

      const targetPath = activeRepoPathRef.current;
      if (!targetPath) return;
      isLoadingMoreCommitsRef.current = true;
      setIsLoadingMoreCommits(true);
      setJumpingTarget({ label: label || targetHash.slice(0, 7), tagName });
      try {
        const commitIdx = await findCommitIndex(
          targetPath,
          targetHash,
          graphOrderRef.current,
        );
        if (activeRepoPathRef.current !== targetPath) return;
        if (commitIdx === null) {
          showToast(
            `Commit ${targetHash.slice(0, 7)} was not found in repository history`,
            "error",
            3000,
          );
          return;
        }
        const neededLimit = Math.max(commitLimitRef.current, commitIdx + 100);
        const deeperCommits = await getCommitGraph(
          targetPath,
          neededLimit,
          graphOrderRef.current,
          graphLanesRef.current === "compact",
        );
        if (activeRepoPathRef.current !== targetPath) return;
        commitLimitRef.current = neededLimit;
        setCommits(deeperCommits);
        const realCount = deeperCommits.filter((c) => c.hash !== "uncommitted").length;
        setHasMoreCommits(realCount >= neededLimit);
        const deeperMatch = findMatch(deeperCommits);
        if (deeperMatch) {
          setSelectedCommit(deeperMatch);
          setScrollTargetHash(deeperMatch.hash);
        }
      } catch (err) {
        setError(String(err));
      } finally {
        isLoadingMoreCommitsRef.current = false;
        setIsLoadingMoreCommits(false);
        setJumpingTarget(null);
      }
    },
    [commits, showToast],
  );

  const handleSelectTag = (tag: TagInfo) => {
    setSelectedTagName(tag.name);
    if (tag.target_hash) {
      void jumpToCommitHash(tag.target_hash, tag.name, tag.name);
    } else {
      setActiveView("history");
    }
  };

  const handlePushTag = async (tag: TagInfo, remote: string) => {
    if (!repoPath) return;
    await runOperation({
      title: "Push Tag",
      runningMessage: `Pushing tag '${tag.name}' to '${remote}'...`,
      errorTitle: "Push Tag Failed",
      showResultModal: true,
      successTitle: "Tag Pushed",
      getSuccessMessage: () => `Tag '${tag.name}' pushed to '${remote}' successfully.`,
      getOutput: (out) => out,
      action: () => pushTag(repoPath, remote, tag.name),
    });
  };

  const handleDeleteTag = (tag: TagInfo) => {
    if (!repoPath) return;
    setDeleteTagTarget(tag);
  };

  const handleConfirmDeleteTag = async (tag: TagInfo, remotesToDelete: string[]) => {
    if (!repoPath) return;
    const isRemote = remotesToDelete.length > 0;
    await runOperation({
      title: "Delete Tag",
      runningMessage: isRemote
        ? `Deleting tag '${tag.name}' locally and from ${remotesToDelete.join(", ")}...`
        : `Deleting local tag '${tag.name}'...`,
      errorTitle: "Delete Tag Failed",
      showResultModal: isRemote,
      successTitle: "Tag Deleted",
      getSuccessMessage: () =>
        isRemote
          ? `Deleted tag '${tag.name}' locally and from ${remotesToDelete.join(", ")}.`
          : `Deleted tag '${tag.name}'.`,
      getOutput: (out) => (isRemote ? out : undefined),
      action: async () => {
        const outputs: string[] = [];
        const localOut = await deleteTag(repoPath, tag.name);
        if (localOut) outputs.push(localOut);
        for (const remote of remotesToDelete) {
          const remoteOut = await deleteRemoteTag(repoPath, remote, tag.name);
          if (remoteOut) outputs.push(remoteOut);
        }
        if (selectedTagName === tag.name) {
          setSelectedTagName(null);
        }
        return outputs.join("\n");
      },
    });
  };

  const handleDeleteRemoteTag = async (tag: TagInfo, remote: string) => {
    if (!repoPath) return;
    const confirmed = await ask(
      `Are you sure you want to delete tag '${tag.name}' from remote '${remote}'?`,
      {
        title: "Delete Remote Tag",
        kind: "warning",
      },
    );
    if (!confirmed) return;

    await runOperation({
      title: "Delete Remote Tag",
      runningMessage: `Deleting tag '${tag.name}' from '${remote}'...`,
      errorTitle: "Delete Remote Tag Failed",
      showResultModal: true,
      successTitle: "Remote Tag Deleted",
      getSuccessMessage: () => `Deleted remote tag '${tag.name}' from '${remote}'.`,
      getOutput: (out) => out,
      action: () => deleteRemoteTag(repoPath, remote, tag.name),
    });
  };

  const handleSelectStash = (stash: StashEntry) => {
    setSelectedStash(stash);
    setActiveView("stash");
  };

  const handleApplyStash = async (stash: StashEntry) => {
    if (!repoPath || isStashOperating) return;
    setIsStashOperating(true);
    try {
      await runOperation({
        title: "Apply Stash",
        runningMessage: `Applying ${stash.reference}...`,
        errorTitle: "Apply Stash Failed",
        showResultModal: false,
        getSuccessMessage: () => `Applied ${stash.reference} successfully.`,
        action: () => stashApply(repoPath, stash.reference),
      });
    } finally {
      setIsStashOperating(false);
    }
  };

  const handlePopStash = async (stash: StashEntry) => {
    if (!repoPath || isStashOperating) return;
    setIsStashOperating(true);
    try {
      await runOperation({
        title: "Pop Stash",
        runningMessage: `Popping ${stash.reference}...`,
        errorTitle: "Pop Stash Failed",
        showResultModal: false,
        getSuccessMessage: () => `Popped ${stash.reference} successfully.`,
        action: async () => {
          const out = await stashPop(repoPath, stash.reference);
          if (selectedStash?.hash === stash.hash) {
            setSelectedStash(null);
            if (activeView === "stash") {
              setActiveView("history");
            }
          }
          return out;
        },
      });
    } finally {
      setIsStashOperating(false);
    }
  };

  const handleDropStash = async (stash: StashEntry) => {
    if (!repoPath || isStashOperating) return;
    const confirmed = await ask(
      `Are you sure you want to delete ${stash.reference} ("${stash.message}")?\n\nThis action cannot be undone.`,
      {
        title: "Delete Stash",
        kind: "warning",
      },
    );
    if (!confirmed) return;

    setIsStashOperating(true);
    try {
      await runOperation({
        title: "Delete Stash",
        runningMessage: `Deleting ${stash.reference}...`,
        errorTitle: "Delete Stash Failed",
        showResultModal: false,
        getSuccessMessage: () => `Deleted ${stash.reference}.`,
        action: async () => {
          const out = await stashDrop(repoPath, stash.reference);
          if (selectedStash?.hash === stash.hash) {
            setSelectedStash(null);
            if (activeView === "stash") {
              setActiveView("history");
            }
          }
          return out;
        },
      });
    } finally {
      setIsStashOperating(false);
    }
  };

  const handleFetch = async () => {
    if (!repoPath || isFetching) return;
    const opId = createOperationId("fetch");
    setIsFetching(true);
    setFetchToast(null);

    const handleCancelFetch = () => {
      setOperationModal((prev) =>
        prev && prev.status === "running" ? { ...prev, cancelling: true } : prev,
      );
      void cancelGitOperation(opId).catch(() => {});
    };

    setOperationModal({
      status: "running",
      title: "Fetch Remotes",
      message: "Fetching branches and tags from all remotes...",
      onCancel: handleCancelFetch,
      cancelling: false,
    });

    try {
      const output = await fetchRemote(repoPath, undefined, true, opId);
      await refreshAll(true);
      setOperationModal({
        status: "success",
        title: "Fetch Completed",
        message: "Fetch completed successfully.",
        output,
      });
    } catch (err: unknown) {
      await refreshAll(true);
      setOperationModal(null);
      if (isOperationCancelledError(err)) {
        showToast("Fetch cancelled.", "success");
      } else {
        const msg = typeof err === "string" ? err : String(err);
        showError("Fetch Error", msg);
      }
    } finally {
      setIsFetching(false);
    }
  };

  const handleCheckoutLocalBranch = async (branch: Branch) => {
    if (branch.is_current || !repoPath) return;

    // If repo has uncommitted changes or an unresolved merge, prompt guided confirmation modal!
    if (summary && (!summary.is_clean || summary.is_merging)) {
      setConfirmCheckoutTarget({
        kind: "local",
        branchName: branch.name,
        conflictDetected: false,
      });
      return;
    }

    setOperationModal({
      status: "running",
      title: "Switch Branch",
      message: `Switching to branch '${branch.name}'...`,
    });
    try {
      await checkoutBranch(repoPath, branch.name);
      await refreshAll(true);
      setOperationModal(null);
      showToast(`Switched to branch '${branch.name}'.`, "success");
    } catch (err: unknown) {
      await refreshAll(true);
      setOperationModal(null);
      const msg = typeof err === "string" ? err : String(err);
      const lower = msg.toLowerCase();
      if (
        lower.includes("overwritten by checkout") ||
        lower.includes("local changes") ||
        lower.includes("uncommitted") ||
        lower.includes("would be overwritten")
      ) {
        setConfirmCheckoutTarget({
          kind: "local",
          branchName: branch.name,
          conflictDetected: true,
          conflictDetails: msg,
        });
      } else {
        showError("Checkout Branch Error", msg);
      }
    }
  };

  const handleConfirmCheckout = async (
    strategy: CheckoutChangesStrategy,
    includeUntracked: boolean,
  ) => {
    if (!confirmCheckoutTarget || !repoPath) return;
    const target = confirmCheckoutTarget;
    const targetBranchName =
      target.kind === "local" ? target.branchName : target.localBranch;
    setConfirmCheckoutTarget(null);

    const runningMessage =
      strategy === "stash"
        ? `Stashing uncommitted changes and switching to '${targetBranchName}'...`
        : strategy === "discard"
        ? `Discarding uncommitted changes and switching to '${targetBranchName}'...`
        : `Switching to branch '${targetBranchName}'...`;

    setOperationModal({
      status: "running",
      title: "Switch Branch",
      message: runningMessage,
    });

    try {
      if (strategy === "stash") {
        await stashSave(
          repoPath,
          `Auto-stash before switching to ${targetBranchName}`,
          includeUntracked,
          false,
        );
      } else if (strategy === "discard") {
        await discardAllChanges(repoPath);
      }

      if (target.kind === "local") {
        await checkoutBranch(repoPath, target.branchName);
      } else {
        await checkoutRemoteBranch(
          repoPath,
          target.localBranch,
          target.remoteBranch,
          target.track,
        );
      }

      await refreshAll(true);
      setOperationModal(null);
      showToast(
        strategy === "stash"
          ? `Stashed local changes and switched to '${targetBranchName}'.`
          : `Switched to branch '${targetBranchName}'.`,
        "success",
      );
    } catch (err: unknown) {
      await refreshAll(true);
      setOperationModal(null);
      const msg = typeof err === "string" ? err : String(err);
      const lower = msg.toLowerCase();
      if (
        strategy === "keep" &&
        (lower.includes("overwritten by checkout") ||
          lower.includes("local changes") ||
          lower.includes("uncommitted") ||
          lower.includes("would be overwritten"))
      ) {
        setConfirmCheckoutTarget({
          ...target,
          conflictDetected: true,
          conflictDetails: msg,
        });
      } else {
        showError("Checkout Branch Error", msg);
      }
    }
  };

  const handleCheckoutRemoteBranch = (branch: Branch) => {
    setCheckoutRemoteTarget(branch);
  };

  const handleDeleteLocalBranch = (branch: Branch) => {
    if (branch.is_current || !repoPath) return;
    setDeleteBranchTarget(branch);
  };

  const handleConfirmDeleteBranch = async (branch: Branch, force: boolean) => {
    setDeleteBranchTarget(null);
    if (branch.is_current || !repoPath) return;
    try {
      setOperationModal({
        status: "running",
        title: force ? "Force Delete Branch" : "Delete Branch",
        message: force
          ? `Force deleting local branch '${branch.name}'...`
          : `Deleting local branch '${branch.name}'...`,
      });

      if (force) {
        await deleteBranch(repoPath, branch.name, true);
      } else {
        try {
          await deleteBranch(repoPath, branch.name, false);
        } catch (err: unknown) {
          const errMsg = typeof err === "string" ? err : String(err);
          if (errMsg.toLowerCase().includes("not fully merged") || errMsg.toLowerCase().includes("-d")) {
            setOperationModal(null);
            const forceConfirmed = await ask(
              `Branch '${branch.name}' is not fully merged.\n\nDo you want to force delete it (git branch -D)?`,
              {
                title: "Force Delete Branch",
                kind: "warning",
                okLabel: "Force Delete",
                cancelLabel: "Cancel",
              }
            );
            if (forceConfirmed) {
              setOperationModal({
                status: "running",
                title: "Force Delete Branch",
                message: `Force deleting local branch '${branch.name}'...`,
              });
              await deleteBranch(repoPath, branch.name, true);
            } else {
              return;
            }
          } else {
            throw err;
          }
        }
      }

      await refreshAll(true);
      setOperationModal(null);
      showToast(`Branch '${branch.name}' deleted.`, "success");
    } catch (err: unknown) {
      await refreshAll(true);
      setOperationModal(null);
      const msg = typeof err === "string" ? err : String(err);
      showError("Delete Branch Error", msg);
    }
  };

  const handleDeleteRemoteBranch = async (branch: Branch) => {
    if (!repoPath) return;
    const slashIdx = branch.name.indexOf("/");
    if (slashIdx === -1) {
      showError("Delete Remote Branch Error", `Invalid remote branch format: ${branch.name}`);
      return;
    }
    const remoteName = branch.name.slice(0, slashIdx);
    const remoteBranchName = branch.name.slice(slashIdx + 1);

    const confirmed = await ask(
      `Are you sure you want to delete remote branch '${remoteBranchName}' from remote '${remoteName}'?\n\nThis will permanently delete the branch from the remote server.`,
      {
        title: "Delete Remote Branch",
        kind: "warning",
        okLabel: "Delete on Remote",
        cancelLabel: "Cancel",
      }
    );
    if (!confirmed) return;

    await runOperation({
      title: "Delete Remote Branch",
      runningMessage: `Deleting '${remoteBranchName}' from remote '${remoteName}'...`,
      errorTitle: "Delete Remote Branch Error",
      showResultModal: true,
      successTitle: "Remote Branch Deleted",
      getSuccessMessage: () => `Remote branch '${remoteBranchName}' deleted from '${remoteName}'.`,
      getOutput: (out) => out,
      action: () => deleteRemoteBranch(repoPath, remoteName, remoteBranchName),
    });
  };

  const handleOpenMerge = (sourceBranch?: string) => {
    setMergeSourceBranch(sourceBranch || null);
    setIsMergeOpen(true);
  };

  const handleMergeSuccess = async (result: MergeResult) => {
    await refreshAll();
    if (result.status === "success") {
      setOperationModal({
        status: "success",
        title: "Merge Completed",
        message: "Merge completed successfully.",
        output: result.message,
      });
    } else if (result.status === "already_up_to_date") {
      setOperationModal({
        status: "success",
        title: "Merge Up to Date",
        message: "Already up to date. No changes to merge.",
        output: result.message,
      });
    } else if (result.status === "conflict") {
      setActiveView("working_copy");
      setOperationModal({
        status: "success",
        title: "Merge Conflicts Detected",
        message: `Merge conflict in ${result.conflicts.length} file(s). Please resolve conflicts in File Status or abort the merge.`,
        output: result.conflicts.join("\n"),
      });
    }
  };

  const handleAbortMerge = async () => {
    if (!repoPath || isAbortingMerge) return;
    const confirmed = await ask(
      "Are you sure you want to abort the current merge?\n\nAll unresolved merge changes will be discarded.",
      {
        title: "Abort Merge",
        kind: "warning",
        okLabel: "Abort Merge",
        cancelLabel: "Cancel",
      }
    );
    if (!confirmed) return;

    setIsAbortingMerge(true);
    try {
      await runOperation({
        title: "Abort Merge",
        runningMessage: "Aborting merge and restoring working tree...",
        errorTitle: "Abort Merge Error",
        showResultModal: true,
        successTitle: "Merge Aborted",
        getSuccessMessage: () => "Merge aborted cleanly.",
        getOutput: (out) => out,
        action: () => abortMerge(repoPath),
      });
    } finally {
      setIsAbortingMerge(false);
    }
  };

  const handleTabMouseDown = (e: React.MouseEvent, tabPath: string) => {
    if (e.button !== 0 || openTabs.length < 2) return;
    if ((e.target as HTMLElement).closest("button")) return;

    const startX = e.clientX;
    let hasStartedDrag = false;
    let currentTarget: { index: number; side: "left" | "right" } | null = null;
    const tabsSnapshot = openTabs;

    const computeTarget = (clientX: number) => {
      for (let i = 0; i < tabsSnapshot.length; i++) {
        const el = tabElementRefs.current.get(tabsSnapshot[i].path);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (clientX <= rect.left + rect.width / 2) {
          return { index: i, side: "left" as const };
        }
      }
      return { index: tabsSnapshot.length - 1, side: "right" as const };
    };

    const onMouseMove = (moveEvent: MouseEvent) => {
      if (!hasStartedDrag) {
        if (Math.abs(moveEvent.clientX - startX) < 5) return;
        hasStartedDrag = true;
        setDraggingTabPath(tabPath);
        document.body.style.cursor = "grabbing";
      }
      currentTarget = computeTarget(moveEvent.clientX);
      setDropIndicator(currentTarget);
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      document.body.style.cursor = "";

      if (hasStartedDrag) {
        justDraggedTabRef.current = true;
        window.setTimeout(() => {
          justDraggedTabRef.current = false;
        }, 100);

        if (currentTarget) {
          const target = currentTarget;
          setOpenTabs((prev) => {
            const fromIdx = prev.findIndex(
              (t) => t.path.toLowerCase() === tabPath.toLowerCase(),
            );
            if (fromIdx === -1) return prev;
            const rawInsertIdx =
              target.side === "left" ? target.index : target.index + 1;
            const insertIdx =
              fromIdx < rawInsertIdx ? rawInsertIdx - 1 : rawInsertIdx;
            if (insertIdx === fromIdx) return prev;
            const next = [...prev];
            const [moved] = next.splice(fromIdx, 1);
            next.splice(insertIdx, 0, moved);
            localStorage.setItem(STORAGE_TABS_KEY, JSON.stringify(next));
            return next;
          });
        }

        setDraggingTabPath(null);
        setDropIndicator(null);
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  // Drag handlers for resizable panels in History view
  const handleVerticalResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startPercent = bottomHeightPercent;
    const parentEl = (e.currentTarget.parentElement as HTMLElement);
    const totalHeight = parentEl ? parentEl.clientHeight : (window.innerHeight - 50);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = startY - moveEvent.clientY;
      const deltaPercent = (deltaY / totalHeight) * 100;
      const newPercent = Math.max(15, Math.min(85, startPercent + deltaPercent));
      setBottomHeightPercent(newPercent);
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  }, [bottomHeightPercent]);

  const handleHorizontalResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startPercent = fileListPercent;
    const parentEl = (e.currentTarget.parentElement as HTMLElement);
    const totalWidth = parentEl ? parentEl.clientWidth : (window.innerWidth - 224);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const deltaPercent = (deltaX / totalWidth) * 100;
      const newPercent = Math.max(20, Math.min(75, startPercent + deltaPercent));
      setFileListPercent(newPercent);
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  }, [fileListPercent]);

  const handleCommitInfoResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startPercent = commitInfoPercent;
    const parentEl = (e.currentTarget.parentElement as HTMLElement);
    const totalHeight = parentEl ? parentEl.clientHeight : 300;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = moveEvent.clientY - startY;
      const deltaPercent = (deltaY / totalHeight) * 100;
      const newPercent = Math.max(15, Math.min(85, startPercent + deltaPercent));
      setCommitInfoPercent(newPercent);
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  }, [commitInfoPercent]);

  const handleCopyHash = (hash: string) => {
    navigator.clipboard.writeText(hash);
    setCopiedHash(true);
    setTimeout(() => setCopiedHash(false), 2000);
  };

  const handleSelectBranch = useCallback(
    (branch: Branch) => {
      setSelectedTagName(null);
      if (branch.target_hash) {
        void jumpToCommitHash(branch.target_hash, branch.name);
      } else {
        setActiveView("history");
      }
    },
    [jumpToCommitHash],
  );

  const localBranches = branches.filter((b) => !b.is_remote);
  const remoteBranches = branches.filter((b) => b.is_remote);

  const activeRepoKey = repoPath ? repoPath.toLowerCase() : "";
  const activeSidebarState: RepoSidebarState =
    (activeRepoKey && sidebarStatesByRepo[activeRepoKey]) || DEFAULT_REPO_SIDEBAR_STATE;

  const toggleSidebarSection = (section: SidebarSectionKey) => {
    if (!activeRepoKey) return;
    setSidebarStatesByRepo((prev) => {
      const current = prev[activeRepoKey] || DEFAULT_REPO_SIDEBAR_STATE;
      const updated: RepoSidebarState = {
        ...current,
        sections: {
          ...current.sections,
          [section]: !current.sections[section],
        },
      };
      const next = { ...prev, [activeRepoKey]: updated };
      try {
        localStorage.setItem(STORAGE_SIDEBAR_STATE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const toggleSidebarTreeFolder = (
    kind: "localExpanded" | "remoteExpanded",
    folderPath: string,
  ) => {
    if (!activeRepoKey) return;
    setSidebarStatesByRepo((prev) => {
      const current = prev[activeRepoKey] || DEFAULT_REPO_SIDEBAR_STATE;
      const list = current[kind] || [];
      const nextList = list.includes(folderPath)
        ? list.filter((p) => p !== folderPath)
        : [...list, folderPath];
      const updated: RepoSidebarState = {
        ...current,
        [kind]: nextList,
      };
      const next = { ...prev, [activeRepoKey]: updated };
      try {
        localStorage.setItem(STORAGE_SIDEBAR_STATE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleSetDefaultRemote = (remoteName: string) => {
    if (!activeRepoKey) return;
    setDefaultRemotesByRepo((prev) => {
      const next = { ...prev, [activeRepoKey]: remoteName };
      try {
        localStorage.setItem(STORAGE_DEFAULT_REMOTES_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const explicitDefaultRemote = activeRepoKey ? defaultRemotesByRepo[activeRepoKey] : undefined;
  const effectiveDefaultRemote =
    explicitDefaultRemote && remotes.some((r) => r.name === explicitDefaultRemote)
      ? explicitDefaultRemote
      : remotes.some((r) => r.name === "origin")
      ? "origin"
      : null;

  const sortedRemotes = [...remotes].sort((a, b) => {
    if (effectiveDefaultRemote) {
      if (a.name === effectiveDefaultRemote && b.name !== effectiveDefaultRemote) return -1;
      if (b.name === effectiveDefaultRemote && a.name !== effectiveDefaultRemote) return 1;
    }
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
  });

  return (
    <div className="flex flex-col h-screen w-screen bg-[#18181b] text-zinc-100 select-none overflow-hidden font-sans">
      {/* 1. TOP TOOLBAR */}
      <header className="flex items-center justify-between px-4 py-2 bg-[#202023] border-b border-zinc-800 shrink-0">
        <div
          className={`flex items-center space-x-2 ${
            !repoPath ? "opacity-40 pointer-events-none select-none" : ""
          }`}
        >
          {/* Action buttons */}
          <button
            onClick={() => setActiveView("working_copy")}
            className={`flex items-center space-x-1 px-2.5 py-1.5 rounded text-xs transition cursor-pointer ${
              activeView === "working_copy"
                ? "bg-emerald-600/30 text-emerald-300 font-semibold border border-emerald-500/50"
                : "text-zinc-300 hover:bg-zinc-800"
            }`}
          >
            <GitCommit size={14} className="text-emerald-400" />
            <span>Commit</span>
          </button>

          {/* Pull */}
          <button
            onClick={() => setIsPullOpen(true)}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800 rounded text-xs transition cursor-pointer"
            title="Pull changes from remote"
          >
            <ArrowDown size={14} className="text-blue-400" />
            <span>Pull</span>
            {aheadBehind.behind > 0 && (
              <span className="bg-blue-500/20 text-blue-300 border border-blue-500/40 text-[10px] px-1.5 py-0.2 rounded-full font-bold ml-0.5">
                {aheadBehind.behind}
              </span>
            )}
          </button>

          {/* Push */}
          <button
            onClick={() => setIsPushOpen(true)}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800 rounded text-xs transition cursor-pointer"
            title="Push changes to remote"
          >
            <ArrowUp size={14} className="text-amber-400" />
            <span>Push</span>
            {aheadBehind.ahead > 0 && (
              <span className="bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] px-1.5 py-0.2 rounded-full font-bold ml-0.5">
                {aheadBehind.ahead}
              </span>
            )}
          </button>

          {/* Fetch */}
          <button
            onClick={handleFetch}
            disabled={isFetching}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800 rounded text-xs transition cursor-pointer disabled:opacity-60"
            title="Fetch all branches and tags from remotes"
          >
            <RefreshCw size={13} className={`text-sky-400 ${isFetching ? "animate-spin" : ""}`} />
            <span>Fetch</span>
          </button>
          <button
            onClick={() => setIsCreateBranchOpen(true)}
            className="flex items-center space-x-1 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800 rounded text-xs transition cursor-pointer"
            title="Create new branch"
          >
            <GitBranch size={14} className="text-purple-400" />
            <span>Branch</span>
          </button>
          <button
            onClick={() => handleOpenMerge()}
            className="flex items-center space-x-1 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800 rounded text-xs transition cursor-pointer"
            title="Merge branch into current branch"
          >
            <GitPullRequest size={14} className="text-pink-400" />
            <span>Merge</span>
          </button>
          <button
            onClick={() => setIsStashModalOpen(true)}
            className="flex items-center space-x-1 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800 rounded text-xs transition cursor-pointer"
            title="Stash uncommitted changes"
          >
            <Archive size={14} className="text-orange-400" />
            <span>Stash</span>
          </button>
          <button
            onClick={() => handleOpenCreateTag()}
            className="flex items-center space-x-1 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800 rounded text-xs transition cursor-pointer"
            title="Create tag on selected commit"
          >
            <Tag size={14} className="text-amber-400" />
            <span>Tag</span>
          </button>
          <button
            onClick={() => setIsWorkflowOpen(true)}
            className="flex items-center space-x-1 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800 rounded text-xs transition cursor-pointer"
            title="GitHub Flow / Git Flow Workflow"
          >
            <GitPullRequest size={14} className="text-teal-400" />
            <span>Workflow</span>
          </button>
          <button
            onClick={() => setIsHooksOpen(true)}
            className="flex items-center space-x-1 px-2.5 py-1.5 text-zinc-300 hover:bg-zinc-800 rounded text-xs transition cursor-pointer"
            title="Configure prepare-commit-msg hook (GitHub/GitLab & Jira)"
          >
            <Hash size={14} className="text-indigo-400" />
            <span>Hooks</span>
          </button>
        </div>

        <div className="flex items-center space-x-3 text-xs">
        {summary && (
          <div className="flex items-center space-x-3 text-xs">
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsRepoMenuOpen((v) => !v);
                }}
                className="flex items-center space-x-1.5 px-2.5 py-1 rounded bg-zinc-800/70 hover:bg-zinc-800 border border-zinc-700/70 text-zinc-200 transition cursor-pointer"
                title={repoPath}
              >
                <span className="font-semibold">
                  {openTabs.find((t) => t.path.toLowerCase() === repoPath.toLowerCase())?.name ||
                    summary.name}
                </span>
                <ChevronDown size={13} className="text-zinc-400" />
              </button>

              {isRepoMenuOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-0 top-full mt-1.5 w-56 bg-zinc-900 border border-zinc-700 rounded-md shadow-2xl py-1 z-50 text-xs text-zinc-200"
                >
                  <div className="px-3 py-1.5 text-[10px] text-zinc-500 border-b border-zinc-800 truncate" title={repoPath}>
                    {repoPath}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setIsRepoMenuOpen(false);
                      try {
                        await openInFileExplorer(repoPath);
                      } catch (err: unknown) {
                        showError(
                          "Open Sources Error",
                          typeof err === "string" ? err : String(err),
                        );
                      }
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-zinc-800 flex items-center space-x-2 cursor-pointer transition-colors"
                  >
                    <FolderOpen size={13} className="text-sky-400 shrink-0" />
                    <span>Sources</span>
                  </button>

                  {remotes.filter((r) => !!r.url).length === 0 ? (
                    <button
                      type="button"
                      disabled
                      className="w-full text-left px-3 py-1.5 flex items-center space-x-2 text-zinc-500 cursor-not-allowed"
                      title="No remote configured"
                    >
                      <Cloud size={13} className="text-zinc-600 shrink-0" />
                      <span>Remote</span>
                    </button>
                  ) : remotes.filter((r) => !!r.url).length === 1 ? (
                    <button
                      type="button"
                      onClick={async () => {
                        const targetUrl = remotes.find((r) => !!r.url)?.url;
                        setIsRepoMenuOpen(false);
                        if (!targetUrl) return;
                        try {
                          await openRemoteUrl(targetUrl);
                        } catch (err: unknown) {
                          showError(
                            "Open Remote Error",
                            typeof err === "string" ? err : String(err),
                          );
                        }
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-zinc-800 flex items-center space-x-2 cursor-pointer transition-colors"
                    >
                      <Cloud size={13} className="text-emerald-400 shrink-0" />
                      <span>Remote</span>
                    </button>
                  ) : (
                    remotes
                      .filter((r) => !!r.url)
                      .map((r) => (
                        <button
                          key={r.name}
                          type="button"
                          onClick={async () => {
                            setIsRepoMenuOpen(false);
                            if (!r.url) return;
                            try {
                              await openRemoteUrl(r.url);
                            } catch (err: unknown) {
                              showError(
                                "Open Remote Error",
                                typeof err === "string" ? err : String(err),
                              );
                            }
                          }}
                          className="w-full text-left px-3 py-1.5 hover:bg-zinc-800 flex items-center space-x-2 cursor-pointer transition-colors"
                        >
                          <Cloud size={13} className="text-emerald-400 shrink-0" />
                          <span className="truncate">Remote ({r.name})</span>
                        </button>
                      ))
                  )}

                  <button
                    type="button"
                    onClick={async () => {
                      setIsRepoMenuOpen(false);
                      try {
                        await openInTerminal(repoPath);
                      } catch (err: unknown) {
                        showError(
                          "Open Terminal Error",
                          typeof err === "string" ? err : String(err),
                        );
                      }
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-zinc-800 flex items-center space-x-2 cursor-pointer transition-colors"
                  >
                    <Terminal size={13} className="text-amber-400 shrink-0" />
                    <span>Terminal</span>
                  </button>

                  <div className="my-1 border-t border-zinc-800" />

                  <button
                    type="button"
                    onClick={() => {
                      setIsRepoMenuOpen(false);
                      setIsRepoSettingsOpen(true);
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-zinc-800 flex items-center space-x-2 cursor-pointer transition-colors"
                  >
                    <Settings size={13} className="text-zinc-300 shrink-0" />
                    <span>Settings</span>
                  </button>
                </div>
              )}
            </div>
            <div className="flex items-center space-x-1 bg-zinc-800 px-2.5 py-1 rounded-full border border-zinc-700">
              <GitBranch size={13} className="text-sky-400" />
              <span className="text-sky-300 font-medium">{summary.current_branch || "HEAD"}</span>
            </div>
            <div
              onClick={() => setActiveView("working_copy")}
              className="flex items-center cursor-pointer"
              title={
                summary.is_merging
                  ? "Merging (Conflicts)"
                  : summary.is_clean
                    ? "Clean"
                    : "Pending changes"
              }
            >
              {summary.is_merging ? (
                <span className="flex items-center justify-center text-amber-300 bg-amber-950/80 border border-amber-600 p-1 rounded animate-pulse">
                  <AlertTriangle size={14} className="text-amber-400" />
                </span>
              ) : summary.is_clean ? (
                <span className="flex items-center justify-center text-emerald-400 bg-emerald-950/60 border border-emerald-800 p-1 rounded">
                  <CheckCircle2 size={14} />
                </span>
              ) : (
                <span className="flex items-center justify-center text-amber-400 bg-amber-950/60 border border-amber-800 p-1 rounded hover:bg-amber-900/60 transition">
                  <AlertCircle size={14} />
                </span>
              )}
            </div>
          </div>
        )}

          <div className="h-4 w-px bg-zinc-700/80" />

          {IS_DEV && (
            <span
              className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-950/80 text-amber-300 border border-amber-600/70 select-none"
              title="Running in isolated development mode"
            >
              DEV
            </span>
          )}

          {updateInfo?.hasUpdate && (
            <button
              type="button"
              onClick={() => {
                setIsRepoMenuOpen(false);
                setIsAppSettingsOpen(false);
                setIsUpdateModalOpen(true);
              }}
              className="flex items-center space-x-1 px-2 py-1 rounded bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-700/70 text-emerald-300 text-[11px] font-semibold transition cursor-pointer"
              title={`Update available: v${updateInfo.latestVersion} (current: v${updateInfo.currentVersion})`}
            >
              <ArrowDown size={12} className="text-emerald-400" />
              <span>v{updateInfo.latestVersion}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setIsRepoMenuOpen(false);
              setIsAppSettingsOpen(true);
            }}
            className="flex items-center justify-center p-1.5 rounded text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 transition cursor-pointer"
            title="Application Settings"
          >
            <Settings size={15} className="text-zinc-400 hover:text-sky-400 transition-colors" />
          </button>

          <button
            type="button"
            onClick={() => {
              setIsRepoMenuOpen(false);
              setIsAppSettingsOpen(false);
              setIsAboutOpen(true);
            }}
            className="flex items-center justify-center p-1.5 rounded text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 transition cursor-pointer"
            title="About CD Git"
          >
            <Info size={15} className="text-zinc-400 hover:text-sky-400 transition-colors" />
          </button>
        </div>
      </header>

      {/* REPOSITORY TABS BAR */}
      <div className="bg-[#18181b] border-b border-zinc-800 px-2 flex items-center space-x-1 overflow-x-auto shrink-0 h-8">
          {openTabs.map((tab, idx) => {
            const isActive = tab.path.toLowerCase() === repoPath.toLowerCase();
            const isMissing = invalidRepoPaths.has(tab.path.toLowerCase());
            const isTabLoading =
              loading && loadingRepoPath?.toLowerCase() === tab.path.toLowerCase();
            const isDragging =
              draggingTabPath?.toLowerCase() === tab.path.toLowerCase();
            const showLeftIndicator =
              dropIndicator?.index === idx &&
              dropIndicator.side === "left" &&
              !isDragging;
            const showRightIndicator =
              dropIndicator?.index === idx &&
              dropIndicator.side === "right" &&
              !isDragging;
            return (
              <div
                key={tab.path}
                ref={(el) => {
                  if (el) {
                    tabElementRefs.current.set(tab.path, el);
                  } else {
                    tabElementRefs.current.delete(tab.path);
                  }
                }}
                onMouseDown={(e) => handleTabMouseDown(e, tab.path)}
                onClick={() => {
                  if (justDraggedTabRef.current) return;
                  if (!isActive || missingActiveRepoError) {
                    loadRepository(tab.path, { switchEvenIfInvalid: true });
                  }
                }}
                title={isMissing ? `Repository not found: ${tab.path}` : tab.path}
                className={`relative group flex items-center space-x-1.5 px-2.5 py-1 rounded-t text-[11px] cursor-pointer transition max-w-48 shrink-0 border-t border-x ${
                  isDragging ? "opacity-50" : ""
                } ${
                  isActive
                    ? isMissing
                      ? "bg-[#202023] text-amber-300 font-semibold border-amber-700/60 border-b-[#202023]"
                      : "bg-[#202023] text-zinc-100 font-semibold border-zinc-700/80 border-b-[#202023]"
                    : isMissing
                    ? "bg-transparent text-amber-300/80 hover:text-amber-200 hover:bg-amber-950/30 border-transparent"
                    : "bg-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 border-transparent"
                }`}
              >
                {showLeftIndicator && (
                  <span className="pointer-events-none absolute -left-1 top-0.5 bottom-0.5 w-0.5 rounded-full bg-sky-400 z-10" />
                )}
                {showRightIndicator && (
                  <span className="pointer-events-none absolute -right-1 top-0.5 bottom-0.5 w-0.5 rounded-full bg-sky-400 z-10" />
                )}
                {isTabLoading ? (
                  <RefreshCw size={12} className="text-sky-400 animate-spin shrink-0" />
                ) : isMissing ? (
                  <AlertTriangle size={12} className="text-amber-400 shrink-0" />
                ) : (
                  <Folder
                    size={12}
                    className={isActive ? "text-sky-400 shrink-0" : "text-zinc-500 shrink-0"}
                  />
                )}
                <span className="truncate">{tab.name}</span>
                <button
                  type="button"
                  onClick={(e) => handleCloseTab(tab.path, e)}
                  className="p-0.5 rounded text-zinc-500 hover:text-zinc-200 hover:bg-zinc-700/70 opacity-60 group-hover:opacity-100 transition cursor-pointer shrink-0"
                  title="Close tab"
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => setIsNewTabModalOpen(true)}
            className="p-1 rounded text-zinc-400 hover:text-sky-400 hover:bg-zinc-800/70 transition cursor-pointer shrink-0"
            title="Add, Clone, or Create repository"
          >
            <Plus size={13} />
          </button>
      </div>

      {/* CONFLICT / MERGE IN PROGRESS BANNER */}
      {summary?.is_merging && (
        <div className="bg-amber-950/90 border-b border-amber-600/70 px-4 py-2 flex items-center justify-between text-xs text-amber-200 shrink-0 shadow-inner z-20">
          <div className="flex items-center space-x-2">
            <AlertTriangle size={15} className="text-amber-400 shrink-0" />
            <span className="font-semibold text-amber-100">Merge in progress with conflicts!</span>
            <span className="text-amber-300/80 hidden sm:inline">
              Resolve conflicts in File Status and commit, or abort the merge.
            </span>
          </div>
          <div className="flex items-center space-x-2">
            {activeView !== "working_copy" && (
              <button
                onClick={() => setActiveView("working_copy")}
                className="px-2.5 py-1 bg-amber-600/30 hover:bg-amber-600/50 text-amber-100 rounded text-[11px] font-medium border border-amber-500/40 cursor-pointer transition"
              >
                Go to File Status
              </button>
            )}
            <button
              onClick={handleAbortMerge}
              disabled={isAbortingMerge}
              className="px-2.5 py-1 bg-rose-700 hover:bg-rose-600 disabled:opacity-60 text-white rounded text-[11px] font-semibold cursor-pointer transition shadow"
            >
              {isAbortingMerge ? "Aborting..." : "Abort Merge"}
            </button>
          </div>
        </div>
      )}

      {/* 2. MAIN BODY */}
      <div className="flex flex-1 overflow-hidden relative">
        {!repoPath && !loading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#141416] p-6">
            <div className="w-full max-w-md bg-[#1f1f23] border border-zinc-700/80 rounded-xl shadow-2xl p-6 text-center space-y-5">
              <div className="flex flex-col items-center space-y-3">
                <img
                  src="/cd-git-icon.svg"
                  alt="CD Git"
                  className="w-16 h-16 rounded-2xl shadow-lg"
                />
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-zinc-100">CD Git</h2>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Add an existing local Git repository, clone from a remote URL, or initialize a new repository to get started.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsNewTabModalOpen(true)}
                className="w-full flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs transition cursor-pointer shadow"
              >
                <Plus size={15} />
                <span>Add, Clone or Create Repository</span>
              </button>

              {recentRepos.length > 0 && (
                <div className="pt-3 border-t border-zinc-800 text-left space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Recent Repositories
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-1">
                    {recentRepos.slice(0, 6).map((rec) => {
                      const isMissing = invalidRepoPaths.has(rec.path.toLowerCase());
                      return (
                        <button
                          key={rec.path}
                          type="button"
                          onClick={() =>
                            loadRepository(rec.path, { switchEvenIfInvalid: true })
                          }
                          className="w-full flex items-center space-x-2 px-2.5 py-1.5 rounded bg-[#18181b] hover:bg-zinc-800 border border-zinc-800/80 text-left transition cursor-pointer"
                          title={rec.path}
                        >
                          {isMissing ? (
                            <AlertTriangle size={13} className="text-amber-400 shrink-0" />
                          ) : (
                            <Folder size={13} className="text-sky-400 shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-zinc-200 truncate">
                              {rec.name}
                            </div>
                            <div className="text-[10px] text-zinc-500 truncate">
                              {rec.path}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {loading && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#141416]/80 backdrop-blur-[2px]">
            <div className="flex items-center space-x-3 px-5 py-3.5 bg-[#1f1f23] border border-zinc-700/80 rounded-lg shadow-2xl text-xs text-zinc-200">
              <RefreshCw size={16} className="text-sky-400 animate-spin shrink-0" />
              <span>
                Loading repository{" "}
                {loadingRepoName || loadingRepoPath ? (
                  <strong className="text-sky-300">
                    {loadingRepoName || getRepoFolderName(loadingRepoPath!)}
                  </strong>
                ) : (
                  ""
                )}
                ...
              </span>
            </div>
          </div>
        )}

        {missingActiveRepoError && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#141416]/95 backdrop-blur-xs p-6">
            <div className="w-full max-w-md bg-[#1f1f23] border border-amber-700/70 rounded-lg shadow-2xl overflow-hidden text-xs text-zinc-200">
              <div className="px-4 py-3 bg-[#272522] border-b border-amber-700/50 flex items-center space-x-2 font-semibold text-sm text-amber-200">
                <AlertTriangle size={17} className="text-amber-400 shrink-0" />
                <span>Repository Not Found</span>
              </div>
              <div className="p-4 space-y-3">
                <p className="text-zinc-300 leading-relaxed">
                  This repository could not be opened because the folder was moved, deleted, or is no longer a valid Git repository.
                </p>
                <div className="px-2.5 py-2 bg-[#141416] border border-zinc-800 rounded text-[11px] text-amber-200/90 break-all">
                  {repoPath}
                </div>
              </div>
              <div className="px-4 py-3 bg-[#242428] border-t border-zinc-800 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => loadRepository(repoPath, { switchEvenIfInvalid: true })}
                  className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium transition cursor-pointer"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    handleCloseTab(repoPath, e);
                    setRecentRepos((prev) => {
                      const next = prev.filter(
                        (r) => r.path.toLowerCase() !== repoPath.toLowerCase(),
                      );
                      localStorage.setItem(STORAGE_RECENT_KEY, JSON.stringify(next));
                      return next;
                    });
                  }}
                  className="px-3.5 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold transition cursor-pointer shadow"
                >
                  Close Tab &amp; Remove
                </button>
              </div>
            </div>
          </div>
        )}
        {/* LEFT SIDEBAR (SourceTree Style) */}
        <aside
          style={{ width: `${sidebarWidth}px` }}
          className="bg-[#1b1b1e] flex flex-col shrink-0 text-xs overflow-hidden"
        >
          <div className="p-3 border-b border-zinc-800/80 font-semibold text-zinc-400 uppercase tracking-wider text-[10px]">
            Explorer
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-4">
            {/* WORKSPACE SECTION (SourceTree File Status vs History) */}
            <div>
              <div className="text-zinc-500 font-semibold px-2 py-1 text-[10px] uppercase tracking-wider">
                Workspace
              </div>
              <ul className="mt-0.5 space-y-0.5">
                <li
                  onClick={() => setActiveView("working_copy")}
                  className={`flex items-center justify-between px-2 py-1.5 rounded cursor-pointer transition ${
                    activeView === "working_copy"
                      ? "bg-sky-600/20 text-sky-300 font-semibold border-l-2 border-sky-400"
                      : "text-zinc-300 hover:bg-zinc-800"
                  }`}
                >
                  <span className="flex items-center space-x-2">
                    <FileDiff size={14} className="text-amber-400" />
                    <span>File Status</span>
                  </span>
                  {summary && !summary.is_clean && (
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                  )}
                </li>

                <li
                  onClick={handleSwitchToHistory}
                  className={`flex items-center space-x-2 px-2 py-1.5 rounded cursor-pointer transition ${
                    activeView === "history"
                      ? "bg-sky-600/20 text-sky-300 font-semibold border-l-2 border-sky-400"
                      : "text-zinc-300 hover:bg-zinc-800"
                  }`}
                >
                  <Layers size={14} className="text-sky-400" />
                  <span>History</span>
                </li>
              </ul>
            </div>

            {/* LOCAL BRANCHES */}
            <div>
              <div
                onClick={() => toggleSidebarSection("local")}
                className="flex items-center justify-between text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 rounded font-medium px-2 py-1 cursor-pointer select-none transition"
              >
                <span className="flex items-center space-x-1.5 min-w-0">
                  {activeSidebarState.sections.local ? (
                    <ChevronDown size={12} className="text-zinc-500 shrink-0" />
                  ) : (
                    <ChevronRight size={12} className="text-zinc-500 shrink-0" />
                  )}
                  <GitBranch size={13} className="text-purple-400 shrink-0" />
                  <span className="truncate">Branches ({localBranches.length})</span>
                </span>
              </div>
              {activeSidebarState.sections.local && (
                <div className="mt-1">
                  <BranchTree
                    branches={localBranches}
                    currentBranch={summary?.current_branch}
                    onSelectBranch={handleSelectBranch}
                    onCheckoutBranch={handleCheckoutLocalBranch}
                    onDeleteBranch={handleDeleteLocalBranch}
                    onMergeBranch={(b) => handleOpenMerge(b.name)}
                    expandedPaths={activeSidebarState.localExpanded}
                    onToggleFolder={(path) => toggleSidebarTreeFolder("localExpanded", path)}
                  />
                </div>
              )}
            </div>

            {/* REMOTE BRANCHES & REPOSITORIES */}
            <div>
              <div
                onClick={() => toggleSidebarSection("remote")}
                className="flex items-center justify-between text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 rounded font-medium px-2 py-1 group cursor-pointer select-none transition"
              >
                <span className="flex items-center space-x-1.5 min-w-0">
                  {activeSidebarState.sections.remote ? (
                    <ChevronDown size={12} className="text-zinc-500 shrink-0" />
                  ) : (
                    <ChevronRight size={12} className="text-zinc-500 shrink-0" />
                  )}
                  <Cloud size={13} className="text-sky-400 shrink-0" />
                  <span className="truncate">Remote ({remotes.length})</span>
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsManageRemotesOpen(true);
                  }}
                  className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-sky-400 transition cursor-pointer shrink-0"
                  title="Manage / Add Remotes"
                >
                  <Plus size={13} />
                </button>
              </div>

              {activeSidebarState.sections.remote && (
                <div className="mt-1">
                  {remotes.length === 0 ? (
                    <div
                      onClick={() => setIsManageRemotesOpen(true)}
                      className="mx-2 my-1 p-2.5 rounded border border-dashed border-zinc-800 hover:border-zinc-700 bg-zinc-900/30 hover:bg-zinc-800/40 text-center cursor-pointer transition text-zinc-500 hover:text-sky-400"
                    >
                      <p className="text-[11px] font-medium flex items-center justify-center space-x-1">
                        <Plus size={12} />
                        <span>Add Remote</span>
                      </p>
                    </div>
                  ) : (
                    <BranchTree
                      branches={remoteBranches}
                      currentBranch={summary?.current_branch}
                      onSelectBranch={handleSelectBranch}
                      onCheckoutRemoteBranch={handleCheckoutRemoteBranch}
                      onDeleteRemoteBranch={handleDeleteRemoteBranch}
                      onMergeBranch={(b) => handleOpenMerge(b.name)}
                      isRemote={true}
                      configuredRemotes={remotes.map((r) => r.name)}
                      expandedPaths={activeSidebarState.remoteExpanded}
                      onToggleFolder={(path) => toggleSidebarTreeFolder("remoteExpanded", path)}
                      defaultRemote={effectiveDefaultRemote}
                      onSetDefaultRemote={handleSetDefaultRemote}
                    />
                  )}
                </div>
              )}
            </div>

            {/* TAGS */}
            <div>
              <div
                onClick={() => toggleSidebarSection("tags")}
                className="flex items-center justify-between text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 rounded font-medium px-2 py-1 group cursor-pointer select-none transition"
              >
                <span className="flex items-center space-x-1.5 min-w-0">
                  {activeSidebarState.sections.tags ? (
                    <ChevronDown size={12} className="text-zinc-500 shrink-0" />
                  ) : (
                    <ChevronRight size={12} className="text-zinc-500 shrink-0" />
                  )}
                  <Tag size={13} className="text-amber-400 shrink-0" />
                  <span className="truncate">Tags ({tags.length})</span>
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenCreateTag();
                  }}
                  className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-amber-400 transition cursor-pointer shrink-0"
                  title="Create Tag"
                >
                  <Plus size={13} />
                </button>
              </div>
              {activeSidebarState.sections.tags && (
                <div className="mt-1">
                  <TagList
                    tags={tags}
                    remotes={sortedRemotes}
                    selectedTagName={activeView === "history" ? selectedTagName : null}
                    loadingTagName={jumpingTarget?.tagName ?? null}
                    onSelectTag={handleSelectTag}
                    onPushTag={handlePushTag}
                    onDeleteTag={handleDeleteTag}
                    onDeleteRemoteTag={handleDeleteRemoteTag}
                  />
                </div>
              )}
            </div>

            {/* STASHES */}
            <div>
              <div
                onClick={() => toggleSidebarSection("stashes")}
                className="flex items-center justify-between text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 rounded font-medium px-2 py-1 group cursor-pointer select-none transition"
              >
                <span className="flex items-center space-x-1.5 min-w-0">
                  {activeSidebarState.sections.stashes ? (
                    <ChevronDown size={12} className="text-zinc-500 shrink-0" />
                  ) : (
                    <ChevronRight size={12} className="text-zinc-500 shrink-0" />
                  )}
                  <Archive size={13} className="text-orange-400 shrink-0" />
                  <span className="truncate">Stashes ({stashes.length})</span>
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsStashModalOpen(true);
                  }}
                  className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-orange-400 transition cursor-pointer shrink-0"
                  title="Stash Changes"
                >
                  <Plus size={13} />
                </button>
              </div>
              {activeSidebarState.sections.stashes && (
                <div className="mt-1">
                  <StashList
                    stashes={stashes}
                    selectedStash={activeView === "stash" ? selectedStash : null}
                    onSelectStash={handleSelectStash}
                    onApplyStash={handleApplyStash}
                    onPopStash={handlePopStash}
                    onDropStash={handleDropStash}
                  />
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* SIDEBAR RESIZER HANDLE */}
        <div
          onMouseDown={handleSidebarResizeStart}
          className="w-1 h-full bg-zinc-800 hover:bg-sky-500 active:bg-sky-400 cursor-col-resize shrink-0 transition-colors z-20"
          title="Drag to resize sidebar"
        />

        {/* RIGHT AREA: CONDITIONAL VIEW */}
        {activeView === "working_copy" ? (
          <WorkingCopyView
            repoPath={repoPath}
            refreshKey={refreshKey}
            isMerging={Boolean(summary?.is_merging)}
            externalEditor={externalEditor}
            onOpenAppSettings={() => setIsAppSettingsOpen(true)}
            onCommitSuccess={handleCommitSuccess}
            onStatusChange={() => refreshAll(false, false)}
          />
        ) : activeView === "stash" && selectedStash ? (
          /* STASH PREVIEW VIEW */
          <div className="flex-1 flex flex-col overflow-hidden bg-[#141416]">
            {/* Stash Header */}
            <div className="px-4 py-3 bg-[#1c1c1f] border-b border-zinc-800 flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0 flex-1">
                <div className="flex items-center space-x-2">
                  <Archive size={15} className="text-orange-400 shrink-0" />
                  <span className="text-xs font-semibold text-orange-300">
                    {selectedStash.reference}
                  </span>
                  {selectedStash.branch && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700 font-medium">
                      on {selectedStash.branch}
                    </span>
                  )}
                  <span className="text-[11px] text-zinc-500">
                    {formatDate(selectedStash.timestamp)}
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-zinc-100 truncate">
                  {selectedStash.message}
                </p>
              </div>

              <div className="flex items-center space-x-2 shrink-0">
                <button
                  onClick={() => handleApplyStash(selectedStash)}
                  disabled={isStashOperating}
                  className="flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 rounded text-xs font-medium transition cursor-pointer disabled:opacity-50"
                >
                  <Play size={13} />
                  <span>Apply</span>
                </button>
                <button
                  onClick={() => handlePopStash(selectedStash)}
                  disabled={isStashOperating}
                  className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-300 rounded text-xs font-medium transition cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 size={13} />
                  <span>Pop</span>
                </button>
                <button
                  onClick={() => handleDropStash(selectedStash)}
                  disabled={isStashOperating}
                  className="flex items-center space-x-1.5 px-3 py-1.5 bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-red-300 rounded text-xs font-medium transition cursor-pointer disabled:opacity-50"
                >
                  <Trash2 size={13} />
                  <span>Delete</span>
                </button>
              </div>
            </div>

            {/* Stash Files & Diff Split */}
            <div className="flex-1 flex min-h-0 overflow-hidden bg-[#1c1c1f] text-xs">
              <div
                style={{ width: `${fileListPercent}%` }}
                className="flex flex-col shrink-0 border-r border-zinc-800 overflow-hidden"
              >
                <div className="px-3 py-2 bg-[#1e1e22] border-b border-zinc-800 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider shrink-0">
                  Stashed Files ({stashFiles.length})
                </div>
                <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
                  <FileTree
                    files={stashFiles}
                    selectedFile={selectedStashFile}
                    onSelectFile={(f) => setSelectedStashFile(f)}
                    loading={loadingStashFiles}
                  />
                </div>
              </div>

              <div
                onMouseDown={handleHorizontalResize}
                className="w-1.5 h-full bg-zinc-800 hover:bg-sky-500 active:bg-sky-400 cursor-col-resize shrink-0 transition-colors z-20"
                title="Drag to resize files width"
              />

              <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
                <DiffViewer
                  diffText={stashDiffText}
                  loading={loadingStashDiff}
                  filePath={selectedStashFile?.path}
                />
              </div>
            </div>
          </div>
        ) : (
          /* HISTORY GRAPH VIEW */
          <div className="flex-1 flex flex-col overflow-hidden bg-[#141416]">
            {error && (
              <div className="m-3 p-3 bg-red-950/40 border border-red-800 text-red-300 rounded text-xs">
                <strong>Error:</strong> {error}
              </div>
            )}

            {/* HISTORY GRAPH TOOLBAR */}
            <div className="px-3 py-1 bg-[#18181b] border-b border-zinc-800 flex items-center justify-between gap-2 text-[11px] text-zinc-400 shrink-0 flex-wrap">
              <div className="flex items-center space-x-2 min-w-0 flex-1">
                <span className="font-medium text-zinc-400 shrink-0">
                  History
                </span>

                {/* Search & Filter Bar */}
                <div className="flex items-center bg-[#141416] border border-zinc-800 focus-within:border-sky-500/70 rounded overflow-hidden min-w-[240px] max-w-md flex-1">
                  <select
                    value={historyFilterField}
                    onChange={(e) => setHistoryFilterField(e.target.value as CommitFilterField)}
                    className="bg-[#1b1b1f] text-zinc-300 text-[11px] px-2 py-0.5 border-r border-zinc-800 focus:outline-hidden cursor-pointer shrink-0"
                    title="Filter field"
                  >
                    <option value="all">All</option>
                    <option value="message">Message</option>
                    <option value="author">Author</option>
                    <option value="hash">Hash</option>
                    <option value="path">File Path</option>
                  </select>
                  <div className="relative flex items-center flex-1 min-w-0">
                    <Search
                      size={12}
                      className="text-zinc-500 ml-2 shrink-0 pointer-events-none"
                    />
                    <input
                      ref={historySearchInputRef}
                      type="text"
                      value={historyFilterQuery}
                      onChange={(e) => setHistoryFilterQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          void applyHistoryFilter(historyFilterQuery, historyFilterField);
                        } else if (e.key === "Escape" && historyFilterQuery) {
                          e.stopPropagation();
                          handleClearHistoryFilter();
                        }
                      }}
                      placeholder={
                        historyFilterField === "message"
                          ? "Filter by commit message..."
                          : historyFilterField === "author"
                          ? "Filter by author name or email..."
                          : historyFilterField === "hash"
                          ? "Filter by commit hash..."
                          : historyFilterField === "path"
                          ? "Filter by file path (e.g. src/App.tsx)..."
                          : "Search commits (Ctrl+F)..."
                      }
                      className="w-full bg-transparent px-1.5 py-0.5 text-[11px] text-zinc-200 placeholder-zinc-500 focus:outline-hidden"
                    />
                    {isFilteringCommits && (
                      <RefreshCw
                        size={11}
                        className="animate-spin text-sky-400 mr-1.5 shrink-0"
                      />
                    )}
                    {historyFilterQuery && (
                      <button
                        type="button"
                        onClick={handleClearHistoryFilter}
                        className="p-0.5 mr-1 rounded text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition cursor-pointer shrink-0"
                        title="Clear filter (Esc)"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </div>

                {historyFilterQuery.trim() && (
                  <span className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px] shrink-0">
                    <span>
                      {commits.length}
                      {hasMoreCommits ? "+" : ""} match{commits.length === 1 && !hasMoreCommits ? "" : "es"}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearHistoryFilter}
                      className="hover:text-sky-100 cursor-pointer"
                      title="Clear filter"
                    >
                      <X size={10} />
                    </button>
                  </span>
                )}

                {jumpingTarget && (
                  <span className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px] truncate">
                    <RefreshCw size={11} className="animate-spin shrink-0" />
                    <span className="truncate">
                      Loading history to &apos;{jumpingTarget.label}&apos;...
                    </span>
                  </span>
                )}
              </div>
              <div className="flex items-center space-x-3">
                <div className="flex items-center space-x-1.5">
                  <span className="text-zinc-500">Order:</span>
                  <div className="inline-flex rounded bg-zinc-900 border border-zinc-800 p-0.5">
                    <button
                      type="button"
                      onClick={() => handleGraphOrderChange("date")}
                      className={`px-2 py-0.5 rounded text-[11px] transition cursor-pointer ${
                        graphOrder === "date"
                          ? "bg-zinc-700/80 text-sky-300 font-medium"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                      title="Chronological order (--date-order), like SourceTree and OpenIDEA"
                    >
                      Date
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGraphOrderChange("topo")}
                      className={`px-2 py-0.5 rounded text-[11px] transition cursor-pointer ${
                        graphOrder === "topo"
                          ? "bg-zinc-700/80 text-sky-300 font-medium"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                      title="Topological order (--topo-order), grouping each branch together"
                    >
                      Topo
                    </button>
                  </div>
                </div>

                <div className="flex items-center space-x-1.5">
                  <span className="text-zinc-500">Lanes:</span>
                  <div className="inline-flex rounded bg-zinc-900 border border-zinc-800 p-0.5">
                    <button
                      type="button"
                      onClick={() => handleGraphLanesChange("fixed")}
                      className={`px-2 py-0.5 rounded text-[11px] transition cursor-pointer ${
                        graphLanes === "fixed"
                          ? "bg-zinc-700/80 text-sky-300 font-medium"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                      title="Fixed lanes: branches stay in their column with fewer diagonal crossings"
                    >
                      Fixed
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGraphLanesChange("compact")}
                      className={`px-2 py-0.5 rounded text-[11px] transition cursor-pointer ${
                        graphLanes === "compact"
                          ? "bg-zinc-700/80 text-sky-300 font-medium"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                      title="Compact lanes: shift active branches left as intermediate branches close (SourceTree / OpenIDEA style)"
                    >
                      Compact
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* COMMIT GRAPH TABLE (Virtualized, occupies remaining vertical space) */}
            <div
              ref={historyScrollRef}
              onScroll={handleHistoryScroll}
              className="flex-1 min-h-0 overflow-auto"
            >
              <table className="w-full border-collapse text-left text-xs table-fixed">
                <thead className="sticky top-0 bg-[#1e1e22] text-zinc-400 border-b border-zinc-800 z-10 text-[11px] select-none">
                  <tr>
                    {historyColumns.map((colId, colIdx) => {
                      const isDragging = draggingHistoryCol === colId;
                      const isLastCol = colIdx === historyColumns.length - 1;
                      const showLeftDrop =
                        historyColDropIndicator?.colId === colId &&
                        historyColDropIndicator.side === "left";
                      const showRightDrop =
                        historyColDropIndicator?.colId === colId &&
                        historyColDropIndicator.side === "right";
                      return (
                        <th
                          key={colId}
                          ref={(el) => {
                            if (el) {
                              historyColHeaderRefs.current.set(colId, el);
                            } else {
                              historyColHeaderRefs.current.delete(colId);
                            }
                          }}
                          style={{ width: `${historyColumnWidths[colId]}px` }}
                          onMouseDown={(e) => handleHistoryColumnDragStart(e, colId)}
                          className={`relative py-1 px-2.5 font-semibold border-r border-zinc-800/70 last:border-r-0 cursor-grab active:cursor-grabbing transition-colors hover:bg-zinc-800/50 ${
                            isDragging ? "opacity-50 bg-zinc-800/60" : ""
                          }`}
                          title={
                            isLastCol
                              ? "Drag to reorder column"
                              : "Drag to reorder column; drag right border to resize"
                          }
                        >
                          {showLeftDrop && (
                            <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-0.5 bg-sky-400 z-30" />
                          )}
                          {showRightDrop && (
                            <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-0.5 bg-sky-400 z-30" />
                          )}
                          <span className="truncate block pr-1.5">
                            {HISTORY_COLUMN_LABELS[colId]}
                          </span>
                          {!isLastCol && (
                            <div
                              onMouseDown={(e) => handleHistoryColumnResizeStart(e, colId)}
                              className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-sky-500/70 active:bg-sky-400 transition-colors z-20"
                              title={`Drag to resize ${HISTORY_COLUMN_LABELS[colId]} / ${HISTORY_COLUMN_LABELS[historyColumns[colIdx + 1]]}`}
                            />
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="font-normal">
                  {(() => {
                    const totalRows = commits.length;
                    if (totalRows === 0) {
                      const hasFilter = Boolean(historyFilterQuery.trim());
                      return (
                        <tr>
                          <td
                            colSpan={historyColumns.length}
                            className="py-12 px-4 text-center text-zinc-500"
                          >
                            {isFilteringCommits ? (
                              <div className="inline-flex items-center space-x-2 text-xs text-zinc-400">
                                <RefreshCw size={14} className="animate-spin text-sky-400" />
                                <span>Searching commit history...</span>
                              </div>
                            ) : hasFilter ? (
                              <div className="flex flex-col items-center space-y-2">
                                <Search size={20} className="text-zinc-600" />
                                <div className="text-xs font-medium text-zinc-300">
                                  No commits match your filter
                                </div>
                                <div className="text-[11px] text-zinc-500">
                                  No results for{" "}
                                  <span className="text-zinc-300 font-mono">
                                    &quot;{historyFilterQuery.trim()}&quot;
                                  </span>{" "}
                                  in <span className="text-zinc-300">{historyFilterField}</span>.
                                </div>
                                <button
                                  type="button"
                                  onClick={handleClearHistoryFilter}
                                  className="mt-1 px-3 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium transition cursor-pointer"
                                >
                                  Clear Filter
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs">No commits in this repository yet.</span>
                            )}
                          </td>
                        </tr>
                      );
                    }
                    const startIndex = Math.max(
                      0,
                      Math.floor(historyScrollTop / HISTORY_ROW_HEIGHT) - HISTORY_OVERSCAN,
                    );
                    const visibleCount =
                      Math.ceil(historyViewportHeight / HISTORY_ROW_HEIGHT) + HISTORY_OVERSCAN * 2;
                    const endIndex = Math.min(totalRows, startIndex + visibleCount);
                    const topSpacerHeight = startIndex * HISTORY_ROW_HEIGHT;
                    const bottomSpacerHeight = Math.max(
                      0,
                      (totalRows - endIndex) * HISTORY_ROW_HEIGHT,
                    );
                    const visibleCommits = commits.slice(startIndex, endIndex);

                    return (
                      <>
                        {topSpacerHeight > 0 && (
                          <tr aria-hidden="true" style={{ height: `${topSpacerHeight}px` }}>
                            <td colSpan={historyColumns.length} className="p-0 border-0" />
                          </tr>
                        )}
                        {visibleCommits.map((c) => {
                          const isUncommitted = c.hash === "uncommitted";
                          const isSelected = selectedCommit?.hash === c.hash;
                          return (
                            <tr
                              key={c.hash}
                              onClick={() => {
                                if (isUncommitted) {
                                  setActiveView("working_copy");
                                } else {
                                  setSelectedTagName(null);
                                  setSelectedCommit(c);
                                }
                              }}
                              onContextMenu={(e) => {
                                if (isUncommitted) return;
                                e.preventDefault();
                                e.stopPropagation();
                                const menuWidth = 230;
                                const menuHeight = 270;
                                const x = Math.min(e.clientX, window.innerWidth - menuWidth - 8);
                                const y = Math.min(e.clientY, window.innerHeight - menuHeight - 8);
                                setCommitContextMenu({ x, y, commit: c });
                              }}
                              className={`cursor-pointer transition-colors ${
                                isSelected
                                  ? "bg-blue-600/20 text-zinc-100"
                                  : isUncommitted
                                  ? "hover:bg-amber-950/20 text-amber-300"
                                  : "hover:bg-zinc-800/50 text-zinc-300"
                              }`}
                              style={{ height: `${HISTORY_ROW_HEIGHT}px` }}
                            >
                              {historyColumns.map((colId) => {
                                switch (colId) {
                                  case "graph":
                                    return (
                                      <td key={colId} className="p-0 align-middle overflow-hidden">
                                        <GraphCell
                                          node_col={c.node_col}
                                          color_index={c.color_index}
                                          max_col={c.max_col}
                                          segments={c.segments}
                                          isSelected={isSelected}
                                          isUncommitted={isUncommitted}
                                        />
                                      </td>
                                    );
                                  case "description":
                                    return (
                                      <td key={colId} className="py-0 px-2.5 truncate font-normal leading-tight">
                                        <div className="flex items-center space-x-1.5 overflow-hidden">
                                          {isUncommitted ? (
                                            <span className="font-semibold text-amber-400 italic flex items-center space-x-1.5">
                                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
                                              <span>Uncommitted changes</span>
                                            </span>
                                          ) : (
                                            <>
                                              {c.refs.map((ref) => {
                                                const isTag = ref.startsWith("tag: ");
                                                const displayRef = isTag ? ref.slice(5) : ref;
                                                return (
                                                  <span
                                                    key={ref}
                                                    className={`text-[9px] leading-none px-1.5 py-[1px] rounded-full font-semibold shrink-0 inline-flex items-center space-x-1 ${
                                                      ref.includes("HEAD")
                                                        ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                                                        : isTag
                                                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                                                        : ref.includes("origin/")
                                                        ? "bg-purple-500/20 text-purple-300 border border-purple-500/40"
                                                        : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                                                    }`}
                                                  >
                                                    {isTag && <Tag size={9} className="shrink-0" />}
                                                    <span>{displayRef}</span>
                                                  </span>
                                                );
                                              })}
                                              <span className="truncate">{c.summary}</span>
                                            </>
                                          )}
                                        </div>
                                      </td>
                                    );
                                  case "hash":
                                    return (
                                      <td key={colId} className="py-0 px-2.5 text-zinc-400 text-[11px] truncate leading-tight">
                                        {isUncommitted ? "—" : c.short_hash}
                                      </td>
                                    );
                                  case "author": {
                                    const authorDisplay = isUncommitted
                                      ? "—"
                                      : c.author_email
                                      ? `${c.author_name} <${c.author_email}>`
                                      : c.author_name;
                                    return (
                                      <td
                                        key={colId}
                                        className="py-0 px-2.5 truncate text-zinc-400 text-[11px] leading-tight"
                                        title={isUncommitted ? undefined : authorDisplay}
                                      >
                                        {authorDisplay}
                                      </td>
                                    );
                                  }
                                  case "date":
                                    return (
                                      <td key={colId} className="py-0 px-2.5 text-zinc-500 text-[11px] truncate leading-tight">
                                        {isUncommitted ? "—" : formatDate(c.timestamp)}
                                      </td>
                                    );
                                }
                              })}
                            </tr>
                          );
                        })}
                        {bottomSpacerHeight > 0 && (
                          <tr aria-hidden="true" style={{ height: `${bottomSpacerHeight}px` }}>
                            <td colSpan={historyColumns.length} className="p-0 border-0" />
                          </tr>
                        )}
                        {isLoadingMoreCommits && (
                          <tr>
                            <td
                              colSpan={historyColumns.length}
                              className="py-2 text-center text-[11px] text-zinc-500"
                            >
                              Loading more commits...
                            </td>
                          </tr>
                        )}
                      </>
                    );
                  })()}
                </tbody>
              </table>
            </div>

            {/* VERTICAL RESIZER HANDLE (between commits table and bottom panel) */}
            {selectedCommit && (
              <div
                onMouseDown={handleVerticalResize}
                className="h-1.5 w-full bg-zinc-800 hover:bg-sky-500 active:bg-sky-400 cursor-row-resize shrink-0 transition-colors z-20"
                title="Drag to resize bottom panel"
              />
            )}

            {/* BOTTOM COMMIT INSPECTION PANEL (Default 50% vertical space, adjustable) */}
            {selectedCommit && (
              <div
                style={{ height: `${bottomHeightPercent}%` }}
                className="bg-[#1c1c1f] flex shrink-0 text-xs overflow-hidden"
              >
                {/* Left Column: Commit Detailed Info & Changed Files (~42% default width) */}
                <div
                  style={{ width: `${fileListPercent}%` }}
                  className="flex flex-col h-full shrink-0 overflow-hidden"
                >
                  {/* TOP SUB-PANEL: COMMIT DETAILED INFORMATION (~40% default height) */}
                  <div
                    style={{ height: `${commitInfoPercent}%` }}
                    className="flex flex-col shrink-0 overflow-y-auto min-h-0 bg-[#1e1e22] p-2.5 space-y-2 select-text border-b border-zinc-800/80"
                  >
                    {/* Header row: Full hash & Date */}
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="flex items-center space-x-1.5 min-w-0 flex-1">
                        <span
                          onClick={() => handleCopyHash(selectedCommit.hash)}
                          className="text-amber-400 font-semibold text-[11px] truncate cursor-pointer hover:underline hover:text-amber-300 transition"
                          title="Click to copy full Hash"
                        >
                          {selectedCommit.hash}
                        </span>
                        {copiedHash ? (
                          <span className="text-[9px] text-emerald-400 font-sans font-medium px-1 rounded bg-emerald-950/60 border border-emerald-800/60 shrink-0">
                            Copied!
                          </span>
                        ) : (
                          <button
                            onClick={() => handleCopyHash(selectedCommit.hash)}
                            className="text-zinc-500 hover:text-zinc-300 p-0.5 rounded cursor-pointer shrink-0"
                            title="Copy Hash"
                          >
                            <Copy size={11} />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center text-zinc-400 text-[10px] space-x-1 shrink-0">
                        <Clock size={11} className="text-zinc-500" />
                        <span>{formatDate(selectedCommit.timestamp)}</span>
                      </div>
                    </div>

                    {/* Author row: Name & Email */}
                    <div className="flex items-center space-x-1.5 text-[11px]">
                      <User size={12} className="text-zinc-400 shrink-0" />
                      <span className="font-semibold text-zinc-200">{selectedCommit.author_name}</span>
                      {selectedCommit.author_email && (
                        <span className="text-zinc-400 text-[10px] truncate">
                          &lt;{selectedCommit.author_email}&gt;
                        </span>
                      )}
                    </div>

                    {/* Parent commits row (if any) - without surrounding box */}
                    {selectedCommit.parents.length > 0 && (
                      <div className="flex items-center space-x-1 text-[10px]">
                        <span className="text-zinc-500 font-semibold uppercase tracking-wider text-[9px]">
                          # Parents:
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {selectedCommit.parents.map((parentHash) => {
                            const shortP = parentHash.length >= 7 ? parentHash.slice(0, 7) : parentHash;
                            const parentCommit = commits.find((c) => c.hash.startsWith(shortP) || parentHash.startsWith(c.hash));
                            return (
                              <button
                                key={parentHash}
                                onClick={() => {
                                  if (parentCommit) setSelectedCommit(parentCommit);
                                }}
                                className="text-sky-400 hover:text-sky-300 hover:underline text-[10px] cursor-pointer transition mr-1.5"
                                title={parentCommit ? `Jump to parent commit: ${parentCommit.summary}` : parentHash}
                              >
                                {shortP}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Commit Subject / Summary */}
                    <div className="font-semibold text-zinc-100 text-[11px] leading-snug">
                      {selectedCommit.summary}
                    </div>

                    {/* Commit Description / Body (if present) */}
                    {selectedCommit.body && (
                      <div className="text-zinc-300 text-[11px] font-normal leading-relaxed whitespace-pre-wrap pt-1 border-t border-zinc-800/60">
                        {selectedCommit.body}
                      </div>
                    )}
                  </div>

                  {/* HORIZONTAL RESIZER BETWEEN COMMIT INFO & FILE TREE */}
                  <div
                    onMouseDown={handleCommitInfoResize}
                    className="h-1.5 w-full bg-zinc-800 hover:bg-sky-500 active:bg-sky-400 cursor-row-resize shrink-0 transition-colors z-10"
                    title="Drag to resize commit info and files"
                  />

                  {/* BOTTOM SUB-PANEL: FILE TREE (~60% default height) */}
                  <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
                    <FileTree
                      files={commitFiles}
                      selectedFile={selectedFile}
                      onSelectFile={(f) => setSelectedFile(f)}
                      loading={loadingFiles}
                    />
                  </div>
                </div>

                {/* HORIZONTAL RESIZER HANDLE (between Left Column and Diff Viewer) */}
                <div
                  onMouseDown={handleHorizontalResize}
                  className="w-1.5 h-full bg-zinc-800 hover:bg-sky-500 active:bg-sky-400 cursor-col-resize shrink-0 transition-colors z-20"
                  title="Drag to resize files width"
                />

                {/* Right Column: Unified Diff Viewer */}
                <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
                  <DiffViewer
                    diffText={diffText}
                    loading={loadingDiff}
                    filePath={selectedFile?.path}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* PULL MODAL */}
      <PullModal
        isOpen={isPullOpen}
        onClose={() => setIsPullOpen(false)}
        repoPath={repoPath}
        currentBranch={summary?.current_branch || null}
        remotes={sortedRemotes}
        remoteBranches={remoteBranches}
        onSuccess={(output) => {
          refreshAll();
          setOperationModal({
            status: "success",
            title: "Pull Completed",
            message: "Changes pulled from remote successfully.",
            output,
          });
        }}
        onConflict={(output) => {
          refreshAll(true);
          setActiveView("working_copy");
          setOperationModal({
            status: "success",
            title: "Pull Merge Conflicts Detected",
            message:
              "Pull resulted in merge conflicts. Please resolve them in File Status and commit, or abort the merge.",
            output,
          });
        }}
        onCancelled={() => {
          refreshAll(true);
          showToast("Pull cancelled.", "success");
        }}
      />

      {/* PUSH MODAL */}
      <PushModal
        isOpen={isPushOpen}
        onClose={() => setIsPushOpen(false)}
        repoPath={repoPath}
        currentBranch={summary?.current_branch || null}
        localBranches={localBranches}
        remotes={sortedRemotes}
        aheadCount={aheadBehind.ahead}
        onSuccess={(output) => {
          refreshAll();
          setOperationModal({
            status: "success",
            title: "Push Completed",
            message: "Changes pushed to remote successfully.",
            output,
          });
        }}
        onCancelled={() => {
          refreshAll(true);
          showToast("Push cancelled.", "success");
        }}
      />

      {/* MANAGE REMOTES MODAL */}
      <ManageRemotesModal
        isOpen={isManageRemotesOpen}
        onClose={() => setIsManageRemotesOpen(false)}
        repoPath={repoPath}
        remotes={sortedRemotes}
        defaultRemote={effectiveDefaultRemote}
        onSetDefaultRemote={handleSetDefaultRemote}
        onRefresh={() => {
          refreshAll();
        }}
      />

      {/* CREATE BRANCH MODAL */}
      <CreateBranchModal
        isOpen={isCreateBranchOpen}
        onClose={() => {
          setIsCreateBranchOpen(false);
          setBranchBaseCommit(null);
          setBranchBaseOption("head");
        }}
        repoPath={repoPath}
        currentBranch={summary?.current_branch || null}
        currentCommit={branchBaseCommit || selectedCommit}
        commits={commits}
        existingLocalBranches={localBranches.map((b) => b.name)}
        initialBaseOption={branchBaseOption}
        onSuccess={() => {
          refreshAll();
        }}
      />

      {/* CHECKOUT REMOTE BRANCH MODAL */}
      {checkoutRemoteTarget && (
        <CheckoutRemoteModal
          isOpen={!!checkoutRemoteTarget}
          onClose={() => setCheckoutRemoteTarget(null)}
          repoPath={repoPath}
          remoteBranchName={checkoutRemoteTarget.name}
          existingLocalBranches={localBranches.map((b) => b.name)}
          onSuccess={() => {
            refreshAll();
          }}
          onLocalChangesConflict={(localBranch, remoteBranch, track, errorDetails) => {
            setConfirmCheckoutTarget({
              kind: "remote",
              localBranch,
              remoteBranch,
              track,
              conflictDetected: true,
              conflictDetails: errorDetails,
            });
          }}
        />
      )}

      {/* MERGE MODAL */}
      <MergeModal
        isOpen={isMergeOpen}
        onClose={() => {
          setIsMergeOpen(false);
          setMergeSourceBranch(null);
        }}
        repoPath={repoPath}
        currentBranch={summary?.current_branch || null}
        localBranches={localBranches}
        remoteBranches={remoteBranches}
        initialSourceBranch={mergeSourceBranch}
        onSuccess={handleMergeSuccess}
      />

      {/* CONFIRM CHECKOUT WITH UNCOMMITTED CHANGES MODAL */}
      {confirmCheckoutTarget && (
        <ConfirmCheckoutModal
          isOpen={!!confirmCheckoutTarget}
          onClose={() => setConfirmCheckoutTarget(null)}
          targetBranchName={
            confirmCheckoutTarget.kind === "local"
              ? confirmCheckoutTarget.branchName
              : confirmCheckoutTarget.localBranch
          }
          conflictDetected={confirmCheckoutTarget.conflictDetected}
          conflictDetails={confirmCheckoutTarget.conflictDetails}
          onConfirm={handleConfirmCheckout}
        />
      )}

      {/* COMMIT CONTEXT MENU */}
      {commitContextMenu && (
        <div
          style={{ top: commitContextMenu.y, left: commitContextMenu.x }}
          className="fixed z-50 w-56 bg-zinc-900 border border-zinc-700 rounded-md shadow-2xl py-1 text-xs text-zinc-200"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-3 py-1.5 text-[10px] text-zinc-500 border-b border-zinc-800 truncate">
            {commitContextMenu.commit.short_hash} · {commitContextMenu.commit.summary}
          </div>
          <button
            onClick={() => {
              const target = commitContextMenu.commit;
              setCommitContextMenu(null);
              handleCheckoutCommit(target);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-zinc-800 flex items-center space-x-2 cursor-pointer transition-colors"
          >
            <GitCommit size={13} className="text-sky-400" />
            <span>Checkout Commit...</span>
          </button>
          <button
            onClick={() => {
              const target = commitContextMenu.commit;
              setCommitContextMenu(null);
              handleCreateBranchFromCommit(target);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-zinc-800 flex items-center space-x-2 cursor-pointer transition-colors"
          >
            <GitBranch size={13} className="text-purple-400" />
            <span>Create Branch...</span>
          </button>
          <button
            onClick={() => {
              const targetHash = commitContextMenu.commit.hash;
              setCommitContextMenu(null);
              handleOpenCreateTag(targetHash);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-zinc-800 flex items-center space-x-2 cursor-pointer transition-colors"
          >
            <Tag size={13} className="text-amber-400" />
            <span>Tag...</span>
          </button>

          <div className="my-1 border-t border-zinc-800" />

          <button
            onClick={() => {
              const target = commitContextMenu.commit;
              setCommitContextMenu(null);
              handleCherryPickCommit(target);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-zinc-800 flex items-center space-x-2 cursor-pointer transition-colors"
          >
            <GitPullRequest size={13} className="text-emerald-400" />
            <span>Cherry-pick...</span>
          </button>
          <button
            onClick={() => {
              const target = commitContextMenu.commit;
              setCommitContextMenu(null);
              handleRevertCommit(target);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-zinc-800 flex items-center space-x-2 cursor-pointer transition-colors"
          >
            <Undo2 size={13} className="text-orange-400" />
            <span>Revert Commit...</span>
          </button>
          <button
            onClick={() => {
              const target = commitContextMenu.commit;
              setCommitContextMenu(null);
              setResetTargetCommit(target);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-red-950/40 text-red-300 flex items-center space-x-2 cursor-pointer transition-colors"
          >
            <AlertTriangle size={13} className="text-red-400" />
            <span>Reset Branch to Here...</span>
          </button>

          <div className="my-1 border-t border-zinc-800" />

          <button
            onClick={() => {
              const hash = commitContextMenu.commit.hash;
              const shortHash = commitContextMenu.commit.short_hash;
              setCommitContextMenu(null);
              navigator.clipboard.writeText(hash);
              showToast(`Copied hash ${shortHash}`, "success", 2500);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-zinc-800 flex items-center space-x-2 cursor-pointer transition-colors"
          >
            <Copy size={13} className="text-zinc-400" />
            <span>Copy Commit Hash</span>
          </button>
        </div>
      )}

      {/* RESET COMMIT MODAL */}
      <ResetCommitModal
        isOpen={!!resetTargetCommit}
        onClose={() => setResetTargetCommit(null)}
        currentBranch={summary?.current_branch || null}
        commit={resetTargetCommit}
        onConfirm={handleConfirmResetCommit}
      />

      {/* WORKFLOW MODAL */}
      <WorkflowModal
        isOpen={isWorkflowOpen}
        onClose={() => setIsWorkflowOpen(false)}
        repoPath={repoPath}
        currentBranch={summary?.current_branch || null}
        onInitialized={() => refreshAll(true)}
        onStartWorkflowBranch={handleStartWorkflowBranch}
        onFinishWorkflowBranch={handleFinishWorkflowBranch}
      />

      {/* HOOKS MODAL */}
      <HooksModal
        isOpen={isHooksOpen}
        onClose={() => setIsHooksOpen(false)}
        repoPath={repoPath}
        onSaved={(msg) => showToast(msg, "success")}
      />

      {/* NEW TAB MODAL (ADD / CLONE / CREATE) */}
      <NewTabModal
        isOpen={isNewTabModalOpen}
        onClose={() => setIsNewTabModalOpen(false)}
        activeRepoPath={repoPath}
        recentRepos={recentRepos}
        invalidRepoPaths={invalidRepoPaths}
        onSelectRecent={handleSelectRecentRepo}
        onRemoveRecent={handleRemoveRecent}
        onClearRecents={handleClearRecents}
        onAddExisting={async (path, title) => {
          await loadRepository(path, { customName: title });
        }}
        onCloneRepo={handleCloneRepository}
        onCreateRepo={handleCreateRepository}
      />

      {/* REPOSITORY SETTINGS MODAL */}
      <RepoSettingsModal
        isOpen={isRepoSettingsOpen}
        onClose={() => setIsRepoSettingsOpen(false)}
        repoPath={repoPath}
        repoTitle={
          openTabs.find((t) => t.path.toLowerCase() === repoPath.toLowerCase())?.name ||
          summary?.name ||
          ""
        }
        remotes={remotes}
        onRefresh={() => refreshAll(true)}
        onRenameTitle={handleRenameRepoTitle}
      />

      {/* CREATE TAG MODAL */}
      <CreateTagModal
        isOpen={isCreateTagOpen}
        onClose={() => {
          setIsCreateTagOpen(false);
          setTagTargetHash(null);
        }}
        repoPath={repoPath}
        currentBranch={summary?.current_branch || null}
        commits={commits}
        remotes={remotes}
        initialTargetHash={tagTargetHash}
        onSuccess={(tagName, pushedToRemote) => {
          refreshAll();
          if (pushedToRemote) {
            setOperationModal({
              status: "success",
              title: "Tag Created & Pushed",
              message: `Tag '${tagName}' was created and pushed to '${pushedToRemote}' successfully.`,
            });
          } else {
            showToast(`Tag '${tagName}' created successfully`, "success");
          }
        }}
      />

      {/* DELETE TAG MODAL */}
      <DeleteTagModal
        isOpen={!!deleteTagTarget}
        onClose={() => setDeleteTagTarget(null)}
        repoPath={repoPath}
        tag={deleteTagTarget}
        remotes={remotes}
        onConfirm={handleConfirmDeleteTag}
      />

      {/* DELETE BRANCH MODAL */}
      <DeleteBranchModal
        isOpen={!!deleteBranchTarget}
        onClose={() => setDeleteBranchTarget(null)}
        branch={deleteBranchTarget}
        onConfirm={handleConfirmDeleteBranch}
      />

      {/* STASH MODAL */}
      <StashModal
        isOpen={isStashModalOpen}
        onClose={() => setIsStashModalOpen(false)}
        repoPath={repoPath}
        currentBranch={summary?.current_branch || null}
        onSuccess={() => {
          refreshAll();
          setFetchToast({
            message: "Changes stashed successfully",
            type: "success",
          });
          setTimeout(() => setFetchToast(null), 4000);
        }}
      />

      {/* OPERATION PROGRESS / RESULT MODAL */}
      <OperationModal
        state={operationModal}
        onClose={() => setOperationModal(null)}
      />

      {/* ERROR MODAL (DISMISSED WITH ACEPTAR BUTTON) */}
      <AppSettingsModal
        isOpen={isAppSettingsOpen}
        onClose={() => setIsAppSettingsOpen(false)}
        themeMode={themeMode}
        onThemeChange={setThemeMode}
        monoFont={monoFont}
        onMonoFontChange={setMonoFont}
        autoCheckUpdates={autoCheckUpdates}
        onAutoCheckUpdatesChange={setAutoCheckUpdates}
        externalEditor={externalEditor}
        onExternalEditorChange={setExternalEditor}
      />

      <AboutModal
        isOpen={isAboutOpen}
        onClose={() => setIsAboutOpen(false)}
        gitVersion={gitVersion}
        updateInfo={updateInfo}
        onUpdateFound={(info) => setUpdateInfo(info)}
      />

      <UpdateModal
        isOpen={isUpdateModalOpen}
        onClose={() => setIsUpdateModalOpen(false)}
        updateInfo={updateInfo}
      />

      {/* GIT NOT INSTALLED BLOCKING OVERLAY */}
      {gitAvailable === false && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-6">
          <div className="w-full max-w-md bg-[#1f1f23] border border-amber-700/70 rounded-lg shadow-2xl overflow-hidden text-xs text-zinc-200">
            <div className="flex items-center space-x-2.5 px-4 py-3 bg-[#27272b] border-b border-zinc-700/80">
              <AlertTriangle size={18} className="text-amber-400 shrink-0" />
              <h2 className="text-sm font-semibold text-zinc-100">Git Not Found</h2>
            </div>
            <div className="p-5 space-y-3 leading-relaxed">
              <p className="text-zinc-200">
                <strong>CD Git</strong> requires Git to be installed and available in your system <code className="px-1 py-0.5 rounded bg-zinc-800 text-[11px]">PATH</code>.
              </p>
              <p className="text-zinc-400 text-[11px]">
                Please install Git and restart CD Git (or click <strong>Check Again</strong> once installed).
              </p>
            </div>
            <div className="flex items-center justify-end space-x-2 px-4 py-3 bg-[#242428] border-t border-zinc-800">
              <button
                type="button"
                disabled={checkingGit}
                onClick={() => verifyGitAvailability()}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 font-medium transition cursor-pointer"
              >
                <RefreshCw size={13} className={checkingGit ? "animate-spin" : ""} />
                <span>{checkingGit ? "Checking..." : "Check Again"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  openRemoteUrl("https://git-scm.com/downloads").catch(() => {
                    window.open("https://git-scm.com/downloads", "_blank", "noopener,noreferrer");
                  });
                }}
                className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold transition cursor-pointer shadow"
              >
                <span>Download Git</span>
                <ExternalLink size={12} />
              </button>
            </div>
          </div>
        </div>
      )}

      {errorModal && (
        <ErrorModal
          isOpen={!!errorModal}
          onClose={() => setErrorModal(null)}
          title={errorModal.title}
          message={errorModal.message}
        />
      )}

      {/* FETCH NOTIFICATION TOAST */}
      {fetchToast && (
        <div
          className={`fixed bottom-4 right-4 z-50 flex items-center space-x-2 px-3.5 py-2 rounded shadow-xl text-xs border transition-all ${
            fetchToast.type === "success"
              ? "bg-emerald-950/90 border-emerald-700 text-emerald-200"
              : "bg-red-950/90 border-red-700 text-red-200"
          }`}
        >
          {fetchToast.type === "success" ? (
            <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle size={15} className="text-red-400 shrink-0" />
          )}
          <span>{fetchToast.message}</span>
        </div>
      )}
    </div>
  );
}

export default App;
