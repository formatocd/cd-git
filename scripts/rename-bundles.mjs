import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const TARGET_DIR = path.resolve("src-tauri", "target");
const BUNDLE_EXTENSIONS = [
  ".exe",
  ".msi",
  ".dmg",
  ".deb",
  ".rpm",
  ".AppImage",
  ".tar.gz",
  ".zip",
  ".sig",
];

function findBundleDirs(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    if (entry.name === "bundle") {
      acc.push(full);
    } else if (
      entry.name !== "deps" &&
      entry.name !== "build" &&
      entry.name !== "incremental" &&
      entry.name !== ".fingerprint"
    ) {
      findBundleDirs(full, acc);
    }
  }
  return acc;
}

function matchesBundleExtension(filename) {
  const lower = filename.toLowerCase();
  return BUNDLE_EXTENSIONS.some((ext) => lower.endsWith(ext.toLowerCase()));
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function processBundleDir(bundleDir) {
  let renamed = 0;
  const artifacts = [];

  for (const sub of fs.readdirSync(bundleDir, { withFileTypes: true })) {
    if (!sub.isDirectory()) continue;
    const subDir = path.join(bundleDir, sub.name);
    for (const file of fs.readdirSync(subDir, { withFileTypes: true })) {
      if (!file.isFile()) continue;
      if (!matchesBundleExtension(file.name)) continue;

      let finalName = file.name;
      let finalPath = path.join(subDir, file.name);

      if (file.name.includes(" ")) {
        finalName = file.name.replaceAll(" ", "_");
        const nextPath = path.join(subDir, finalName);
        if (fs.existsSync(nextPath)) {
          fs.unlinkSync(nextPath);
        }
        fs.renameSync(finalPath, nextPath);
        console.log(
          `Renamed: ${path.relative(TARGET_DIR, finalPath)} -> ${finalName}`,
        );
        finalPath = nextPath;
        renamed++;
      }

      if (!finalName.toLowerCase().endsWith(".sig")) {
        artifacts.push({ name: finalName, fullPath: finalPath });
      }
    }
  }

  let checksumCount = 0;
  if (artifacts.length > 0) {
    artifacts.sort((a, b) => a.name.localeCompare(b.name));
    const lines = artifacts.map(
      ({ name, fullPath }) => `${sha256File(fullPath)}  ${name}`,
    );
    const checksumPath = path.join(bundleDir, "SHA256SUMS.txt");
    fs.writeFileSync(checksumPath, `${lines.join("\n")}\n`, "utf8");
    checksumCount = artifacts.length;
    console.log(
      `Generated: ${path.relative(TARGET_DIR, checksumPath)} (${checksumCount} file(s))`,
    );
  }

  return { renamed, checksumCount };
}

const bundleDirs = findBundleDirs(TARGET_DIR);
let totalRenamed = 0;
let totalChecksums = 0;

for (const dir of bundleDirs) {
  const { renamed, checksumCount } = processBundleDir(dir);
  totalRenamed += renamed;
  totalChecksums += checksumCount;
}

if (totalRenamed === 0) {
  console.log("No bundle artifacts needed renaming.");
} else {
  console.log(`Done. Renamed ${totalRenamed} bundle artifact(s).`);
}

if (totalChecksums > 0) {
  console.log(`SHA-256 checksums written for ${totalChecksums} artifact(s).`);
}
