import { describe, expect, it } from "vitest";
import {
  buildAggregatedWildRows,
  buildLocationFilterOptions,
  formatConditionBadge,
  getLocationMethodInfo,
  matchesLocationFilter,
} from "./encounters";
import type { GameBundle, LocationEntry } from "../types/bundle";

const mockPokemonMap = {
  bidoof: { display_name: "Bidoof" },
  growlithe: { display_name: "Growlithe" },
  sentret: { display_name: "Sentret" },
  magikarp: { display_name: "Magikarp" },
  gyarados: { display_name: "Gyarados" },
  kricketot: { display_name: "Kricketot" },
} as unknown as GameBundle["pokemon"];

describe("formatConditionBadge", () => {
  it("hides radar-off, swarm-no, and slot2-none", () => {
    expect(formatConditionBadge("radar-off")).toBeNull();
    expect(formatConditionBadge("swarm-no")).toBeNull();
    expect(formatConditionBadge("slot2-none")).toBeNull();
  });

  it("formats time, radar, swarm, and GBA slot conditions cleanly", () => {
    expect(formatConditionBadge("time-morning")?.label).toBe("Morning");
    expect(formatConditionBadge("time-day")?.label).toBe("Day");
    expect(formatConditionBadge("time-night")?.label).toBe("Night");
    expect(formatConditionBadge("radar-on")?.label).toBe("Poké Radar");
    expect(formatConditionBadge("swarm-yes")?.label).toBe("Swarm");
    expect(formatConditionBadge("slot2-firered")?.label).toBe(
      "GBA Slot: FireRed",
    );
    expect(formatConditionBadge("slot2-leafgreen")?.label).toBe(
      "GBA Slot: LeafGreen",
    );
    expect(formatConditionBadge("slot2-emerald")?.label).toBe(
      "GBA Slot: Emerald",
    );
  });
});

describe("getLocationMethodInfo", () => {
  it("collapses old/good/super rods into Fishing with rod annotation", () => {
    const oldRod = getLocationMethodInfo("old-rod");
    const goodRod = getLocationMethodInfo("good-rod");
    const superRod = getLocationMethodInfo("super-rod");

    expect(oldRod.groupKey).toBe("fishing");
    expect(oldRod.label).toBe("Fishing");
    expect(oldRod.annotation).toBe("Old Rod");

    expect(goodRod.label).toBe("Fishing");
    expect(goodRod.annotation).toBe("Good Rod");

    expect(superRod.label).toBe("Fishing");
    expect(superRod.annotation).toBe("Super Rod");
  });
});

describe("buildAggregatedWildRows", () => {
  const sampleLocation: LocationEntry = {
    name: "Route 202",
    story_order: 2,
    is_encounter_area: true,
    nearby: [],
    trainer_ids: [],
    encounters: {
      grass: [
        { pokemon_id: "bidoof", min_level: 3, max_level: 3, rate: 20, conditions: ["swarm-no"] },
        { pokemon_id: "bidoof", min_level: 2, max_level: 3, rate: 11, conditions: ["radar-off"] },
        { pokemon_id: "bidoof", min_level: 4, max_level: 4, rate: 5, conditions: [] },
        { pokemon_id: "bidoof", min_level: 2, max_level: 2, rate: 4, conditions: ["slot2-none"] },
        // Redundant fallback slot2 rows identical to slot2-none
        { pokemon_id: "bidoof", min_level: 2, max_level: 2, rate: 4, conditions: ["slot2-ruby"] },
        { pokemon_id: "bidoof", min_level: 2, max_level: 2, rate: 4, conditions: ["slot2-emerald"] },
        // True GBA slot exclusive
        { pokemon_id: "growlithe", min_level: 2, max_level: 2, rate: 8, conditions: ["slot2-firered"] },
        { pokemon_id: "sentret", min_level: 2, max_level: 4, rate: 22, conditions: ["radar-on"] },
        { pokemon_id: "kricketot", min_level: 3, max_level: 3, rate: 10, conditions: ["time-morning"] },
      ],
      "old-rod": [
        { pokemon_id: "magikarp", min_level: 3, max_level: 15, rate: 100, conditions: [] },
      ],
      "super-rod": [
        { pokemon_id: "gyarados", min_level: 30, max_level: 55, rate: 55, conditions: [] },
      ],
    },
  };

  it("merges hidden default conditions into base rate and omits redundant slot2 fallbacks", () => {
    const rows = buildAggregatedWildRows(sampleLocation, mockPokemonMap);

    const bidoofRows = rows.filter((r) => r.pokemonId === "bidoof");
    expect(bidoofRows).toHaveLength(1);
    expect(bidoofRows[0].rate).toBe(40);
    expect(bidoofRows[0].minLevel).toBe(2);
    expect(bidoofRows[0].maxLevel).toBe(4);
    expect(bidoofRows[0].conditions).toEqual([]);

    const growlithe = rows.find((r) => r.pokemonId === "growlithe");
    expect(growlithe?.conditions.map((c) => c.label)).toEqual([
      "GBA Slot: FireRed",
    ]);

    const sentret = rows.find((r) => r.pokemonId === "sentret");
    expect(sentret?.conditions.map((c) => c.label)).toEqual(["Poké Radar"]);
  });

  it("flattens all methods into long format and supports fishing group filtering", () => {
    const rows = buildAggregatedWildRows(sampleLocation, mockPokemonMap);
    const options = buildLocationFilterOptions(rows);

    expect(options.map((o) => o.label)).toEqual([
      "Grass",
      "Fishing (All)",
      "Fishing — Old Rod",
      "Fishing — Super Rod",
    ]);

    const allFishing = rows.filter((r) =>
      matchesLocationFilter(r, "group:fishing"),
    );
    expect(allFishing).toHaveLength(2);
    expect(allFishing.map((r) => r.locationInfo.annotation)).toEqual([
      "Old Rod",
      "Super Rod",
    ]);

    const oldRodOnly = rows.filter((r) =>
      matchesLocationFilter(r, "method:old-rod"),
    );
    expect(oldRodOnly).toHaveLength(1);
    expect(oldRodOnly[0].pokemonId).toBe("magikarp");
  });
});
