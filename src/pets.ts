import caterpillarSpriteSheet from "./assets/pets/caterpillar_spritesheet.png";
import caterpillarClickSprite from "./assets/pets/caterpillar_click.png";
import jellySpriteSheet from "./assets/pets/dumbojellywalk.png";
import type { PetDefinition, PetId } from "./types";

/**
 * The catalogue of every pet the player can own.
 *
 * A pet can have a bundled sprite or fall back to its placeholder colour
 * while the art is still being drawn.
 */

export const PET_CATALOG: PetDefinition[] = [
  {
    id: "cat",
    name: "Caterpillar",
    color: "#f4a261",
    sprite: caterpillarSpriteSheet,
    spriteSheet: {
      columns: 3,
      frameCount: 8,
      frameWidth: 90,
      frameHeight: 90,
    },
    clickSprite: caterpillarClickSprite,
    clickSpriteSheet: {
      columns: 3,
      frameCount: 3,
      frameWidth: 1024,
      frameHeight: 768,
    },
    price: 10,
  },

  { id: "jelly",
    name: "Dumbo Jelly",
    color: "#b8c0ff",
    sprite: jellySpriteSheet,
    spriteSheet: {
      columns: 6,
      frameCount: 6,
      frameWidth: 167,
      frameHeight: 175,
    },
    price: 30,
  },

  { id: "fox", name: "Fox", color: "#e07a5f", price: 45 },
  { id: "dragon", name: "Dragon", color: "#cdb4db", price: 70 },
  { id: "owl", name: "Owl", color: "#84b29f", price: 100 },
];

/** Look a pet up by id. */
export const PET_BY_ID: Record<PetId, PetDefinition> = Object.fromEntries(
  PET_CATALOG.map((pet) => [pet.id, pet]),
) as Record<PetId, PetDefinition>;

/** True when the id is a pet we know about. */
export function isPetId(value: unknown): value is PetId {
  return typeof value === "string" && value in PET_BY_ID;
}
