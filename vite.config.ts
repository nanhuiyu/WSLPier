import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // Tauri 需要固定的开发服务器端口
  server: {
    port: 1420,
    strictPort: true,
    host: "localhost",
    watch: {
      // 忽略 Rust 编译产物，避免 DLL 被锁导致 EBUSY 崩溃
      ignored: ["**/src-tauri/**"],
    },
  },
  // 确保 Tauri 可以访问前端资源
  clearScreen: false,
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    // 本项目为 Windows 专用，始终使用 Chromium 目标
    target: "chrome105",
    // 在 debug 构建中不压缩，方便调试
    minify: !process.env.TAURI_ENV_DEBUG ? "esbuild" : false,
    // 在 debug 构建中生成 sourcemap
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
});
