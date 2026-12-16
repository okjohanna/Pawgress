import { COINS_PER_TASK } from "./game";
import { PET_CATALOG } from "./pets";
import type { AppEvent, AppState, PetDefinition, PetId, Task } from "./types";
import gadgetShell from "./assets/gadget/Shell.png";
import notebookBackground from "./assets/gadget/Screen.png";
import shopButton from "./assets/gadget/Btn_Shop.png";
import petsButton from "./assets/gadget/Btn_Pets.png";
import tasksButton from "./assets/gadget/Btn_Round.png";
import nextButton from "./assets/gadget/Btn_Aux_Right.png";
import previousButton from "./assets/gadget/Btn_Aux_Left.png";
import toggleButton from "./assets/gadget/Btn_toggle.png";

/**
 * Everything that touches the DOM lives here.
 *
 * The rest of the app never builds HTML directly - it calls `render` with the
 * current state and this module decides what that looks like.
 */

/** The view shown on the notebook screen. */
export type Page = "tasks" | "shop" | "pets";

const TASKS_PER_PAGE = 4;
const PETS_PER_PAGE = 1;

export interface UiHandlers {
  onPageChange: (page: Page) => void;
  onAddTask: (title: string) => void;
  onToggleTask: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onEditTask: (taskId: string, title: string) => void;
  onDeactivatePet: (petId: PetId) => void;
  onReorderTask: (draggedId: string, targetId: string) => void;
  onUnlockPet: (petId: PetId) => void;
  onPickActivePet: (petId: PetId) => void;
  onToggleGadget: (button: HTMLButtonElement) => void;
}

/** The page that is on screen right now. */
let currentPage: Page = "tasks";
const pageIndices: Record<Page, number> = { tasks: 0, shop: 0, pets: 0 };
const pageCounts: Record<Page, number> = { tasks: 1, shop: 1, pets: 1 };

/** The task that is being dragged around, if any. */
let draggedId: string | null = null;

/** The task the dragged task would be dropped on. */
let dropTarget: HTMLElement | null = null;

/** The task whose title is being edited inline, if any. */
let editingId: string | null = null;

/** Last state rendered, so view-only interactions can redraw the list. */
let lastState: AppState | null = null;

/**
 * Escape text before putting it into HTML.
 *
 * Task titles are typed by the user, so they must never be able to inject
 * markup. Always use this for anything the player controls.
 */
function escapeHtml(value: string): string {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return value.replace(/[&<>"']/g, (char) => entities[char]);
}

function mustFind<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) {
    throw new Error(`Missing required element: ${selector}`);
  }
  return el;
}

/** One line on the to-do page. */
function taskItem(task: Task): string {
  const editing = editingId === task.id;

  if (editing) {
    return `
    <li class="task${task.done ? " is-done" : ""} is-editing" draggable="false" data-task-id="${task.id}">
      <div class="task-main">
        <input type="checkbox" data-role="toggle" ${task.done ? "checked" : ""} aria-label="Toggle task" />
        <input class="task-edit-input" data-role="edit-input" type="text" value="${escapeHtml(task.title)}" aria-label="Edit task title" maxlength="200" />
      </div>
      <span class="task-reward" title="Coins for finishing this task">+${COINS_PER_TASK}</span>
      <button type="button" class="task-edit" data-role="edit" aria-label="Edit task" aria-pressed="true">&#9998;</button>
      <button type="button" class="task-delete" data-role="delete" aria-label="Delete task">&#10005;</button>
    </li>`;
  }

  return `
    <li class="task${task.done ? " is-done" : ""}" draggable="true" data-task-id="${task.id}">
      <label class="task-main">
        <input type="checkbox" data-role="toggle" ${task.done ? "checked" : ""} />
        <span class="task-title">${escapeHtml(task.title)}</span>
      </label>
      <span class="task-reward" title="Coins for finishing this task">+${COINS_PER_TASK}</span>
      <button type="button" class="task-edit" data-role="edit" aria-label="Edit task">&#9998;</button>
      <button type="button" class="task-delete" data-role="delete" aria-label="Delete task">&#10005;</button>
    </li>`;
}

/** A pet's artwork: its sprite, or a coloured square as a fallback. */
function petArt(pet: PetDefinition): string {
  if (pet.sprite) {
    if (pet.spriteSheet) {
      const previewSize = 80;
      const rows = Math.ceil(pet.spriteSheet.frameCount / pet.spriteSheet.columns);
      const scale = Math.min(
        previewSize / pet.spriteSheet.frameWidth,
        previewSize / pet.spriteSheet.frameHeight,
      );
      const frameWidth = pet.spriteSheet.frameWidth * scale;
      const frameHeight = pet.spriteSheet.frameHeight * scale;
      const gridSize = `${pet.spriteSheet.columns * frameWidth}px ${rows * frameHeight}px`;
      const position = `${(previewSize - frameWidth) / 2}px ${(previewSize - frameHeight) / 2}px`;
      return `<span class="pet-sprite pet-sprite-sheet" style="--pet-sprite: url(${escapeHtml(pet.sprite)}); --sprite-grid-size: ${gridSize}; --sprite-position: ${position}" aria-hidden="true"></span>`;
    }
    return `<img class="pet-sprite" src="${escapeHtml(pet.sprite)}" alt="" aria-hidden="true" />`;
  }
  return `<span class="pet-swatch" aria-hidden="true"></span>`;
}

/** One card in the pets grid. */
function petCard(state: AppState, petId: PetId): string {
  const pet = PET_CATALOG.find((p) => p.id === petId)!;
  const unlocked = state.unlockedPets.includes(petId);
  const active = state.activePetId === petId;

  if (!unlocked) {
    return `
      <button type="button" class="pet-card pet-card-locked" data-action="unlock" data-pet-id="${pet.id}" style="--pet-color: ${pet.color}">
        ${petArt(pet)}
        <span class="pet-name">${escapeHtml(pet.name)}</span>
        <span class="pet-price"><span class="coin" aria-hidden="true"></span>${pet.price}</span>
      </button>`;
  }

  if (active) {
    return `
      <div class="pet-card pet-card-active" data-pet-id="${pet.id}" style="--pet-color: ${pet.color}">
        ${petArt(pet)}
        <span class="pet-name">${escapeHtml(pet.name)}</span>
        <span class="pet-badge">Active</span>
      </div>`;
  }

  return `
    <button type="button" class="pet-card pet-card-unlocked" data-action="pick" data-pet-id="${pet.id}" style="--pet-color: ${pet.color}">
      ${petArt(pet)}
      <span class="pet-name">${escapeHtml(pet.name)}</span>
      <span class="pet-pick">Pick</span>
    </button>`;
}

function updatePageCount(page: Page, itemCount: number, pageSize: number): number {
  const pageCount = Math.max(1, Math.ceil(itemCount / pageSize));
  pageCounts[page] = pageCount;
  pageIndices[page] = Math.min(pageIndices[page], pageCount - 1);
  mustFind<HTMLElement>(`#${page}-page-count`).textContent =
    `${pageIndices[page] + 1} / ${pageCount}`;
  return pageIndices[page] * pageSize;
}

/** Draw the whole UI from the given state. */
export function render(state: AppState, page: Page): void {
  lastState = state;
  currentPage = page;

  mustFind<HTMLImageElement>("#gadget-shell").src = gadgetShell;
  mustFind<HTMLImageElement>("#notebook-background").src = notebookBackground;
  const buttonImages: Record<string, string> = {
    ".button-shop img": shopButton,
    ".button-pets img": petsButton,
    ".button-tasks img": tasksButton,
    ".button-next img": nextButton,
    ".button-previous img": previousButton,
    ".button-toggle img": toggleButton,
  };
  for (const [selector, source] of Object.entries(buttonImages)) {
    mustFind<HTMLImageElement>(selector).src = source;
  }

  mustFind<HTMLElement>("#coins").textContent = String(state.coins);

  mustFind<HTMLElement>("#page-tasks").hidden = page !== "tasks";
  mustFind<HTMLElement>("#page-shop").hidden = page !== "shop";
  mustFind<HTMLElement>("#page-pets").hidden = page !== "pets";
  mustFind<HTMLElement>("#notebook-title").textContent =
    page[0].toUpperCase() + page.slice(1);

  const firstTaskIndex = updatePageCount("tasks", state.tasks.length, TASKS_PER_PAGE);
  mustFind<HTMLElement>("#task-list").innerHTML = state.tasks
    .slice(firstTaskIndex, firstTaskIndex + TASKS_PER_PAGE)
    .map(taskItem)
    .join("");
  mustFind<HTMLElement>("#empty-tasks").hidden = state.tasks.length > 0;

  const editInput = document.querySelector<HTMLInputElement>("[data-role='edit-input']");
  if (editInput) {
    editInput.focus();
    editInput.select();
  }

  document.querySelectorAll<HTMLButtonElement>("[data-page]").forEach((button) => {
    const active = button.dataset.page === page;
    button.setAttribute("aria-pressed", String(active));
  });

  const shopPets = PET_CATALOG.filter((pet) => !state.unlockedPets.includes(pet.id));
  const firstShopIndex = updatePageCount("shop", shopPets.length, PETS_PER_PAGE);
  mustFind<HTMLElement>("#shop-grid").innerHTML = shopPets
    .slice(firstShopIndex, firstShopIndex + PETS_PER_PAGE)
    .map((pet) => petCard(state, pet.id))
    .join("");
  mustFind<HTMLElement>("#empty-shop").hidden = shopPets.length > 0;

  const ownedPets = PET_CATALOG.filter((pet) => state.unlockedPets.includes(pet.id));
  const firstPetIndex = updatePageCount("pets", ownedPets.length, PETS_PER_PAGE);
  mustFind<HTMLElement>("#pet-grid").innerHTML = ownedPets
    .slice(firstPetIndex, firstPetIndex + PETS_PER_PAGE)
    .map((pet) => petCard(state, pet.id))
    .join("");
  mustFind<HTMLElement>("#empty-pets").hidden = ownedPets.length > 0;

  const previousPageButton = mustFind<HTMLButtonElement>("#previous-page");
  const nextPageButton = mustFind<HTMLButtonElement>("#next-page");
  previousPageButton.disabled = pageIndices[page] === 0;
  nextPageButton.disabled = pageIndices[page] >= pageCounts[page] - 1;
  previousPageButton.setAttribute("aria-label", `Previous ${page} page`);
  nextPageButton.setAttribute("aria-label", `Next ${page} page`);
}

let toastTimer: number | undefined;

/** Show a short message in the corner of the window. */
export function showToast(event: AppEvent): void {
  const toast = mustFind<HTMLElement>("#toast");
  toast.textContent = event.message;
  toast.className = `toast show ${event.tone}`;

  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.className = "toast";
  }, 3200);
}

/** Highlight the task the dragged task would be dropped on. */
function setDropTarget(item: HTMLElement | null): void {
  if (dropTarget === item) return;
  dropTarget?.classList.remove("is-drop-target");
  dropTarget = item;
  dropTarget?.classList.add("is-drop-target");
}

/** Forget everything about the drag that is going on. */
function endDrag(list: HTMLElement): void {
  draggedId = null;
  setDropTarget(null);
  list.querySelectorAll(".is-dragging").forEach((el) => {
    el.classList.remove("is-dragging");
  });
}

/** Attach the event listeners. Called once at startup. */
export function bindEvents(handlers: UiHandlers): void {
  const toggleButton = mustFind<HTMLButtonElement>("#toggle-gadget");
  toggleButton.addEventListener("click", () => handlers.onToggleGadget(toggleButton));

  document.querySelectorAll<HTMLButtonElement>("[data-page]").forEach((button) => {
    button.addEventListener("click", () => {
      const nextPage = button.dataset.page;
      if (nextPage === "tasks" || nextPage === "shop" || nextPage === "pets") {
        editingId = null;
        handlers.onPageChange(nextPage);
      }
    });
  });

  mustFind<HTMLButtonElement>("#previous-page").addEventListener("click", () => {
    if (pageIndices[currentPage] === 0) return;
    editingId = null;
    pageIndices[currentPage] -= 1;
    handlers.onPageChange(currentPage);
  });
  mustFind<HTMLButtonElement>("#next-page").addEventListener("click", () => {
    if (pageIndices[currentPage] >= pageCounts[currentPage] - 1) return;
    editingId = null;
    pageIndices[currentPage] += 1;
    handlers.onPageChange(currentPage);
  });

  const handlePetAction = (event: Event): void => {
    const target = event.target as HTMLElement;
    const card = target.closest<HTMLElement>("[data-pet-id]");
    if (!card) return;
    const petId = card.dataset.petId as PetId;

    if (target.closest("[data-action='unlock']")) {
      handlers.onUnlockPet(petId);
      return;
    }
    if (target.closest("[data-action='pick']")) {
      handlers.onPickActivePet(petId);
      return;
    }
    if (target.closest("[data-action='deactivate']")) {
      handlers.onDeactivatePet(petId);
    }
  };
  mustFind<HTMLElement>("#shop-grid").addEventListener("click", handlePetAction);
  mustFind<HTMLElement>("#pet-grid").addEventListener("click", handlePetAction);

  const form = mustFind<HTMLFormElement>("#task-form");
  const input = mustFind<HTMLInputElement>("#task-input");

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    handlers.onAddTask(input.value);
    input.value = "";
    input.focus();
  });

  const list = mustFind<HTMLElement>("#task-list");

  list.addEventListener("change", (event) => {
    const target = event.target as HTMLInputElement;
    if (target.dataset.role !== "toggle") return;
    const item = target.closest<HTMLElement>("[data-task-id]");
    if (!item) return;
    const taskId = item.dataset.taskId!;
    if (editingId === taskId) editingId = null;
    handlers.onToggleTask(taskId);
  });

  let editFinishing = false;

  const cancelEdit = (): void => {
    if (editFinishing) return;
    editFinishing = true;
    editingId = null;
    if (lastState) render(lastState, currentPage);
    editFinishing = false;
  };

  const commitEdit = (input: HTMLInputElement): void => {
    if (editFinishing) return;
    const item = input.closest<HTMLElement>("[data-task-id]");
    const taskId = item?.dataset.taskId;
    if (!taskId || editingId !== taskId) return;
    editFinishing = true;
    editingId = null;
    handlers.onEditTask(taskId, input.value);
    editFinishing = false;
  };

  list.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const item = target.closest<HTMLElement>("[data-task-id]");
    if (!item) return;
    const taskId = item.dataset.taskId!;

    if (target.closest("[data-role='delete']")) {
      if (editingId === taskId) editingId = null;
      handlers.onDeleteTask(taskId);
      return;
    }

    if (target.closest("[data-role='edit']")) {
      // Blur may fire before click; let blur/commit settle via editFinishing guard.
      if (editFinishing) return;
      editingId = editingId === taskId ? null : taskId;
      if (lastState) render(lastState, currentPage);
    }
  });

  list.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement;
    if (target.dataset.role !== "edit-input") return;
    if (!(target instanceof HTMLInputElement)) return;

    if (event.key === "Enter") {
      event.preventDefault();
      commitEdit(target);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
    }
  });

  list.addEventListener("focusout", (event) => {
    const target = event.target as HTMLElement;
    if (target.dataset.role !== "edit-input") return;
    if (!(target instanceof HTMLInputElement)) return;
    if (editFinishing) return;

    const item = target.closest<HTMLElement>("[data-task-id]");
    const taskId = item?.dataset.taskId;
    if (!taskId || editingId !== taskId) return;

    // Defer so button clicks (edit/delete/toggle) can handle the action first.
    window.setTimeout(() => {
      if (editFinishing || editingId !== taskId) return;
      const input = list.querySelector<HTMLInputElement>(
        `[data-task-id="${taskId}"] [data-role='edit-input']`,
      );
      if (input) commitEdit(input);
    }, 0);
    handlers.onToggleTask(item.dataset.taskId!);
  });

  list.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (target.dataset.role !== "delete") return;
    const item = target.closest<HTMLElement>("[data-task-id]");
    if (!item) return;
    handlers.onDeleteTask(item.dataset.taskId!);
  });

  // Drag and drop, so the player can put the tasks in the order they want.
  list.addEventListener("dragstart", (event) => {
    const item = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-task-id]",
    );
    if (!item) return;

    draggedId = item.dataset.taskId ?? null;
    item.classList.add("is-dragging");

    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      // Firefox refuses to start a drag without any data.
      event.dataTransfer.setData("text/plain", draggedId ?? "");
    }
  });

  list.addEventListener("dragover", (event) => {
    if (!draggedId) return;
    // Without this the drop is not allowed.
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";

    const item = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-task-id]",
    );
    setDropTarget(item ?? null);
  });

  list.addEventListener("drop", (event) => {
    event.preventDefault();

    const item = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-task-id]",
    );
    const targetId = item?.dataset.taskId ?? null;
    const from = draggedId;

    endDrag(list);

    if (from && targetId && from !== targetId) {
      handlers.onReorderTask(from, targetId);
    }
  });

  list.addEventListener("dragend", () => {
    endDrag(list);
  });
}
