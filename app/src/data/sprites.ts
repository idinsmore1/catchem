import type { GameMeta, PokemonEntry } from "../types/bundle";

export interface PokemonSpriteUrls {
  primary: string;
  fallback: string;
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
