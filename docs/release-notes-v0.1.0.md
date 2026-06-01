# WSL Pier v0.1.0 Release Notes

## Highlights

WSL Pier is a modern desktop tool for managing WSL distros on Windows with a stronger focus on:

- clean and Chinese-friendly desktop experience
- safe distro migration via the official `wsl --export / --import` route
- quiet background execution without console popups
- integrated health check, port forwarding, proxy sync, and distro install flow

## Included in this release

### Distro management
- view installed WSL distros in grid or list mode
- start, stop, force terminate, and set default distro
- protect Docker Desktop internal distros from risky actions
- search installed and online distros
- install online distros directly from the app

### Safer operations
- export, import, clone, and migrate distros
- migration pre-checks for path type, space, WSL state, and file locks
- rollback-oriented migration workflow with persisted transaction logs

### System integration
- custom title bar and tray support
- auto start support
- Windows Terminal, VS Code Remote, and Explorer integration
- single-instance behavior

### Diagnostics and networking
- first-run health check flow
- WSL availability checks
- listening port viewer
- `netsh portproxy` management
- Windows proxy sync into WSL

### UX improvements
- full-page search experience
- install-in-progress cards that persist across page switches
- optional automatic refresh
- multi-language support:
  - 简体中文
  - 繁體中文
  - English
  - Français
  - Русский

## Distribution files

This release is typically distributed in two forms:

1. **Installer**
   - `WSL Pier_0.1.0_x64-setup.exe`
2. **Portable**
   - `wsl-pier-v0.1.0-updated.exe`

## Notes

- On some machines, WSL state refresh behavior may still vary depending on WebView2, system rendering, and local WSL environment.
- If a distro install is triggered, actual download speed depends on the system and network environment.
