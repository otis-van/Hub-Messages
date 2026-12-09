# Hub

Hub puts your messaging web apps (WhatsApp, Telegram, Discord, Instagram, Gmail) in one desktop window. It's built with Electron, React, Vite and Tailwind.

Features: persistent per-account logins, unread badges, native notifications, a tray, several accounts per service under one sidebar icon (switch with the tabs in the title bar), services you can reorder by dragging, keyboard shortcuts, camera/microphone/screen-share permissions, and light, dark and Space Age themes. Builds installers for Windows (.exe) and macOS (.dmg).

## Setup

You need Node.js 22 or later.

```bash
npm install
```

If `npm run dev` says Electron "failed to install correctly", download the binary once:

```bash
node node_modules/electron/install.js
```

## Development

```bash
npm run dev        # Starts Vite with hot reload for the shell and launches Electron
npm run build      # Runs the type check, then writes production bundles to out/
npm run preview    # Runs the production bundles
```

During `npm run dev`, only the shell interface hot-reloads. After changing anything in `src/main`, `src/preload` or `src/shared`, stop `npm run dev` and start it again. Otherwise the new interface calls an old preload, and Hub shows a "Hub ran into a problem" screen.

## Building installers

```bash
npm run dist:win     # Windows NSIS installer  -> release/<version>/Hub-Setup-<version>-x64.exe
npm run dist:mac     # macOS universal .dmg     -> release/<version>/Hub-<version>-universal.dmg  (must run on a Mac)
npm run dist:linux   # AppImage + .deb          (run on Linux)
npm run dist:dir     # Unpacked app only (fast), for testing: release/<version>/win-unpacked/Hub.exe
```

Packaging settings are in [electron-builder.yml](electron-builder.yml). App icons live in `build/` and are drawn in code: `npm run icons` regenerates `build/icon.png` and `build/icon.ico` from [src/main/iconArt.ts](src/main/iconArt.ts).

**macOS from Windows:** you can only build a `.dmg` on macOS. The included GitHub Actions workflow ([.github/workflows/build.yml](.github/workflows/build.yml)) builds the Windows installer and the macOS `.dmg` side by side. Run it from the Actions tab, or push a `v*` tag, then download the installers from the run's artifacts.

**Code signing:** the installers are unsigned by default.
- **Windows:** SmartScreen shows "Windows protected your PC". Click *More info → Run anyway*. To sign, set `CSC_LINK` (a .pfx file or base64) and `CSC_KEY_PASSWORD`.
- **macOS:** Gatekeeper blocks the first launch. Right-click the app and choose *Open*, or run `xattr -cr /Applications/Hub.app`. To sign and notarize, use a Developer ID certificate (`CSC_LINK` / `CSC_KEY_PASSWORD`), set `mac.notarize: true` in electron-builder.yml, and provide `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`.

**Where data lives:** settings and logins are stored in `%APPDATA%Hub` on Windows, `~/Library/Application Support/Hub` on macOS, and `~/.config/Hub` on Linux. The uninstaller keeps them, so reinstalling keeps you logged in. The dev build uses the same folder.

## Project structure

```
src/
  main/        Electron main process: window, webview security, sessions, IPC
    index.ts      Creates the window, hardens webviews, sends external links to the system browser
    badges.ts     Collects unread counts from titles and DOM readers
    notifications.ts  Turns notifications from service pages into native OS notifications
    tray.ts       Tray icon, its menu, and launch at startup
    iconArt.ts    Draws the app and tray icons in code and encodes them as PNG
    sessions.ts   Sets up each persistent partition (Chrome UA, client hints, permissions, screen sharing)
    permissions.ts  Camera/microphone prompts and saved choices
    screenPicker.ts  Lists screens and windows for the screen-share picker in the shell
    store.ts      Settings in electron-store, with validation
    userAgent.ts  Builds a plain Chrome user agent string with no "Electron" in it
  preload/     index.ts is the shell's window.hub API; service.ts runs in each service
  renderer/    The React shell UI (sidebar plus one <webview> per service)
  services/    The service catalog (index.ts), DOM unread readers (readers.ts), and icons
  shared/      Types shared by main, preload and renderer
build/         Packaging resources: icons, macOS entitlements
scripts/       make-icons.mts (generates build/icon.png and build/icon.ico)
electron-builder.yml  Installer configuration
```

Each service account runs in its own `<webview>` with the partition `persist:<instanceId>`, for example `persist:whatsapp-1`. Its cookies and storage live in `%APPDATA%/hub/Partitions/<instanceId>` on Windows (the matching userData folder on other platforms), so logins survive restarts. Services you aren't looking at are hidden, not unmounted, and background throttling is off for them.

## Unread badges and notifications

- **Badges.** Each service reports unread counts in two ways. The main process parses the page title ("(3) WhatsApp" gives 3, a leading "•" gives an unread dot). Services can also name an optional DOM reader in [src/services/readers.ts](src/services/readers.ts); when it returns a value, it wins over the title. The total appears on the sidebar, the tray icon and tooltip, the macOS dock, the Windows taskbar overlay, and the Linux launcher badge.
- **Notifications.** A preload ([src/preload/service.ts](src/preload/service.ts)) replaces the page's `Notification` and `ServiceWorkerRegistration.showNotification` with a shim, and the shim forwards them to native OS notifications. Clicking a notification brings Hub to the front, switches to that service, and fires the page's own `onclick`, so for example WhatsApp opens the chat.
- **Tray.** On Windows and Linux, left-click toggles the window. Right-click opens a menu with:
  - Show Hub
  - the unread count
  - "Minimize to tray on close" (on by default)
  - "Launch at startup"
  - Quit

  Closing the window hides it, so services keep receiving messages. Quit from the tray or with Ctrl+Q. Launch at startup only works in the packaged app, and starts Hub hidden in the tray.

## Settings and accounts

Open Settings with the gear at the bottom of the sidebar, or with Ctrl/⌘ + ,. It has three tabs:

- **General:**
  - Theme: System, Light, Dark or Space age. This styles Hub's own interface and native dialogs.
  - Minimize to tray on close.
  - Launch at startup.
  - Hardware acceleration. Off by default: drawing with the GPU costs about 60 MB per open service. Turn it on if video calls stutter; it applies after a restart.
- **Services:** each account has:
  - a custom name
  - Enabled (a disabled account is unloaded and hidden)
  - Mute notifications
  - Mute audio
  - Sleep when idle: after 10 minutes in the background the page is unloaded to save memory. A sleeping account shows a "z" in the sidebar, gets no notifications, and loads again when you open it. Right-click → *Sleep now* does it at once.
  - its saved camera/microphone choices, with a Reset button
  - Reload, Clear cache & log out, and Remove

  The **Add a service** grid adds another account of any service. Each account gets its own partition (`whatsapp-2` and so on), so logins never mix. The **+** button in the sidebar opens this tab.
- **Shortcuts:** a list of the keyboard shortcuts.

Right-clicking a sidebar icon offers Reload, Mute notifications, Mute audio, Disable, Settings, Clear cache & log out, and Remove. Remove and log out ask for confirmation first.

### Keyboard shortcuts

| Keys | Action |
|------|--------|
| Ctrl/⌘ + 1…9 | Switch to service 1–9 (the account you last used there) |
| Ctrl + Tab / Ctrl + Shift + Tab | Next / previous account (all services) |
| Ctrl/⌘ + R | Reload the current service (add Shift to bypass the cache) |
| Ctrl/⌘ + , | Settings |
| Ctrl + Q | Quit (Windows/Linux) |

The main process handles shortcuts through `before-input-event` on the shell and every webview, so they work even while a service has keyboard focus.

### Camera, microphone and screen sharing

- **Camera and microphone:** the first time a service asks, Hub shows a native Allow/Deny dialog with "Remember my decision for this service" ticked. Saved choices appear in Settings → Services and can be reset there.
- **Screen sharing** (`getDisplayMedia`): Hub opens its own picker of screens and windows, and choosing one is your consent. Cancelling sends the page an `AbortError`.
- **Permission state:** Electron can only report "granted" or "denied" to pages. Hub reports "denied" only after you've clicked Deny, so services still try to ask, and the request still goes through the dialog.

## Adding a new service

1. Put an SVG icon in `src/services/icons/` (48×48 viewBox works well).
2. Add an entry to `SERVICES` in `src/services/index.ts`:

```ts
{
  id: 'slack',                       // stable, lowercase; used in partition names
  name: 'Slack',
  url: 'https://app.slack.com/client',
  icon: 'slack.svg',
  color: '#4A154B',
  badge: { title: true },            // parse "(3) …" from the page title
  // badge: { title: true, domReader: 'slack' }  // plus a DOM reader in readers.ts
  allowedHosts: ['slack.com'],       // these domains open in-app; other links go to your browser
  allowMultiple: true
}
```

Core code doesn't need to change. The new service shows up under Settings → Services → Add a service.

## Security

- All webviews run with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The main process enforces this in `will-attach-webview`, so the renderer can't loosen it.
- A webview only attaches if its partition belongs to a known account and its URL is on that service's allowed hosts.
- The shell exposes a small, typed IPC API, and the main process validates all input from it.
- Hub never reads or injects credentials. It only loads the official web clients.
