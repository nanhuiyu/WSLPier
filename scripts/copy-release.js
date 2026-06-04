/**
 * build:release 的后置脚本
 * 将 Tauri 编译产物（安装包 + 可执行文件）复制到项目根目录的 dist-release/ 文件夹。
 * 每次运行会先清理 dist-release，避免旧版本安装包混入 Release。
 */

import { readdirSync, copyFileSync, mkdirSync, existsSync, rmSync, readFileSync } from "fs";
import { join, resolve } from "path";

const ROOT = resolve(import.meta.dirname, "..");
const BUNDLE_DIR = join(ROOT, "src-tauri", "target", "release", "bundle");
const RELEASE_DIR = join(ROOT, "src-tauri", "target", "release");
const OUT_DIR = join(ROOT, "dist-release");
const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

// 清理并重建输出目录，避免旧版本产物混入
if (existsSync(OUT_DIR)) {
  rmSync(OUT_DIR, { recursive: true, force: true });
}
mkdirSync(OUT_DIR, { recursive: true });

let copied = 0;

// 复制当前版本 NSIS 安装包
const nsisDir = join(BUNDLE_DIR, "nsis");
if (existsSync(nsisDir)) {
  for (const file of readdirSync(nsisDir)) {
    if (file.endsWith(".exe") && file.includes(`_${version}_`)) {
      const src = join(nsisDir, file);
      const dest = join(OUT_DIR, file);
      copyFileSync(src, dest);
      console.log(`✅ ${file}`);
      copied++;
    }
  }
}

// 复制 release 可执行文件，并按版本重命名为绿色版
const releaseExe = join(RELEASE_DIR, "wsl-pier.exe");
if (existsSync(releaseExe)) {
  const portableName = `wsl-pier_${version}_x64.exe`;
  const dest = join(OUT_DIR, portableName);
  copyFileSync(releaseExe, dest);
  console.log(`✅ ${portableName}`);
  copied++;
}

if (copied === 0) {
  console.warn("⚠️  未找到编译产物");
} else {
  console.log(`\n📦 ${copied} 个文件已复制到 dist-release/`);
}
