import { getVersion } from "@tauri-apps/api/app";
import packageJson from "../../package.json";

export const GITHUB_RELEASES_API =
  "https://api.github.com/repos/formatocd/cd-git/releases/latest";
export const GITHUB_RELEASES_PAGE =
  "https://github.com/formatocd/cd-git/releases";

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  releaseName: string;
  releaseNotes: string;
  publishedAt?: string;
  hasUpdate: boolean;
}

function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, "");
}

function parseVersionParts(version: string): {
  nums: [number, number, number];
  isPrerelease: boolean;
} {
  const cleaned = normalizeVersion(version);
  const [base, prerelease] = cleaned.split("-", 2);
  const parts = base.split(".").map((n) => {
    const parsed = parseInt(n, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  });
  return {
    nums: [parts[0] || 0, parts[1] || 0, parts[2] || 0],
    isPrerelease: Boolean(prerelease),
  };
}

/**
 * Returns > 0 if version `a` is newer than `b`, < 0 if older, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);

  for (let i = 0; i < 3; i++) {
    if (pa.nums[i] !== pb.nums[i]) {
      return pa.nums[i] - pb.nums[i];
    }
  }

  // Same major.minor.patch: stable release is newer than pre-release
  if (pa.isPrerelease !== pb.isPrerelease) {
    return pa.isPrerelease ? -1 : 1;
  }

  return 0;
}

export async function getCurrentAppVersion(): Promise<string> {
  try {
    const v = await getVersion();
    if (v) return normalizeVersion(v);
  } catch {
    // Fallback when running outside Tauri
  }
  return normalizeVersion(packageJson.version || "1.2.0");
}

export async function checkForUpdates(): Promise<UpdateInfo> {
  const currentVersion = await getCurrentAppVersion();

  const response = await fetch(GITHUB_RELEASES_API, {
    headers: {
      Accept: "application/vnd.github+json",
    },
  });

  // 404 means no published releases exist yet on GitHub
  if (response.status === 404) {
    return {
      currentVersion,
      latestVersion: currentVersion,
      releaseUrl: GITHUB_RELEASES_PAGE,
      releaseName: "",
      releaseNotes: "",
      hasUpdate: false,
    };
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    tag_name?: string;
    name?: string;
    body?: string;
    html_url?: string;
    published_at?: string;
  };

  const latestVersion = normalizeVersion(data.tag_name || currentVersion);
  const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;

  const safeReleaseUrl =
    data.html_url && data.html_url.startsWith("https://github.com/formatocd/cd-git/")
      ? data.html_url
      : GITHUB_RELEASES_PAGE;

  return {
    currentVersion,
    latestVersion,
    releaseUrl: safeReleaseUrl,
    releaseName: data.name || `v${latestVersion}`,
    releaseNotes: (data.body || "").trim(),
    publishedAt: data.published_at,
    hasUpdate,
  };
}
