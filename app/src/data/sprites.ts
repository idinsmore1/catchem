import type { GameMeta, PokemonEntry, TrainerEntry } from "../types/bundle";

export interface PokemonSpriteUrls {
  primary: string;
  fallback: string;
}

const SHOWDOWN_TRAINER_BASE =
  "https://play.pokemonshowdown.com/sprites/trainers";

const TRAINER_SPRITE_CLASSES = new Set([
  "Leader",
  "Gym Leader",
  "Elite Four",
  "Champion",
]);

const TRAINER_SPRITE_ALIASES: Record<string, string> = {
  wake: "crasherwake",
  surge: "ltsurge",
  blaine: "blaine",
  blue: "blue",
  red: "red",
  lance: "lance",
  steven: "steven",
  wallace: "wallace",
  cynthia: "cynthia",
  alder: "alder",
  iris: "iris",
  diantha: "diantha",
};

const GEN4_VARIANT_SLUGS = new Set(["cynthia", "lance", "clair", "blue", "red"]);

function normalizeTrainerSpriteSlug(rawName: string): string {
  const cleaned = rawName
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  return TRAINER_SPRITE_ALIASES[cleaned] ?? cleaned;
}

/**
 * Resolve Pokémon Showdown trainer portrait URLs for Gym Leaders, Elite Four,
 * Champions, and major bosses. Returns null for generic route trainers.
 */
export function getTrainerSpriteUrls(
  meta: Pick<GameMeta, "generation">,
  trainer: Pick<TrainerEntry, "name" | "trainer_class" | "is_boss" | "badge_number">,
): PokemonSpriteUrls | null {
  const isFeatured =
    trainer.is_boss ||
    trainer.badge_number !== null ||
    TRAINER_SPRITE_CLASSES.has(trainer.trainer_class);

  if (!isFeatured) {
    return null;
  }

  const slug = normalizeTrainerSpriteSlug(trainer.name);
  if (!slug) {
    return null;
  }

  const fallback = `${SHOWDOWN_TRAINER_BASE}/${slug}.png`;
  const primary =
    meta.generation === 4 && GEN4_VARIANT_SLUGS.has(slug)
      ? `${SHOWDOWN_TRAINER_BASE}/${slug}-gen4.png`
      : fallback;

  return { primary, fallback };
}

function applyTemplate(
  template: string,
  pokemon: Pick<PokemonEntry, "id" | "species_slug">,
): string {
  return template
    .replaceAll("{id}", String(pokemon.id))
    .replaceAll("{slug}", pokemon.species_slug);
}

/**
 * Resolve generation-matched primary and fallback sprite URLs for a Pokémon form.
 */
export function getPokemonSpriteUrls(
  meta: GameMeta,
  pokemon: Pick<PokemonEntry, "id" | "species_slug">,
): PokemonSpriteUrls {
  return {
    primary: applyTemplate(meta.sprite_url_template, pokemon),
    fallback: applyTemplate(meta.sprite_fallback_url_template, pokemon),
  };
}

/**
 * Resolve small PC box / party menu icon URLs (Gen 7 primary, Gen 8 fallback).
 */
export function getPokemonBoxIconUrls(
  pokemon: Pick<PokemonEntry, "id">,
): PokemonSpriteUrls {
  return {
    primary: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-vii/icons/${pokemon.id}.png`,
    fallback: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-viii/icons/${pokemon.id}.png`,
  };
}
