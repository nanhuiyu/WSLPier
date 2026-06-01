# WSL Pier

<p align="center">
  <strong>一个现代化、轻量、安全、中文友好的 WSL 可视化管理工具</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Windows-10%201803%2B%20%7C%2011-blue?logo=windows" alt="Windows">
  <img src="https://img.shields.io/badge/Tauri-2.0-FFC131?logo=tauri" alt="Tauri 2.0">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react" alt="React 19">
  <img src="https://img.shields.io/badge/Rust-2021-000000?logo=rust" alt="Rust">
  <img src="https://img.shields.io/badge/License-MIT-green" alt="MIT License">
  <img src="https://img.shields.io/badge/Version-0.1.0-orange" alt="Version">
</p>

---

## 项目定位

WSL Pier 旨在解决 Windows 上 WSL 管理体验分散、黑窗频发、迁移风险高、可见性差的问题。它不是对 `wsl.exe` 的简单套壳，而是围绕 **安全迁移、安静运行、中文优先、桌面产品体验** 重新组织的一套 WSL 管理界面。

核心原则：

- **安全第一**：迁移、导入、注销等高风险操作都要有保护机制
- **少打扰**：后台操作静默进行，不频繁惊动界面
- **清晰可控**：状态、路径、端口、代理、健康检查都能看得见
- **中文优先**：默认以中文语境组织文案与交互

---

## 当前功能

### 发行版管理

- 卡片式展示本机 WSL 发行版

- 启动 / 关闭 / 强制终止 / 设为默认

- Docker Desktop 内部发行版保护拦截

- 网格 / 列表视图切换

- 详情信息按需加载

- 单实例运行：重复启动时只激活已有窗口

  ![image-20260601235554534](D:\VibeCodingProject\vibeWSL\WSLPier\docs\image-20260601235554534.png)

### 搜索与安装体验

- 搜索框进入独立搜索视图，而不是小下拉菜单

- 搜索页可同时展示：
  - 已安装发行版
  - 可安装在线发行版
  
- 支持一键安装在线发行版

- 安装过程中显示“正在安装”卡片

- 即使切换到其他页面再回来，安装中状态也会保留

- 安装失败 / 超时会给出明确提示

  ![image-20260601235635544](D:\VibeCodingProject\vibeWSL\WSLPier\docs\image-20260601235635544.png)

  ![image-20260601235650225](D:\VibeCodingProject\vibeWSL\WSLPier\docs\image-20260601235650225.png)

### 导入 / 导出 / 克隆

- 导出发行版到 tar

- 从 tar 导入发行版

- 克隆发行版到新名称和新路径

- 带进度反馈和错误提示

  ![image-20260601235748958](D:\VibeCodingProject\vibeWSL\WSLPier\docs\image-20260601235748958.png)

  ![image-20260601235729987](D:\VibeCodingProject\vibeWSL\WSLPier\docs\image-20260601235729987.png)

  ![image-20260601235803610](D:\VibeCodingProject\vibeWSL\WSLPier\docs\image-20260601235803610.png)

  ![image-20260601235814817](D:\VibeCodingProject\vibeWSL\WSLPier\docs\image-20260601235814817.png)

### 安全迁移

- 使用 `wsl --export` / `wsl --import` 官方路线迁移
- 不直接裸搬 VHDX
- 自动预检查：空间、路径类型、WSL 状态、文件锁等
- 支持取消、失败回滚、事务日志记录

### 网络管理

- 查看发行版监听端口

- 管理 `netsh interface portproxy` 端口转发规则

- 检查管理员权限

- 检测端口占用

- 将 Windows 代理同步到 WSL

  ![image-20260601235837975](D:\VibeCodingProject\vibeWSL\WSLPier\docs\image-20260601235837975.png)

### 健康检查

- 检查 WSL 是否可用

- 检查虚拟化平台状态

- 检查系统内存

- 检查发行版 VHDX 可访问性

- 首次运行自动跳转健康检查页

  ![image-20260601235850862](D:\VibeCodingProject\vibeWSL\WSLPier\docs\image-20260601235850862.png)

### 系统集成

- 自定义标题栏

- 系统托盘

- 最小化到托盘

- 开机自启动

- 打开终端 / VS Code Remote / 文件资源管理器

  ![image-20260601235925429](D:\VibeCodingProject\vibeWSL\WSLPier\docs\image-20260601235925429.png)

  ![image-20260601235944347](D:\VibeCodingProject\vibeWSL\WSLPier\docs\image-20260601235944347.png)

### 多语言支持

- 简体中文
- 繁體中文
- English
- Français
- Русский

设置页可切换语言，偏好会持久化保存。

![image-20260602000001595](D:\VibeCodingProject\vibeWSL\WSLPier\docs\image-20260602000001595.png)

### 刷新策略

- 手动刷新时仅刷新按钮显示动画

- 自动刷新可在设置中关闭

- 自动刷新策略为：**后台每分钟静默刷新一次**

  ![image-20260602000036818](D:\VibeCodingProject\vibeWSL\WSLPier\docs\image-20260602000036818.png)

---

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React 19 + TypeScript 6 |
| 样式 | TailwindCSS 4 |
| 状态管理 | Zustand |
| 国际化 | i18next + react-i18next |
| 桌面壳 | Tauri 2.0 |
| 后端 | Rust |
| 异步运行时 | Tokio |
| 数据库存储 | rusqlite |
| 编码处理 | encoding_rs |
| 完整性校验 | sha2 |

---

## 项目结构

```text
WSLPier/
├── docs/                           # 文档与截图资源
├── public/                         # 前端静态资源
├── src/                            # React 前端
│   ├── components/                 # 组件
│   ├── i18n/                       # 国际化配置与翻译文件
│   ├── lib/                        # IPC 封装与工具函数
│   ├── pages/                      # Dashboard / Network / Health / Settings
│   ├── stores/                     # Zustand 全局状态
│   ├── App.tsx                     # 应用入口布局
│   └── main.tsx                    # 前端挂载入口
├── src-tauri/                      # Rust 后端与打包配置
│   ├── icons/                      # 图标资源
│   ├── src/
│   │   ├── commands/               # Tauri IPC 命令
│   │   ├── migration/              # 迁移引擎
│   │   ├── network/                # 网络管理
│   │   ├── process/                # 无窗口进程管理
│   │   ├── wsl/                    # WSL 命令封装与解析
│   │   ├── lib.rs                  # Tauri 入口与插件注册
│   │   └── tray.rs                 # 托盘逻辑
│   ├── Cargo.toml
│   └── tauri.conf.json
├── package.json
├── vite.config.ts
└── README.md
```

---

## 开发环境要求

- Windows 10 1803+ 或 Windows 11
- Node.js 18+
- Rust 1.70+
- Tauri CLI

---

## 开发命令

### 安装依赖

```bash
cd WSLPier
npm install
```

### 开发模式

```bash
npm run tauri dev
```

### 类型检查

```bash
npx tsc --noEmit
```

### Rust 检查

```bash
cd src-tauri
cargo check
```

### 构建安装包

```bash
npm run tauri build
```

构建产物通常位于：

```text
src-tauri/target/release/
src-tauri/target/release/bundle/nsis/
```

---

## 分发方式

项目当前通常同时导出两种 Windows 产物：

### 1. 安装版
- NSIS 安装包
- 适合正式分发
- 可创建快捷方式、开始菜单项，并支持卸载

### 2. 免安装版
- 单个可执行文件
- 适合临时测试或便携使用

---

## 已知设计取向

### 为什么迁移不用直接复制 VHDX

因为 WSL2 的 VHDX 在运行期间可能处于不一致状态，直接复制容易损坏。项目选择官方 `export/import` 路线，是为了换取更高的可恢复性和更低的损坏风险。

### 为什么首页刷新策略保守

不同电脑上 WebView2、系统渲染、驱动与 IO 表现不同。为了减少部分机器上的频繁闪烁，当前策略刻意偏保守：

- 后台低频刷新
- 手动刷新显式触发
- 刷新动画只出现在按钮上

### 为什么安装发行版不展示伪精确进度条

WSL 在线安装并不向应用稳定暴露真实下载进度，因此项目选择更诚实的“安装中状态 + 提示文案”，而不是伪造一个不可信的进度条。

---

## 构建状态

当前项目经过多轮修正后，以下流程已稳定可用：

- TypeScript 编译检查
- Rust 编译检查
- Tauri 安装包构建
- 免安装版 exe 生成
- 五语言翻译文件 JSON 校验

---

## License

MIT

---

<p align="center">
  <sub>WSL Pier · 让 Windows 上的 WSL 管理更清晰、更安静、更可控</sub>
</p>
