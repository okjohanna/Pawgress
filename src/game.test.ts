import { describe, expect, it } from "vitest";
import {
  addTask,
  COINS_PER_TASK,
  createInitialState,
  deactivatePet,
  deleteTask,
  editTask,
  MAX_TASKS,
  moveTask,
  normalizeState,
  pickActivePet,
  reorderTasks,
  toggleTask,
  unlockPet,
} from "./game";
import { PET_BY_ID } from "./pets";
import type { AppState, Task } from "./types";

/** A fresh state with a few fields changed, for the pet tests. */
function stateWith(over: Partial<AppState> = {}): AppState {
  return { ...createInitialState(), ...over };
}

/** A task for the tests, without needing a whole state around it. */
function task(id: string, over: Partial<Task> = {}): Task {
  return {
    id,
    title: id,
    done: false,
    rewarded: false,
    createdAt: 0,
    ...over,
  };
}

/** A state with one task in it. */
function stateWithTask(): { state: ReturnType<typeof createInitialState>; id: string } {
  const added = addTask(createInitialState(), "Water the plants");
  return { state: added.state, id: added.state.tasks[0].id };
}

describe("coins", () => {
  it("pays out when a task is finished", () => {
    const { state, id } = stateWithTask();
    expect(state.coins).toBe(0);

    const done = toggleTask(state, id);

    expect(done.state.coins).toBe(COINS_PER_TASK);
    expect(done.state.tasks[0].done).toBe(true);
  });

  it("never pays out twice for the same task", () => {
    const { state, id } = stateWithTask();

    const first = toggleTask(state, id);
    const reopened = toggleTask(first.state, id);
    const second = toggleTask(reopened.state, id);

    expect(second.state.coins).toBe(COINS_PER_TASK);
  });

  it("keeps the reward when a task is reopened", () => {
    const { state, id } = stateWithTask();

    const first = toggleTask(state, id);
    const reopened = toggleTask(first.state, id);

    expect(reopened.state.coins).toBe(COINS_PER_TASK);
    expect(reopened.state.tasks[0].rewarded).toBe(true);
    expect(reopened.state.tasks[0].done).toBe(false);
  });

  it("pays out for every task separately", () => {
    let state = createInitialState();
    const first = addTask(state, "One");
    state = first.state;
    const second = addTask(state, "Two");
    state = second.state;

    state = toggleTask(state, state.tasks[0].id).state;
    state = toggleTask(state, state.tasks[1].id).state;

    expect(state.coins).toBe(COINS_PER_TASK * 2);
  });
});

describe("tasks", () => {
  it("refuses a task without a name", () => {
    const state = createInitialState();
    const result = addTask(state, "   ");

    expect(result.state.tasks).toHaveLength(0);
    expect(result.event.tone).toBe("bad");
  });

  it("deletes a task", () => {
    const { state, id } = stateWithTask();

    const result = deleteTask(state, id);

    expect(result.state.tasks).toHaveLength(0);
  });

  it("refuses a new task when the list is full", () => {
    const state = stateWith({
      tasks: Array.from({ length: MAX_TASKS }, (_, index) => task(`task-${index}`)),
    });

    const result = addTask(state, "One too many");

    expect(result.state).toBe(state);
    expect(result.state.tasks).toHaveLength(MAX_TASKS);
    expect(result.event.tone).toBe("bad");
  });

  it("accepts a task when only one slot is left", () => {
    const state = stateWith({
      tasks: Array.from({ length: MAX_TASKS - 1 }, (_, index) => task(`task-${index}`)),
    });

    const result = addTask(state, "Last slot");

    expect(result.state.tasks).toHaveLength(MAX_TASKS);
    expect(result.state.tasks[0].title).toBe("Last slot");
    expect(result.event.tone).toBe("good");
  });

  it("adds new tasks at the top by default", () => {
    let state = createInitialState();
    state = addTask(state, "Older").state;
    state = addTask(state, "Newer").state;

    expect(state.tasks.map((t) => t.title)).toEqual(["Newer", "Older"]);
  });

  it("accepts a new task after a delete frees a slot", () => {
    const full = stateWith({
      tasks: Array.from({ length: MAX_TASKS }, (_, index) => task(`task-${index}`)),
    });
    const freed = deleteTask(full, "task-0");

    const result = addTask(freed.state, "Fresh task");

    expect(result.state.tasks).toHaveLength(MAX_TASKS);
    expect(result.state.tasks.some((t) => t.title === "Fresh task")).toBe(true);
    expect(result.event.tone).toBe("good");
  });

  it("moves a task to the slot of the target task", () => {
    const tasks = [task("a"), task("b"), task("c")];

    expect(reorderTasks(tasks, "a", "c").map((t) => t.id)).toEqual([
      "b",
      "c",
      "a",
    ]);
    expect(reorderTasks(tasks, "c", "a").map((t) => t.id)).toEqual([
      "c",
      "a",
      "b",
    ]);
  });

  it("keeps the list when a task is unknown", () => {
    const tasks = [task("a"), task("b")];

    expect(reorderTasks(tasks, "a", "nope")).toBe(tasks);
    expect(reorderTasks(tasks, "a", "a")).toBe(tasks);
  });

  it("keeps the new order in the state", () => {
    const state = {
      ...createInitialState(),
      tasks: [task("a"), task("b"), task("c")],
    };

    const result = moveTask(state, "a", "c");

    expect(result.state.tasks.map((t) => t.id)).toEqual(["b", "c", "a"]);
  });
});

describe("editing a task", () => {
  it("updates the title and trims whitespace", () => {
    const state = stateWith({ tasks: [task("a", { title: "Old" })] });

    const result = editTask(state, "a", "  New title  ");

    expect(result.state.tasks[0].title).toBe("New title");
    expect(result.event.tone).toBe("good");
  });

  it("rejects an empty title", () => {
    const state = stateWith({ tasks: [task("a", { title: "Keep me" })] });

    const result = editTask(state, "a", "   ");

    expect(result.state).toBe(state);
    expect(result.state.tasks[0].title).toBe("Keep me");
    expect(result.event.tone).toBe("bad");
  });

  it("rejects an unknown task", () => {
    const state = stateWith({ tasks: [task("a")] });

    const result = editTask(state, "missing", "New");

    expect(result.state).toBe(state);
    expect(result.event.tone).toBe("bad");
  });

  it("leaves done, rewarded, coins, and order alone", () => {
    const state = stateWith({
      coins: 15,
      tasks: [
        task("a", { title: "First", done: true, rewarded: true, createdAt: 7 }),
        task("b", { title: "Second" }),
      ],
    });

    const result = editTask(state, "a", "Renamed");

    expect(result.state.coins).toBe(15);
    expect(result.state.tasks.map((t) => t.id)).toEqual(["a", "b"]);
    expect(result.state.tasks[0]).toMatchObject({
      id: "a",
      title: "Renamed",
      done: true,
      rewarded: true,
      createdAt: 7,
    });
    expect(result.state.tasks[1].title).toBe("Second");
  });

  it("reports no change when the title is the same", () => {
    const state = stateWith({ tasks: [task("a", { title: "Same" })] });

    const result = editTask(state, "a", " Same ");

    expect(result.state).toBe(state);
    expect(result.event.tone).toBe("info");
  });
});

describe("loading a save", () => {
  it("keeps a good save", () => {
    const state = {
      ...createInitialState(),
      coins: 12,
      tasks: [task("a", { done: true, rewarded: true })],
    };

    const loaded = normalizeState(state);

    expect(loaded.coins).toBe(12);
    expect(loaded.tasks).toHaveLength(1);
    expect(loaded.tasks[0].rewarded).toBe(true);
  });

  it("throws away broken tasks", () => {
    const loaded = normalizeState({
      coins: 5,
      tasks: [{ id: "a", title: "Real task" }, { title: "no id" }, null, 7],
    });

    expect(loaded.tasks).toHaveLength(1);
    expect(loaded.tasks[0].title).toBe("Real task");
  });

  it("treats a finished task as already paid", () => {
    const loaded = normalizeState({
      tasks: [{ id: "a", title: "Old task", done: true }],
    });

    expect(loaded.tasks[0].rewarded).toBe(true);
  });

  it("keeps the saved position and drops the old size", () => {
    const loaded = normalizeState({
      window: { x: 40, y: 50, width: 300, height: 400 },
    });

    expect(loaded.window).toEqual({ x: 40, y: 50, alwaysOnTop: false });
  });

  it("forgets a position that is not a number", () => {
    const loaded = normalizeState({ window: { x: "left", y: 50 } });

    expect(loaded.window).toEqual({ x: null, y: 50, alwaysOnTop: false });
  });

  it("keeps the saved always-on-top setting", () => {
    const loaded = normalizeState({
      window: { x: 40, y: 50, alwaysOnTop: true },
    });

    expect(loaded.window.alwaysOnTop).toBe(true);
  });

  it("starts with always-on-top off", () => {
    expect(createInitialState().window.alwaysOnTop).toBe(false);
    expect(normalizeState({}).window.alwaysOnTop).toBe(false);
    expect(normalizeState({ window: { alwaysOnTop: "yes" } }).window.alwaysOnTop).toBe(false);
  });

  it("falls back to a fresh state for rubbish", () => {
    expect(normalizeState(null).coins).toBe(0);
    expect(normalizeState("nope").tasks).toHaveLength(0);
  });
});

describe("unlocking a pet", () => {
  it("refuses when the player cannot afford it", () => {
    const state = stateWith({ coins: PET_BY_ID.cat.price - 1 });

    const result = unlockPet(state, "cat");

    expect(result.state).toBe(state);
    expect(result.state.coins).toBe(PET_BY_ID.cat.price - 1);
    expect(result.state.unlockedPets).toEqual([]);
    expect(result.event.tone).toBe("bad");
  });

  it("unlocks the pet and deducts its price", () => {
    const state = stateWith({ coins: PET_BY_ID.cat.price + 7 });

    const result = unlockPet(state, "cat");

    expect(result.state.coins).toBe(7);
    expect(result.state.unlockedPets).toEqual(["cat"]);
    expect(result.event.tone).toBe("good");
  });

  it("can spend exactly the price", () => {
    const state = stateWith({ coins: PET_BY_ID.jelly.price });

    const result = unlockPet(state, "jelly");

    expect(result.state.coins).toBe(0);
    expect(result.state.unlockedPets).toContain("jelly");
  });

  it("does not charge twice for a pet that is already unlocked", () => {
    const state = stateWith({ coins: 50, unlockedPets: ["cat"] });

    const result = unlockPet(state, "cat");

    expect(result.state).toBe(state);
    expect(result.state.coins).toBe(50);
    expect(result.state.unlockedPets).toEqual(["cat"]);
    expect(result.event.tone).toBe("info");
  });
});

describe("picking the active pet", () => {
  it("refuses a pet that is still locked", () => {
    const state = stateWith();

    const result = pickActivePet(state, "cat");

    expect(result.state).toBe(state);
    expect(result.state.activePetId).toBeNull();
    expect(result.event.tone).toBe("bad");
  });

  it("replaces the active pet with another unlocked pet", () => {
    const state = stateWith({
      unlockedPets: ["cat", "jelly"],
      activePetId: "cat",
    });

    const result = pickActivePet(state, "jelly");

    expect(result.state.activePetId).toBe("jelly");
    // Picking a new pet does not lock or unlock anything.
    expect(result.state.unlockedPets).toEqual(["cat", "jelly"]);
    expect(result.event.tone).toBe("good");
  });
});

describe("turning the active pet off", () => {
  it("clears the active pet but keeps it unlocked", () => {
    const state = stateWith({ unlockedPets: ["cat"], activePetId: "cat" });

    const result = deactivatePet(state, "cat");

    expect(result.state.activePetId).toBeNull();
    expect(result.state.unlockedPets).toEqual(["cat"]);
    expect(result.event.tone).toBe("info");
  });

  it("lets the player pick the same pet again", () => {
    const state = stateWith({ unlockedPets: ["cat"], activePetId: "cat" });

    const resting = deactivatePet(state, "cat");
    const roaming = pickActivePet(resting.state, "cat");

    expect(roaming.state.activePetId).toBe("cat");
  });

  it("does nothing when another pet is active", () => {
    const state = stateWith({
      unlockedPets: ["cat", "jelly"],
      activePetId: "cat",
    });

    const result = deactivatePet(state, "jelly");

    expect(result.state).toBe(state);
    expect(result.state.activePetId).toBe("cat");
    expect(result.event.tone).toBe("info");
  });

  it("allows an owned pet to stay inactive", () => {
    const state = stateWith({ unlockedPets: ["cat"], activePetId: null });

    expect(state.activePetId).toBeNull();

    const result = deactivatePet(state, "cat");

    expect(result.state).toBe(state);
    expect(result.state.unlockedPets).toEqual(["cat"]);
  });
});

describe("loading saved pets", () => {
  it("drops pet ids it does not know", () => {
    const loaded = normalizeState({
      unlockedPets: ["cat", "jelly", "dog", "unicorn", 7, null],
      activePetId: "dog",
    });

    expect(loaded.unlockedPets).toEqual(["cat", "jelly"]);
    expect(loaded.activePetId).toBeNull();
  });

  it("clears an active pet that is not unlocked", () => {
    const loaded = normalizeState({
      unlockedPets: ["cat"],
      activePetId: "jelly",
    });

    expect(loaded.activePetId).toBeNull();
  });

  it("keeps an active pet that is unlocked", () => {
    const loaded = normalizeState({
      unlockedPets: ["cat", "jelly"],
      activePetId: "jelly",
    });

    expect(loaded.activePetId).toBe("jelly");
  });
});