import {
  currentMonitor,
  getCurrentWindow,
  LogicalPosition,
} from "@tauri-apps/api/window";
import { isPetId, PET_BY_ID } from "./pets";
import { applySizes, PET_WINDOW_SIZE } from "./sizes";
import type { PetDefinition, PetId } from "./types";
import { workAreaInDesktopCoords, type Box } from "./window";

/**
 * The roaming pet.
 *
 * This file runs inside the small, transparent pet window. It draws the pet
 * (a sprite when the pet has one, otherwise its placeholder colour), walks it
 * slowly along a horizontal lane and lets the player drag it around.
 */

/** Default step interval for pets without an animated sprite sheet. */
const TICK_MS = 40;
/** How far it moves each step. */
const STEP_PX = 2;
/** Time each sprite-sheet frame stays visible while walking. */
const SPRITE_FRAME_MS = 90;
/** Time each click-animation frame stays visible. */
const CLICK_FRAME_MS = 120;
/** Pause between one complete sprite-sheet run and the next (non-bat pets). */
const SPRITE_RUN_PAUSE_MS = 400;
/** Briefly pause when facing the screen before the next leg. */
const ENDPOINT_PAUSE_MS = 700;

/** A drag has ended when the window stops moving for this long. */
const DRAG_IDLE_MS = 250;
/** After a drop the pet stays still for a moment before roaming again. */
const RESUME_DELAY_MS = 1500;
/** Used when the window size cannot be read for some reason. */
const PET_WINDOW_SIZE_FALLBACK = PET_WINDOW_SIZE.width;

/** Number of side-profile flight loops before pausing to face the screen. */
const BAT_FLIGHT_LOOPS = 24;

/**
 * Whether each pet's walking/flying sprite sheet faces LEFT by default.
 * Flip a pet's boolean if it moves backwards.
 */
const FACES_LEFT_BY_DEFAULT: Partial<Record<PetId, boolean>> = {
  cat: true,
  jelly: true,
  bat: false,
};

interface Point {
  x: number;
  y: number;
}

interface WalkResult {
  arrived: boolean;
  facedScreen: boolean;
}

const win = getCurrentWindow();

/** The pet window's real size in logical pixels, read once at startup. */
let petSize = { width: 0, height: 0 };

/** Where the window is now, in logical pixels. */
let pos: Point = { x: 0, y: 0 };
let horizontalDirection: 1 | -1 = 1;
/** Alternates legs: false = 12-loop flight, true = 12-loop flight with mid-leg banana drop. */
let batDropLeg = false;
/** True while the player is holding the pet. */
let dragging = false;
/** Roaming stays still until this time (after a drop). */
let resumeAt = 0;
let dragTimer: number | undefined;
let pointerStart: { id: number; x: number; y: number } | null = null;
let nativeDragStarted = false;

let petId: PetId | null = null;
let petElement: HTMLElement | null = null;
let spriteSheet: PetDefinition["spriteSheet"];
let activeSpriteSheet: PetDefinition["spriteSheet"];
let walkingSprite: string | undefined;
let clickSprite: string | undefined;
let clickSpriteSheet: PetDefinition["clickSpriteSheet"];
let standby = false;
let clickAnimationPlaying = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/** Flip the sprite horizontally to match the direction of travel. */
function applyFacingDirection(direction: 1 | -1): void {
  if (!petElement || !spriteSheet) return;
  const movingRight = direction === 1;
  const facesLeftByDefault = (petId && FACES_LEFT_BY_DEFAULT[petId]) ?? false;
  const shouldFlip = facesLeftByDefault ? movingRight : !movingRight;
  petElement.style.transform = shouldFlip ? "scaleX(-1)" : "scaleX(1)";
}

/** Turn the Banana Bat to face the screen (row 0, frame 0, unflipped). */
function faceScreen(): void {
  if (!petElement) return;
  petElement.style.transform = "scaleX(1)";
  showSpriteFrame(0, 0);
}

/** The window position in logical pixels. */
async function readPosition(): Promise<Point> {
  const scale = await win.scaleFactor();
  const raw = await win.outerPosition();
  return { x: raw.x / scale, y: raw.y / scale };
}

/** The window size in logical pixels, with a safe fallback. */
async function readWindowSize(): Promise<{ width: number; height: number }> {
  const scale = await win.scaleFactor();
  const raw = await win.outerSize();
  return {
    width: raw.width / scale || PET_WINDOW_SIZE_FALLBACK,
    height: raw.height / scale || PET_WINDOW_SIZE_FALLBACK,
  };
}

/** The work area of the screen the pet is on, in logical pixels. */
async function readBounds(): Promise<Box | null> {
  const monitor = await currentMonitor();
  if (!monitor) return null;

  const scale = monitor.scaleFactor;
  const area = workAreaInDesktopCoords(monitor);

  return {
    x: area.x / scale,
    y: area.y / scale,
    width: area.width / scale,
    height: area.height / scale,
  };
}

/** The next end of the horizontal path, keeping the pet inside the work area. */
function horizontalTarget(area: Box, direction: 1 | -1): Point {
  const right = Math.max(area.x, area.x + area.width - petSize.width);
  const maxY = Math.max(area.y, area.y + area.height - petSize.height);

  return {
    x: direction === 1 ? right : area.x,
    y: Math.min(maxY, Math.max(area.y, pos.y)),
  };
}

/**
 * Show a frame from the active sprite sheet.
 * Pass `forcedRow` to play a specific row on a multi-row sheet (e.g. Banana Bat).
 */
function showSpriteFrame(frame: number, forcedRow?: number): void {
  if (!petElement || !activeSpriteSheet) return;

  const rows = Math.ceil(
    activeSpriteSheet.frameCount / activeSpriteSheet.columns,
  );
  const column = frame % activeSpriteSheet.columns;
  const row =
    forcedRow !== undefined
      ? forcedRow
      : Math.floor(frame / activeSpriteSheet.columns);

  const scale = Math.min(
    petElement.clientWidth / activeSpriteSheet.frameWidth,
    petElement.clientHeight / activeSpriteSheet.frameHeight,
  );
  const frameWidth = activeSpriteSheet.frameWidth * scale;
  const frameHeight = activeSpriteSheet.frameHeight * scale;
  const x = (petElement.clientWidth - frameWidth) / 2 - column * frameWidth;
  const y = (petElement.clientHeight - frameHeight) / 2 - row * frameHeight;

  petElement.style.setProperty(
    "--sprite-grid-size",
    `${activeSpriteSheet.columns * frameWidth}px ${rows * frameHeight}px`,
  );
  petElement.style.backgroundPosition = `${x}px ${y}px`;
}

function useSpriteSheet(
  sprite: string | undefined,
  sheet: PetDefinition["spriteSheet"],
): void {
  if (!petElement || !sprite || !sheet) return;

  activeSpriteSheet = sheet;
  petElement.style.setProperty("--pet-sprite", `url("${sprite}")`);
  showSpriteFrame(0);
}

async function playClickAnimation(): Promise<void> {
  if (!clickSprite || !clickSpriteSheet) return;

  const sheet = clickSpriteSheet;
  useSpriteSheet(clickSprite, sheet);

  try {
    for (let frame = 0; frame < sheet.frameCount; frame += 1) {
      showSpriteFrame(frame);
      await sleep(CLICK_FRAME_MS);
    }
  } finally {
    showSpriteFrame(sheet.frameCount - 1);
    clickAnimationPlaying = false;
  }
}

/** Play a single row from a multi-row sprite sheet (used for Banana Bat). */
async function playSheetRow(
  row: number,
  frameMs = SPRITE_FRAME_MS,
  options?: { allowStandby?: boolean },
): Promise<void> {
  if (!activeSpriteSheet) return;

  for (let col = 0; col < activeSpriteSheet.columns; col += 1) {
    if (dragging) return;
    if (!options?.allowStandby && standby) return;
    showSpriteFrame(col, row);
    await sleep(frameMs);
  }
}

function toggleStandby(): void {
  // Multi-row Banana Bat curl (row 1) when no separate clickSprite is set.
  if (!clickSprite || !clickSpriteSheet) {
    if (petId === "bat" && spriteSheet && !clickAnimationPlaying) {
      if (standby) {
        standby = false;
        faceScreen();
        return;
      }
      standby = true;
      clickAnimationPlaying = true;
      void playSheetRow(1, CLICK_FRAME_MS, { allowStandby: true })
        .then(() => {
          if (standby && activeSpriteSheet) {
            showSpriteFrame(activeSpriteSheet.columns - 1, 1);
          }
        })
        .finally(() => {
          clickAnimationPlaying = false;
        });
    }
    return;
  }

  if (clickAnimationPlaying) return;

  if (standby) {
    standby = false;
    useSpriteSheet(walkingSprite, spriteSheet);
    return;
  }

  standby = true;
  clickAnimationPlaying = true;
  void playClickAnimation().catch((error) => {
    clickAnimationPlaying = false;
    console.error("Could not play the pet click animation:", error);
  });
}

async function walkSpriteRun(target: Point): Promise<boolean> {
  if (!spriteSheet) return false;

  const isBat = petId === "bat";
  const framesToPlay = isBat ? spriteSheet.columns : spriteSheet.frameCount;
  const movementFrameCount = Math.max(1, framesToPlay - 1);
  let targetReached = false;

  for (let frame = 0; frame < framesToPlay; frame += 1) {
    if (dragging || standby) return false;
    showSpriteFrame(frame, isBat ? 2 : undefined); // Row 2 = side-profile flight

    if (!targetReached) {
      const dx = target.x - pos.x;
      const dy = target.y - pos.y;
      const distance = Math.hypot(dx, dy);

      if (distance <= STEP_PX) {
        if (frame < movementFrameCount) await moveTo(target);
        targetReached = true;
      } else if (frame < movementFrameCount) {
        await moveTo({
          x: pos.x + (dx / distance) * STEP_PX,
          y: pos.y + (dy / distance) * STEP_PX,
        });
      }
    }

    await sleep(SPRITE_FRAME_MS);
  }

  return targetReached;
}

async function moveTo(point: Point): Promise<void> {
  pos = point;
  await win.setPosition(
    new LogicalPosition(Math.round(point.x), Math.round(point.y)),
  );
}

/** Walk towards the target until we arrive or the player grabs the pet. */
async function walkTo(
  target: Point,
  direction: 1 | -1,
  options?: { includeBananaDrop?: boolean; maxLoops?: number },
): Promise<WalkResult> {
  applyFacingDirection(direction);

  const isBat = petId === "bat";
  const dropAfterLoop = Math.max(1, Math.floor(BAT_FLIGHT_LOOPS / 2));
  let bananaDroppedThisLeg = false;
  let loopsPlayed = 0;

  while (!dragging && !standby) {
    const dx = target.x - pos.x;
    const dy = target.y - pos.y;
    const distance = Math.hypot(dx, dy);

    if (distance <= STEP_PX) {
      if (!spriteSheet) await moveTo(target);
      if (isBat) {
        faceScreen();
        return { arrived: true, facedScreen: true };
      }
      showSpriteFrame(0);
      return { arrived: true, facedScreen: false };
    }

    if (spriteSheet) {
      const reached = await walkSpriteRun(target);
      loopsPlayed += 1;

      if (
        isBat &&
        options?.includeBananaDrop &&
        !bananaDroppedThisLeg &&
        loopsPlayed >= dropAfterLoop
      ) {
        bananaDroppedThisLeg = true;
        await playSheetRow(3, 120);
        applyFacingDirection(direction);
        continue;
      }

      if (reached) {
        if (isBat) {
          faceScreen();
          return { arrived: true, facedScreen: true };
        }
        showSpriteFrame(0);
        return { arrived: true, facedScreen: false };
      }

      if (options?.maxLoops !== undefined && loopsPlayed >= options.maxLoops) {
        if (isBat) {
          faceScreen();
          return { arrived: true, facedScreen: true };
        }
        return { arrived: true, facedScreen: false };
      }

      if (!isBat) {
        await sleep(SPRITE_RUN_PAUSE_MS);
      }
      continue;
    }

    await moveTo({
      x: pos.x + (dx / distance) * STEP_PX,
      y: pos.y + (dy / distance) * STEP_PX,
    });

    await sleep(TICK_MS);
  }

  return { arrived: false, facedScreen: false };
}

/** The main loop: pick a spot, walk there, rest, repeat. */
async function roam(): Promise<void> {
  pos = await readPosition();
  petSize = await readWindowSize();

  for (;;) {
    // Wait out a drag, and the short pause after dropping the pet.
    while (dragging || standby || Date.now() < resumeAt) {
      await sleep(100);
    }

    // The player may have dropped the pet somewhere else.
    pos = await readPosition();

    const area = await readBounds();
    if (!area) {
      await sleep(1000);
      continue;
    }

    const right = Math.max(area.x, area.x + area.width - petSize.width);
    if (pos.x <= area.x) horizontalDirection = 1;
    else if (pos.x >= right) horizontalDirection = -1;

    const isBat = petId === "bat";
    const { arrived, facedScreen } = await walkTo(
      horizontalTarget(area, horizontalDirection),
      horizontalDirection,
      isBat
        ? {
            includeBananaDrop: batDropLeg,
            maxLoops: BAT_FLIGHT_LOOPS,
          }
        : undefined,
    );

    // A drag or standby interrupted the walk; resume after without flipping.
    if (!arrived || dragging || standby) continue;

    if (isBat) {
      batDropLeg = !batDropLeg;
    }

    const atLeftEdge = pos.x <= area.x + STEP_PX;
    const atRightEdge = pos.x >= right - STEP_PX;
    if (atLeftEdge) horizontalDirection = 1;
    else if (atRightEdge) horizontalDirection = -1;

    if (!isBat || facedScreen) {
      await sleep(ENDPOINT_PAUSE_MS);
    }
  }
}

function startNativeDrag(): void {
  nativeDragStarted = true;
  void win.startDragging().catch((error) => {
    console.error("Could not drag the pet:", error);
    nativeDragStarted = false;
    dragging = false;
    pointerStart = null;
  });
}

function beginPointer(event: PointerEvent): void {
  if (event.button !== 0 || !event.isPrimary) return;

  event.preventDefault();
  dragging = true;
  nativeDragStarted = false;
  pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
  window.clearTimeout(dragTimer);
  petElement?.setPointerCapture(event.pointerId);
}

function movePointer(event: PointerEvent): void {
  if (!pointerStart || event.pointerId !== pointerStart.id || nativeDragStarted) {
    return;
  }

  const distance = Math.hypot(
    event.clientX - pointerStart.x,
    event.clientY - pointerStart.y,
  );
  if (distance >= 4) startNativeDrag();
}

function endPointer(event: PointerEvent): void {
  if (!pointerStart || event.pointerId !== pointerStart.id) return;

  pointerStart = null;
  if (nativeDragStarted) {
    nativeDragStarted = false;
    return;
  }

  dragging = false;
  toggleStandby();
}

function cancelPointer(event: PointerEvent): void {
  if (!pointerStart || event.pointerId !== pointerStart.id) return;

  pointerStart = null;
  if (!nativeDragStarted) dragging = false;
  nativeDragStarted = false;
}

/** Use the window's own move events to notice when a drag has ended. */
async function watchDragEnd(): Promise<void> {
  await win.onMoved(() => {
    // While the pet walks by itself `dragging` is false; these events are our
    // own setPosition calls, not the player.
    if (!dragging) return;

    window.clearTimeout(dragTimer);

    dragTimer = window.setTimeout(() => {
      void readPosition().then((dropped) => {
        pos = dropped;
        resumeAt = Date.now() + RESUME_DELAY_MS;
        dragging = false;
      });
    }, DRAG_IDLE_MS);
  });
}

/** Read the pet id from the URL and paint the pet. */
function start(): void {
  applySizes();

  const id = new URLSearchParams(window.location.search).get("id");
  const element = document.querySelector<HTMLElement>("#pet");

  if (!isPetId(id)) {
    console.error("The pet window has an unknown pet id:", id);
    if (element) element.hidden = true;
    return;
  }

  petId = id;

  const pet = PET_BY_ID[id];
  walkingSprite = pet.sprite;
  spriteSheet = pet.spriteSheet;
  clickSprite = pet.clickSprite;
  clickSpriteSheet = pet.clickSpriteSheet;

  if (element) {
    petElement = element;
    element.style.setProperty("--pet-color", pet.color);
    element.title = pet.name;

    if (pet.sprite) {
      element.classList.add("has-sprite");
      if (pet.spriteSheet) {
        element.classList.add("has-sprite-sheet");
        useSpriteSheet(pet.sprite, pet.spriteSheet);
      } else {
        element.style.setProperty("--pet-sprite", `url("${pet.sprite}")`);
      }
    }
  }
  document.body.dataset.petId = id;
  document.title = pet.name;

  // The whole pet is the drag handle.
  element?.addEventListener("pointerdown", beginPointer);
  element?.addEventListener("pointermove", movePointer);
  element?.addEventListener("pointerup", endPointer);
  element?.addEventListener("pointercancel", cancelPointer);

  void watchDragEnd()
    .then(roam)
    .catch((error) => {
      console.error("Pet roaming stopped:", error);
    });
}

start();