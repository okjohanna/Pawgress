# Pawgress

Pawgress is an offline desktop to-do app with a retro-futuristic pixel art gadget interface.\
Finish tasks to earn coins, unlock pets, and let your active pet roam the desktop while you work.

Built with Tauri 2 (Rust kept minimal), TypeScript (vanilla, no UI framework), Vite, and plain HTML/CSS.

## Screenshots

![Pawgress desktop widget Task view](image-3.png)

Other views:

<details>

<summary>Pet shop</summary>

![Pawgress desktop widget Shop view](image.png)

</details>

<details>

<summary>Unlocked pets</summary>

![Pawgress desktop widget Pets view](image-4.png)

</details>

<details>

<summary>Roaming pet</summary>

![Pawgress roaming pet](image-2.png)

</details>

## Features

### Tasks
- Add tasks, edit them inline, mark them done/undone, delete them, and drag to reorder.
- Finishing a task pays **5 coins once per task**.
- Unticking and reticking a completed task does not pay coins again.
- The task list supports up to 20 tasks and uses page navigation when the list is full.

### Shop
- The Shop page shows locked pets with their prices (10 to 100 coins).
- Buying a pet spends coins and unlocks it.
- Unlocking a pet does not make it active.

### Pets
- The Pets page shows pets you have unlocked.
- Pick one unlocked pet to make it the active roaming pet.
- Picking a different pet replaces the current roaming pet.
- Clicking the active pet again lets it rest (no roaming pet window).

### Gadget window (main window)
- Retro-futuristic pixel art gadget UI with a built-in screen and physical-style buttons.
- Borderless, transparent, fixed-size window (not resizable).
- Opens near the bottom-right corner of the screen (above the taskbar) and remembers its position.
- Can be dragged by the gadget shell area.
- Always-on-top can be toggled from the tray menu and is saved (off by default).

### Roaming pet window
- The active pet runs in a separate small transparent window (about 64x64 logical pixels).
- The pet window is frameless, always on top, and has no taskbar entry.
- The pet roams randomly across the desktop work area, can be dragged, and resumes roaming after a short pause.
- The selected pet is restored on startup.

### Tray and shortcuts
- Tray menu: **Show / Hide**, **Always on top**, **Quit**.
- **Ctrl+Q** quits the whole app (including pet windows).
- Closing the main gadget window also quits the whole app.

## Running it

```bash
npm install          # install frontend packages
npm run tauri:dev    # start the app with hot reload
```

Other useful commands:

| Command | What it does |
| --- | --- |
| `npm run tauri:dev` | Run the app in development mode |
| `npm run tauri:build` | Build a release installer (.msi + .exe) |
| `npm run tauri:add <plugin>` | Add a Tauri plugin, e.g. `npm run tauri:add store` |
| `npm run build` | Type-check and build just the frontend |
| `npx vitest run` | Run the unit tests for the game rules |
| `npm run tauri info` | Check that your toolchain is set up correctly |

> Note: `npm tauri ...` does not work on npm 7+. Use `npm run tauri ...`.

The app is designed to work fully offline: no CDNs, remote fonts, analytics, or updater.

## How the code is organized

```text
src/
  main.ts       Controller: owns state, handles UI events, saves
  game.ts       Game rules (pure functions, no DOM, no Tauri), unit tested
  game.test.ts  Vitest tests for game.ts
  pets.ts       Pet catalogue (id, name, color, sprite, price)
  types.ts      Stored data shapes (bump STATE_VERSION when changed)
  storage.ts    Load/save via tauri-plugin-store
  window.ts     Main window placement and position persistence
  ui.ts         DOM rendering and UI event wiring
  petWindow.ts  Creates/replaces/closes the roaming pet window
  pet.ts        Entry point for the roaming pet window (pet.html)
  tray.ts       System tray icon and native menu
  sizes.ts      Shared window sizes used by code/CSS
  styles.css    Styling
```

Project rules (important when extending the app):
- `game.ts` stays pure (state in, new state out).
- `ui.ts` renders and reports user actions; it does not own business logic.
- Tauri APIs stay at the edges (`storage.ts`, `window.ts`, `petWindow.ts`, `tray.ts`, and startup wiring).

## Data and persistence

Pawgress saves data with `tauri-plugin-store` in the OS app-data folder.

Current store path on Windows (based on the current Tauri identifier):

```text
%APPDATA%\com.user.testpets\pet-todo.json
```

Saved data includes:
- tasks (order, done, rewarded)
- coins
- unlocked pets
- active pet
- window settings (position and always-on-top; not size)

Loads are normalized/migrated defensively so older or partially broken saves do not crash the app.
Delete the store file to reset local app data.

## Art and assets

The UI uses a retro-futuristic pixel art style.

- Visual assets live in `src/assets/` and are imported/bundled by Vite.
- Gadget UI art is in `src/assets/gadget/` (shell, screen, buttons, icons).
- Pet sprites live in `src/assets/pets/` (one PNG per pet id, e.g. `dog.png`).
- Pets without a sprite currently fall back to a colored placeholder in the catalogue (`src/pets.ts`).
- Pixel art should be displayed with integer-friendly scaling and `image-rendering: pixelated`.

## Planned changes

- Add a visible close/quit button in the gadget UI (currently the app can be closed with Ctrl+Q or from the tray menu).
- Add more gadget skins/themes for players to choose from.
- Add more pets and pet sprites.

## Notes on the toolchain

This project needs Node.js `^20.19` or `>=22.12` (Vite 8), Rust 1.85+ (Rust 2024 edition), Microsoft C++ Build Tools, and the WebView2 runtime.
Run `npm run tauri info` to check your setup.

`macOSPrivateApi` is enabled for transparent windows, but macOS is not tested. Windows is the primary target.
