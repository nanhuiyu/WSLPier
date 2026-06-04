/**
 * build:release 的后置脚本
 * 将 Tauri 编译产物（安装包 + 可执行文件）复制到项目根目录的 dist/ 文件夹
 */

import { readdirSync, copyFileSync, mkdirSync, existsSync } from "fs";
import { join, resolve } from "path";

const ROOT = resolve(import.meta.dirname, "..");
const BUNDLE_DIR = join(ROOT, "src-tauri", "target", "release", "bundle");
const OUT_DIR = join(ROOT, "dist-release");

// 创建输出目录
if (!existsSync(OUT_DIR)) {
  mkdirSync(OUT_DIR, { recursive: true });
}

let copied = 0;

// 复制 NSIS 安装包
const nsisDir = join(BUNDLE_DIR, "nsis");
if (existsSync(nsisDir)) {
  for (const file of readdirSync(nsisDir)) {
    if (file.endsWith(".exe")) {
      const src = join(nsisDir, file);
      const dest = join(OUT_DIR, file);
      copyFileSync(src, dest);
      console.log(`✅ ${file}`);
      copied++;
    }
  }
}

// 复制 release 可执行文件
const releaseDir = join(ROOT, "src-tauri", "target", "release");
if (existsSync(releaseDir)) {
  for (const file of readdirSync(releaseDir)) {
    if (file === "wsl-pier.exe") {
      const src = join(releaseDir, file);
      const dest = join(OUT_DIR, file);
      copyFileSync(src, dest);
      console.log(`✅ ${file}`);
      copied++;
    }
  }
}

if (copied === 0) {
  console.warn("⚠️  未找到编译产物");
} else {
  console.log(`\n📦 ${copied} 个文件已复制到 dist-release/`);
}
