import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const publicDir = path.resolve("public");
const assetsDir = path.join(publicDir, "assets");
const outputPath = path.join(assetsDir, "asset-manifest.json");
const tapTapBuild = process.argv.includes("--taptap") && process.env.VITE_TAPTAP_KEEP_REAL_NAMES !== "1";
const genericEndings = new Set([
  "expelled.webp", "self-doubt-quit.webp", "age-anxiety-pivot.webp",
  "stress-breakdown.webp", "delayed-graduation.webp", "failed.webp",
]);

function isBrandedAsset(url) {
  if (url.startsWith("/assets/visuals/schools/") || url.startsWith("/assets/visuals/companies/")) return true;
  if (url.startsWith("/assets/visuals/endings/")) return !genericEndings.has(path.posix.basename(url));
  return false;
}

function collectFiles(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return collectFiles(absolutePath);
    if (absolutePath === outputPath) return [];
    const relativePath = path.relative(publicDir, absolutePath).split(path.sep).join("/");
    const url = `/${relativePath}`;
    if (tapTapBuild && isBrandedAsset(url)) return [];
    return [{ url, size: fs.statSync(absolutePath).size }];
  });
}

const entries = collectFiles(assetsDir).sort((left, right) => left.url.localeCompare(right.url));
const visuals = entries.filter((entry) => entry.url.startsWith("/assets/visuals/") || entry.url.startsWith("/assets/badges/"));
const audio = entries.filter((entry) => entry.url.startsWith("/assets/audio/"));
const digest = crypto
  .createHash("sha256")
  .update(entries.map((entry) => `${entry.url}:${entry.size}`).join("\n"))
  .digest("hex")
  .slice(0, 12);

const manifest = {
  version: digest,
  groups: { visuals, audio },
};

const contents = `${JSON.stringify(manifest)}\n`;
// 内容未变时不重写，避免文件被编辑器/预览进程占用时构建失败。
if (fs.existsSync(outputPath) && fs.readFileSync(outputPath, "utf8") === contents) {
  console.log(`Asset manifest unchanged ${digest}: ${visuals.length} visuals, ${audio.length} audio files.`);
} else {
  fs.writeFileSync(outputPath, contents);
  console.log(`Generated asset manifest ${digest}: ${visuals.length} visuals, ${audio.length} audio files.`);
}
