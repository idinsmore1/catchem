import { useEffect, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { PokemonSprite } from "../components/PokemonSprite";
import { TypeBadge } from "../components/TypeBadge";
import {
  formatGrowthRate,
  formatMethodName,
  formatStatName,
  getLocationDisplayName,
  type DerivedDexIndex,
} from "../data/dex";
import { calculateActualStats } from "../data/stats";
import type {
  BaseStats,
  EvolutionStep,
  GameBundle,
  MoveCategory,
  PokemonEntry,
} from "../types/bundle";
import { STARTER_LOCATION_ID, type EncounterRecord, type RunState, type TabKind } from "../types/run";

export interface PokemonViewProps {
  bundle: GameBundle;
  dexIndex: DerivedDexIndex;
  run: RunState;
  pokemonSlug: string;
  onOpenTab: (kind: TabKind, slug: string, label: string) => void;
  onEditPokemonSet?: (locationId: string) => void;
}

type MoveTabKey = "level_up" | "machine" | "tutor" | "egg";

interface DisplayMoveRow {
  key: string;
  moveSlug: string;
  level: number | null;
}

const STAT_ROWS: Array<{ key: keyof Omit<BaseStats, "bst">; label: string }> = [
  { key: "hp", label: "HP" },
  { key: "attack", label: "Attack" },
  { key: "defense", label: "Defense" },
  { key: "sp_atk", label: "Sp. Atk" },
  { key: "sp_def", label: "Sp. Def" },
  { key: "speed", label: "Speed" },
];

const STAT_BAR_MAX = 180;

const CATEGORY_LABELS: Record<MoveCategory, string> = {
  physical: "Physical",
  special: "Special",
  status: "Status",
};

function toTitleCase(slug: string): string {
  return slug
    .split(/[-_\s]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatDexNumber(num: number): string {
  return String(num).padStart(3, "0");
}

function resolvePokemonSlug(
  bundle: GameBundle,
  speciesOrSlug: string,
): string | null {
  if (speciesOrSlug in bundle.pokemon) {
    return speciesOrSlug;
  }
  let fallback: string | null = null;
  for (const [slug, entry] of Object.entries(bundle.pokemon)) {
    if (entry.species_slug === speciesOrSlug) {
      if (entry.is_default_form) {
        return slug;
      }
      if (!fallback) {
        fallback = slug;
      }
    }
  }
  return fallback;
}

function formatSingleEvolutionCondition(
  bundle: GameBundle,
  step: EvolutionStep,
): string {
  const itemName = step.item
    ? (bundle.items[step.item]?.name ?? toTitleCase(step.item))
    : null;

  if (step.trigger === "level-up") {
    if (step.min_level !== null && step.condition_text) {
      return `at Lv. ${step.min_level} (${step.condition_text})`;
    }
    if (step.min_level !== null) {
      return `at Lv. ${step.min_level}`;
    }
    if (step.condition_text) {
      return `on level up (${step.condition_text})`;
    }
    return "on level up";
  }

  if (step.trigger === "use-item") {
    if (itemName && step.condition_text) {
      return `with ${itemName} (${step.condition_text})`;
    }
    if (itemName) {
      return `with ${itemName}`;
    }
    return "with an item";
  }

  if (step.trigger === "trade") {
    if (itemName && step.condition_text) {
      return `when traded holding ${itemName} (${step.condition_text})`;
    }
    if (itemName) {
      return `when traded holding ${itemName}`;
    }
    if (step.condition_text) {
      return `when traded (${step.condition_text})`;
    }
    return "when traded";
  }

  if (step.trigger === "shed") {
    return step.min_level !== null
      ? `at Lv. ${step.min_level} with an empty party slot`
      : "with an empty party slot";
  }

  const parts: string[] = [toTitleCase(step.trigger)];
  if (step.min_level !== null) parts.push(`Lv. ${step.min_level}`);
  if (itemName) parts.push(itemName);
  if (step.condition_text) parts.push(step.condition_text);
  return parts.join(" ");
}

interface GroupedEvolutionTarget {
  targetSlug: string;
  targetName: string;
  conditionSummary: string;
}

function groupEvolutions(
  bundle: GameBundle,
  steps: EvolutionStep[],
): GroupedEvolutionTarget[] {
  const grouped = new Map<
    string,
    { targetName: string; conditions: string[] }
  >();

  for (const step of steps) {
    const targetSlug = resolvePokemonSlug(bundle, step.to_species);
    if (!targetSlug) continue;
    const targetEntry = bundle.pokemon[targetSlug];
    if (!targetEntry) continue;

    const cond = formatSingleEvolutionCondition(bundle, step);
    const existing = grouped.get(targetSlug);
    if (existing) {
      if (!existing.conditions.includes(cond)) {
        existing.conditions.push(cond);
      }
    } else {
      grouped.set(targetSlug, {
        targetName: targetEntry.display_name,
        conditions: [cond],
      });
    }
  }

  return Array.from(grouped.entries()).map(([targetSlug, data]) => ({
    targetSlug,
    targetName: data.targetName,
    conditionSummary: data.conditions.join(" or "),
  }));
}

function findRunEncounterForFamily(
  dexIndex: DerivedDexIndex,
  run: RunState,
  pokemonSlug: string,
): EncounterRecord | null {
  const caught = Object.values(run.encounters).filter(
    (rec): rec is EncounterRecord & { pokemonSlug: string } =>
      rec.outcome === "caught" && Boolean(rec.pokemonSlug),
  );

  const statusPriority: Record<EncounterRecord["status"], number> = {
    party: 0,
    box: 1,
    dead: 2,
  };

  const exactMatches = caught
    .filter((rec) => rec.pokemonSlug === pokemonSlug)
    .sort((a, b) => statusPriority[a.status] - statusPriority[b.status]);
  if (exactMatches.length > 0) {
    return exactMatches[0];
  }

  const targetRoot = dexIndex.familyRootByPokemon[pokemonSlug] ?? pokemonSlug;
  const familyMatches = caught
    .filter((rec) => {
      const recRoot =
        dexIndex.familyRootByPokemon[rec.pokemonSlug] ?? rec.pokemonSlug;
      return recRoot === targetRoot;
    })
    .sort((a, b) => statusPriority[a.status] - statusPriority[b.status]);

  return familyMatches[0] ?? null;
}

function formatRunStatusLabel(status: EncounterRecord["status"]): string {
  if (status === "party") return "in party";
  if (status === "box") return "in box";
  return "dead";
}

function buildMoveRows(
  pokemon: PokemonEntry,
  tab: MoveTabKey,
): DisplayMoveRow[] {
  if (tab === "level_up") {
    return [...pokemon.learnset.level_up]
      .sort(
        (a, b) => a.level - b.level || a.move.localeCompare(b.move),
      )
      .map((entry, idx) => ({
        key: `lvl-${entry.level}-${entry.move}-${idx}`,
        moveSlug: entry.move,
        level: entry.level,
      }));
  }

  const rawList =
    tab === "machine"
      ? pokemon.learnset.machine
      : tab === "tutor"
        ? pokemon.learnset.tutor
        : pokemon.learnset.egg;

  const seen = new Set<string>();
  const rows: DisplayMoveRow[] = [];
  for (const moveSlug of rawList) {
    if (seen.has(moveSlug)) continue;
    seen.add(moveSlug);
    rows.push({
      key: `${tab}-${moveSlug}`,
      moveSlug,
      level: null,
    });
  }
  return rows;
}

/**
 * Detailed Pokédex + live Nuzlocke run context view for a single Pokémon or form.
 */
export function PokemonView({
  bundle,
  dexIndex,
  run,
  pokemonSlug,
  onOpenTab,
  onEditPokemonSet,
}: PokemonViewProps): ReactElement {
  const pokemon = bundle.pokemon[pokemonSlug];

  const [activeMoveTab, setActiveMoveTab] = useState<MoveTabKey>("level_up");
  const [selectedMoveKey, setSelectedMoveKey] = useState<string | null>(null);

  const moveCounts = useMemo(() => {
    if (!pokemon) {
      return { level_up: 0, machine: 0, tutor: 0, egg: 0 };
    }
    return {
      level_up: pokemon.learnset.level_up.length,
      machine: pokemon.learnset.machine.length,
      tutor: pokemon.learnset.tutor.length,
      egg: pokemon.learnset.egg.length,
    };
  }, [pokemon]);

  useEffect(() => {
    if (!pokemon) return;
    if (pokemon.learnset.level_up.length > 0) {
      setActiveMoveTab("level_up");
    } else if (pokemon.learnset.machine.length > 0) {
      setActiveMoveTab("machine");
    } else if (pokemon.learnset.tutor.length > 0) {
      setActiveMoveTab("tutor");
    } else if (pokemon.learnset.egg.length > 0) {
      setActiveMoveTab("egg");
    } else {
      setActiveMoveTab("level_up");
    }
    setSelectedMoveKey(null);
  }, [pokemonSlug, pokemon]);

  const activeMoveRows = useMemo(() => {
    if (!pokemon) return [];
    return buildMoveRows(pokemon, activeMoveTab);
  }, [pokemon, activeMoveTab]);

  useEffect(() => {
    if (activeMoveRows.length === 0) {
      setSelectedMoveKey(null);
      return;
    }
    setSelectedMoveKey((prev) => {
      if (prev && activeMoveRows.some((row) => row.key === prev)) {
        return prev;
      }
      return activeMoveRows[0].key;
    });
  }, [activeMoveRows]);

  const formSlugs = useMemo(() => {
    if (!pokemon || pokemon.other_forms.length === 0) return [];
    const allSlugs = Array.from(new Set([pokemonSlug, ...pokemon.other_forms])).filter(
      (slug) => slug in bundle.pokemon,
    );
    return allSlugs.sort((a, b) => {
      const entryA = bundle.pokemon[a];
      const entryB = bundle.pokemon[b];
      if (entryA.is_default_form !== entryB.is_default_form) {
        return entryA.is_default_form ? -1 : 1;
      }
      return entryA.id - entryB.id || entryA.display_name.localeCompare(entryB.display_name);
    });
  }, [bundle.pokemon, pokemon, pokemonSlug]);

  const runEncounter = useMemo(
    () => (pokemon ? findRunEncounterForFamily(dexIndex, run, pokemonSlug) : null),
    [dexIndex, pokemon, pokemonSlug, run],
  );

  const locations = dexIndex.pokemonLocations[pokemonSlug] ?? [];

  if (!pokemon) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-xs">
        Pokémon <span className="font-semibold text-slate-900">{pokemonSlug}</span>{" "}
        was not found in {bundle.meta.name}.
      </div>
    );
  }

  const renderPokemonLink = (slug: string, label: string, keyPrefix = ""): ReactNode => (
    <button
      key={`${keyPrefix}${slug}`}
      type="button"
      onClick={() => onOpenTab("pokemon", slug, label)}
      className="font-medium text-indigo-700 hover:text-indigo-900 hover:underline cursor-pointer"
    >
      {label}
    </button>
  );

  const renderEvolutionSummary = (): ReactNode => {
    const preEvo = dexIndex.preEvolutionByPokemon[pokemonSlug] ?? null;
    const directTargets = groupEvolutions(bundle, pokemon.evolutions);

    const parts: ReactNode[] = [];

    if (preEvo) {
      const fromEntry = bundle.pokemon[preEvo.fromSlug];
      if (fromEntry) {
        const cond = formatSingleEvolutionCondition(bundle, preEvo.step);
        parts.push(
          <span key="pre-evo">
            Evolves from{" "}
            {renderPokemonLink(preEvo.fromSlug, fromEntry.display_name, "pre-")}
            {" "}
            {cond}.
          </span>,
        );
      }
    }

    if (directTargets.length === 1) {
      const first = directTargets[0];
      const nextEntry = bundle.pokemon[first.targetSlug];
      const secondTargets = nextEntry
        ? groupEvolutions(bundle, nextEntry.evolutions)
        : [];

      if (secondTargets.length === 1 && !preEvo) {
        const second = secondTargets[0];
        parts.push(
          <span key="next-chain">
            Evolves into{" "}
            {renderPokemonLink(first.targetSlug, first.targetName, "evo1-")}
            {" "}
            {first.conditionSummary}, then{" "}
            {renderPokemonLink(second.targetSlug, second.targetName, "evo2-")}
            {" "}
            {second.conditionSummary}.
          </span>,
        );
      } else {
        parts.push(
          <span key="next-single">
            Evolves into{" "}
            {renderPokemonLink(first.targetSlug, first.targetName, "evo-")}
            {" "}
            {first.conditionSummary}.
          </span>,
        );
      }
    } else if (directTargets.length > 1) {
      parts.push(
        <span key="next-branch">
          Evolves into{" "}
          {directTargets.map((target, idx) => (
            <span key={target.targetSlug}>
              {idx > 0 && (idx === directTargets.length - 1 ? ", or " : ", ")}
              {renderPokemonLink(target.targetSlug, target.targetName, "branch-")}
              {" "}
              <span className="text-slate-500">({target.conditionSummary})</span>
            </span>
          ))}
          .
        </span>,
      );
    }

    if (parts.length === 0) {
      return <p className="mt-2 text-sm text-slate-500">Does not evolve.</p>;
    }

    return (
      <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm text-slate-600">
        {parts}
      </p>
    );
  };

  const dexNumberLine =
    pokemon.regional_dex !== null
      ? `${toTitleCase(bundle.meta.region)} #${formatDexNumber(pokemon.regional_dex)}, National #${formatDexNumber(pokemon.species_id)}`
      : `National #${formatDexNumber(pokemon.species_id)}`;

  const evEntries = Object.entries(pokemon.ev_yield).filter(([, value]) => value > 0);
  const evYieldText =
    evEntries.length > 0
      ? evEntries
          .map(([stat, value]) => `${value} ${formatStatName(stat)}`)
          .join(", ")
      : "None";

  const selectedRow =
    activeMoveRows.find((row) => row.key === selectedMoveKey) ??
    activeMoveRows[0] ??
    null;
  const selectedMove = selectedRow
    ? bundle.moves[selectedRow.moveSlug]
    : undefined;

  const moveTabConfig: Array<{
    key: MoveTabKey;
    label: string;
    count: number;
  }> = [
    { key: "level_up", label: "Level up", count: moveCounts.level_up },
    { key: "machine", label: "TM and HM", count: moveCounts.machine },
    { key: "tutor", label: "Tutor", count: moveCounts.tutor },
    { key: "egg", label: "Egg", count: moveCounts.egg },
  ];

  const learnMethodText = (row: DisplayMoveRow): string => {
    if (activeMoveTab === "level_up" && row.level !== null) {
      return `Lv. ${row.level}`;
    }
    if (activeMoveTab === "machine") return "TM / HM";
    if (activeMoveTab === "tutor") return "Move Tutor";
    return "Egg Move";
  };

  return (
    <div className="flex flex-col gap-4">
      {/* 1. Top Hero Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start min-w-0 flex-1">
            <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl border border-indigo-200/70 bg-indigo-50/70">
              <PokemonSprite meta={bundle.meta} pokemon={pokemon} size={80} />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h1 className="text-3xl font-bold tracking-tight text-slate-900">
                  {pokemon.display_name}
                </h1>
                <span className="text-sm text-slate-500">{dexNumberLine}</span>
              </div>

              {/* Types & Abilities */}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  {pokemon.types.map((typeSlug) => (
                    <TypeBadge
                      key={typeSlug}
                      type={typeSlug}
                      onClick={() =>
                        onOpenTab("type", typeSlug, toTitleCase(typeSlug))
                      }
                    />
                  ))}
                </div>

                {pokemon.abilities.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-1.5 text-sm text-slate-600 sm:ml-1">
                    <span className="text-slate-500">
                      {pokemon.abilities.length > 1 ? "Abilities:" : "Ability:"}
                    </span>
                    {pokemon.abilities.map((abilitySlug, idx) => {
                      const abilityName =
                        bundle.abilities[abilitySlug]?.name ??
                        toTitleCase(abilitySlug);
                      return (
                        <span key={abilitySlug} className="inline-flex items-center">
                          {idx > 0 && <span className="mr-1.5 text-slate-400">/</span>}
                          <button
                            type="button"
                            onClick={() =>
                              onOpenTab("ability", abilitySlug, abilityName)
                            }
                            className="font-medium text-indigo-700 hover:text-indigo-900 hover:underline cursor-pointer"
                          >
                            {abilityName}
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Alternate Forms */}
              {formSlugs.length > 1 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-500 mr-1">
                    Forms:
                  </span>
                  {formSlugs.map((formSlug) => {
                    const formEntry = bundle.pokemon[formSlug];
                    const isCurrent = formSlug === pokemonSlug;
                    const pillLabel = formEntry.form_name ?? formEntry.display_name;
                    return (
                      <button
                        key={formSlug}
                        type="button"
                        onClick={() =>
                          onOpenTab("pokemon", formSlug, formEntry.display_name)
                        }
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition cursor-pointer ${
                          isCurrent
                            ? "border-indigo-600 bg-indigo-600 text-white"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700"
                        }`}
                      >
                        {pillLabel}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Evolution Summary */}
              {renderEvolutionSummary()}
            </div>
          </div>

          {/* Right: In your run status card */}
          <div className="w-full shrink-0 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 lg:w-64">
            <div className="text-xs font-medium text-slate-500">In your run</div>
            {runEncounter && runEncounter.pokemonSlug ? (
              (() => {
                const caughtEntry = bundle.pokemon[runEncounter.pokemonSlug];
                const caughtSpeciesName =
                  caughtEntry?.display_name ?? toTitleCase(runEncounter.pokemonSlug);
                const isSameForm = runEncounter.pokemonSlug === pokemonSlug;
                const displayLabel = runEncounter.nickname
                  ? isSameForm
                    ? runEncounter.nickname
                    : `${runEncounter.nickname} (${caughtSpeciesName})`
                  : caughtSpeciesName;
                const levelPart =
                  runEncounter.level !== null ? `, Lv. ${runEncounter.level}` : "";
                const statusPart = formatRunStatusLabel(runEncounter.status);
  const isStarter =
                  runEncounter.locationId === STARTER_LOCATION_ID ||
                  runEncounter.locationId === "starter";
                const caughtLocationName = getLocationDisplayName(
                  bundle,
                  run,
                  runEncounter.locationId,
                );

                const caughtAbility = runEncounter.ability
                  ? (bundle.abilities[runEncounter.ability]?.name ??
                    toTitleCase(runEncounter.ability))
                  : null;
                const caughtNature = runEncounter.nature
                  ? (bundle.natures[runEncounter.nature]?.name ??
                    toTitleCase(runEncounter.nature))
                  : null;
                const caughtItem = runEncounter.heldItem
                  ? (bundle.items[runEncounter.heldItem]?.name ??
                    toTitleCase(runEncounter.heldItem))
                  : null;
                const caughtMoves = (runEncounter.moves ?? []).filter(Boolean);
                const computedStats =
                  caughtEntry && runEncounter.level !== null
                    ? calculateActualStats(
                        caughtEntry.base_stats,
                        runEncounter.level,
                        runEncounter.nature
                          ? bundle.natures[runEncounter.nature]
                          : undefined,
                        runEncounter.ivs,
                        runEncounter.evs,
                      )
                    : null;

                return (
                  <div className="mt-1 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p
                          className={`text-sm font-semibold ${
                            runEncounter.status === "dead"
                              ? "text-red-700"
                              : "text-slate-900"
                          }`}
                        >
                          {displayLabel}
                          {levelPart}, {statusPart}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {isStarter ? (
                            "Starter Pokémon"
                          ) : runEncounter.locationId in bundle.locations ? (
                            <>
                              Caught on{" "}
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenTab(
                                    "location",
                                    runEncounter.locationId,
                                    caughtLocationName,
                                  )
                                }
                                className="font-medium text-indigo-700 hover:text-indigo-900 hover:underline cursor-pointer"
                              >
                                {caughtLocationName}
                              </button>
                            </>
                          ) : (
                            <>
                              Met at{" "}
                              <span className="font-medium text-slate-700">
                                {caughtLocationName}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                      {onEditPokemonSet && (
                        <button
                          type="button"
                          onClick={() => onEditPokemonSet(runEncounter.locationId)}
                          className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-indigo-700 transition hover:border-indigo-300 hover:bg-indigo-50 cursor-pointer"
                        >
                          Edit set
                        </button>
                      )}
                    </div>

                    {(caughtAbility || caughtNature || caughtItem) && (
                      <div className="flex flex-wrap gap-1 text-[11px] text-slate-600">
                        {caughtNature && (
                          <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 font-medium">
                            {caughtNature}
                          </span>
                        )}
                        {caughtAbility && (
                          <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 font-medium">
                            {caughtAbility}
                          </span>
                        )}
                        {caughtItem && (
                          <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 font-medium">
                            @ {caughtItem}
                          </span>
                        )}
                      </div>
                    )}

                    {caughtMoves.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {caughtMoves.map((moveSlug, idx) => {
                          const m = bundle.moves[moveSlug];
                          const mName = m?.name ?? toTitleCase(moveSlug);
                          return (
                            <button
                              key={`${moveSlug}-${idx}`}
                              type="button"
                              onClick={() => onOpenTab("move", moveSlug, mName)}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-800 hover:border-indigo-300 hover:text-indigo-700 cursor-pointer"
                            >
                              {m && <TypeBadge type={m.type} size="xs" />}
                              <span>{mName}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {computedStats && (
                      <div className="grid grid-cols-6 gap-1 rounded-md border border-slate-200/80 bg-white px-2 py-1 text-center text-[10px] tabular-nums">
                        <div>
                          <div className="text-slate-400">HP</div>
                          <div className="font-semibold text-slate-800">{computedStats.hp}</div>
                        </div>
                        <div>
                          <div className="text-slate-400">Atk</div>
                          <div className="font-semibold text-slate-800">{computedStats.attack}</div>
                        </div>
                        <div>
                          <div className="text-slate-400">Def</div>
                          <div className="font-semibold text-slate-800">{computedStats.defense}</div>
                        </div>
                        <div>
                          <div className="text-slate-400">SpA</div>
                          <div className="font-semibold text-slate-800">{computedStats.sp_atk}</div>
                        </div>
                        <div>
                          <div className="text-slate-400">SpD</div>
                          <div className="font-semibold text-slate-800">{computedStats.sp_def}</div>
                        </div>
                        <div>
                          <div className="text-slate-400">Spe</div>
                          <div className="font-semibold text-slate-800">{computedStats.speed}</div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <p className="mt-1.5 text-sm text-slate-500">
                Not caught in this run yet.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* 2. Middle Two-Column Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Base stats card */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Base stats</h2>
            <div className="mt-3.5 space-y-2.5">
              {STAT_ROWS.map(({ key, label }) => {
                const value = pokemon.base_stats[key];
                const pct = Math.min(100, Math.max(2, (value / STAT_BAR_MAX) * 100));
                const barColor =
                  value < 30
                    ? "bg-red-500"
                    : value < 60
                      ? "bg-orange-500"
                      : value < 90
                        ? "bg-amber-400"
                        : value < 120
                          ? "bg-lime-500"
                          : value < 150
                            ? "bg-emerald-500"
                            : "bg-cyan-500";
                return (
                  <div key={key} className="flex items-center gap-3">
                    <span className="w-16 shrink-0 text-sm text-slate-600">
                      {label}
                    </span>
                    <span className="w-9 shrink-0 text-right text-sm font-semibold tabular-nums text-slate-900">
                      {value}
                    </span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}

              <div className="flex items-center gap-3 pt-1">
                <span className="w-16 shrink-0 text-sm text-slate-500">Total</span>
                <span className="w-9 shrink-0 text-right text-sm font-semibold tabular-nums text-slate-900">
                  {pokemon.base_stats.bst}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-4 border-t border-slate-100 pt-3.5">
            <div>
              <div className="text-xs text-slate-500">EV yield</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900">
                {evYieldText}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Catch rate</div>
              <div className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
                {pokemon.capture_rate}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Growth</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900">
                {formatGrowthRate(pokemon.growth_rate)}
              </div>
            </div>
          </div>
        </section>

        {/* Where to find it card */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            Where to find it
          </h2>

          {locations.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              Not found in the wild (evolution, starter, gift, or special encounter).
            </p>
          ) : (
            <div className="mt-3 max-h-72 overflow-y-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="pb-2 pr-3 font-medium">Location</th>
                    <th className="pb-2 pr-3 font-medium">Method</th>
                    <th className="pb-2 font-medium">Your run</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {locations.map((loc) => {
                    const record = run.encounters[loc.locationId];
                    let statusNode: ReactNode;

                    if (!record) {
                      statusNode = (
                        <span className="font-semibold text-slate-900">
                          Encounter still open
                        </span>
                      );
                    } else if (record.outcome === "caught" && record.pokemonSlug) {
                      const caughtName =
                        bundle.pokemon[record.pokemonSlug]?.display_name ??
                        toTitleCase(record.pokemonSlug);
                      const nickPart = record.nickname
                        ? ` (${record.nickname})`
                        : "";
                      if (record.status === "dead") {
                        statusNode = (
                          <span className="font-medium text-red-600">
                            Caught {caughtName}
                            {nickPart}, dead
                          </span>
                        );
                      } else {
                        statusNode = (
                          <span className="text-slate-700">
                            Caught {caughtName}
                            {nickPart}
                          </span>
                        );
                      }
                    } else if (record.outcome === "missed") {
                      statusNode = (
                        <span className="text-slate-500">Missed encounter</span>
                      );
                    } else {
                      statusNode = (
                        <span className="text-slate-500">Skipped</span>
                      );
                    }

                    return (
                      <tr key={loc.locationId}>
                        <td className="py-2.5 pr-3">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenTab("location", loc.locationId, loc.locationName)
                            }
                            className="text-left font-medium text-indigo-700 hover:text-indigo-900 hover:underline cursor-pointer"
                          >
                            {loc.locationName}
                          </button>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">
                          {loc.methods.map(formatMethodName).join(", ")}
                        </td>
                        <td className="py-2.5">{statusNode}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* 3. Moves card (full width) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Moves</h2>

          <div className="flex flex-wrap items-center gap-1.5">
            {moveTabConfig.map((tab) => {
              const isActive = activeMoveTab === tab.key;
              const isEmpty = tab.count === 0;
              return (
                <button
                  key={tab.key}
                  type="button"
                  disabled={isEmpty}
                  onClick={() => setActiveMoveTab(tab.key)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? "border-slate-900 bg-slate-900 text-white"
                      : isEmpty
                        ? "border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                  }`}
                >
                  {tab.label}{" "}
                  <span
                    className={
                      isActive ? "text-slate-300" : "text-slate-400"
                    }
                  >
                    ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {activeMoveRows.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            No moves in this learnset category for {bundle.meta.name}.
          </p>
        ) : (
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
            {/* Left (2 cols): Scrollable moves table */}
            <div className="lg:col-span-2 max-h-[460px] overflow-y-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10 bg-white border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    {activeMoveTab === "level_up" && (
                      <th className="px-3 py-2.5 font-medium w-12">Lv.</th>
                    )}
                    <th className="px-3 py-2.5 font-medium">Move</th>
                    <th className="px-3 py-2.5 font-medium">Type</th>
                    <th className="px-3 py-2.5 font-medium">Category</th>
                    <th className="px-3 py-2.5 text-left font-medium">Power</th>
                    <th className="px-3 py-2.5 text-left font-medium">Acc.</th>
                    <th className="px-3 py-2.5 text-right font-medium">PP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeMoveRows.map((row) => {
                    const move = bundle.moves[row.moveSlug];
                    const moveName = move?.name ?? toTitleCase(row.moveSlug);
                    const isSelected = selectedRow?.key === row.key;

                    return (
                      <tr
                        key={row.key}
                        onClick={() => setSelectedMoveKey(row.key)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-indigo-50/90"
                            : "hover:bg-slate-50"
                        }`}
                      >
                        {activeMoveTab === "level_up" && (
                          <td className="px-3 py-2.5 tabular-nums text-slate-600">
                            {row.level}
                          </td>
                        )}
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedMoveKey(row.key);
                              onOpenTab("move", row.moveSlug, moveName);
                            }}
                            className="text-left font-semibold text-slate-900 hover:text-indigo-700 hover:underline cursor-pointer"
                          >
                            {moveName}
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          {move ? (
                            <TypeBadge type={move.type} size="xs" />
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">
                          {move ? CATEGORY_LABELS[move.category] : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-left tabular-nums text-slate-800">
                          {move?.power ?? "—"}
                        </td>
                        <td className="px-3 py-2.5 text-left tabular-nums text-slate-800">
                          {move?.accuracy ?? "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-800">
                          {move?.pp ?? "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Right (1 col): Sticky Move Detail card */}
            <div className="lg:col-span-1 lg:sticky lg:top-4">
              {selectedRow && selectedMove ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900">
                      {selectedMove.name}
                    </h3>
                    <TypeBadge
                      type={selectedMove.type}
                      onClick={() =>
                        onOpenTab(
                          "type",
                          selectedMove.type,
                          toTitleCase(selectedMove.type),
                        )
                      }
                    />
                  </div>

                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {selectedMove.short_effect || "No description available."}
                  </p>

                  <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-200/80 pt-3.5">
                    <div>
                      <div className="text-xs text-slate-500">Category</div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900">
                        {CATEGORY_LABELS[selectedMove.category]}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Power</div>
                      <div className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
                        {selectedMove.power ?? "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Accuracy</div>
                      <div className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
                        {selectedMove.accuracy ?? "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">PP</div>
                      <div className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
                        {selectedMove.pp}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Priority</div>
                      <div className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
                        {selectedMove.priority > 0
                          ? `+${selectedMove.priority}`
                          : selectedMove.priority}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">
                        {pokemon.display_name} learns it
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900">
                        {learnMethodText(selectedRow)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 border-t border-slate-200/80 pt-3">
                    <p className="text-xs text-slate-500">
                      Values shown are for {bundle.meta.name}.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenTab(
                          "move",
                          selectedRow.moveSlug,
                          selectedMove.name,
                        )
                      }
                      className="mt-2 inline-flex items-center text-sm font-medium text-indigo-700 hover:text-indigo-900 hover:underline cursor-pointer"
                    >
                      View all learners →
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-sm text-slate-500">
                  Select a move from the table to inspect its details.
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
