import { Fragment, useEffect, useMemo, useState, type ReactElement } from "react";
import { Calculator, Check, Pencil } from "lucide-react";
import {
  filterTrainersForStarter,
  findDupeEncounter,
  formatMethodName,
  formatTrainerDisplayName,
  getLocationEncounterAreas,
  type DerivedDexIndex,
} from "../data/dex";
import type { GameBundle, NearbyLocation } from "../types/bundle";
import type { RunState, TabKind } from "../types/run";

export interface LocationViewProps {
  bundle: GameBundle;
  dexIndex: DerivedDexIndex;
  run: RunState;
  locationId: string;
  onOpenTab: (kind: TabKind, slug: string, label: string) => void;
  onOpenEncounterModal: (locationId: string) => void;
  onToggleTrainerBeaten: (trainerId: string, beaten: boolean) => void;
  onOpenCalcForRoute?: (
    locationName: string,
    trainerIds: string[],
    startTrainerId?: string,
  ) => void;
}

interface AggregatedWildSlot {
  key: string;
  pokemonId: string;
  displayName: string;
  minLevel: number;
  maxLevel: number;
  rate: number;
  conditions: string[];
}

const CONDITION_LABELS: Record<string, string> = {
  "time-morning": "Morning",
  "time-day": "Day",
  "time-night": "Night",
  "radar-on": "Poké Radar",
  "swarm-yes": "Swarm",
  "slot2-ruby": "Dual-Slot (Ruby)",
  "slot2-sapphire": "Dual-Slot (Sapphire)",
  "slot2-emerald": "Dual-Slot (Emerald)",
  "slot2-firered": "Dual-Slot (FireRed)",
  "slot2-leafgreen": "Dual-Slot (LeafGreen)",
};

function formatCondition(condition: string): string {
  const mapped = CONDITION_LABELS[condition];
  if (mapped) {
    return mapped;
  }
  return condition
    .split(/[-_]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatLevelRange(minLevel: number, maxLevel: number): string {
  if (minLevel === maxLevel) {
    return `Lv. ${minLevel}`;
  }
  return `Lv. ${minLevel}–${maxLevel}`;
}

function formatRate(rate: number): string {
  const rounded = Math.round(rate * 10) / 10;
  return `${rounded}%`;
}

/**
 * Location detail tab: connected routes, user encounter status card,
 * wild Pokémon encounter table with dupes-clause annotations, and trainers.
 */
export function LocationView({
  bundle,
  dexIndex,
  run,
  locationId,
  onOpenTab,
  onOpenEncounterModal,
  onToggleTrainerBeaten,
  onOpenCalcForRoute,
}: LocationViewProps): ReactElement {
  const location = bundle.locations[locationId];

  const areas = useMemo(
    () => (location ? getLocationEncounterAreas(location) : []),
    [location],
  );

  const [selectedAreaId, setSelectedAreaId] = useState<string>(
    areas[0]?.id ?? "",
  );

  useEffect(() => {
    if (areas.length === 0) {
      setSelectedAreaId("");
      return;
    }
    if (!areas.some((area) => area.id === selectedAreaId)) {
      setSelectedAreaId(areas[0].id);
    }
  }, [locationId, areas, selectedAreaId]);

  const activeArea =
    areas.find((area) => area.id === selectedAreaId) ?? areas[0] ?? null;

  const methods = useMemo(() => {
    if (!activeArea) return [];
    const METHOD_ORDER = [
      "grass",
      "walk",
      "dark-grass",
      "cave",
      "surf",
      "old-rod",
      "good-rod",
      "super-rod",
      "rock-smash",
      "headbutt",
      "gift",
    ];
    const keys = Object.keys(activeArea.encounters);
    return keys.sort((a, b) => {
      const idxA = METHOD_ORDER.indexOf(a);
      const idxB = METHOD_ORDER.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [activeArea]);

  const [selectedMethod, setSelectedMethod] = useState<string>(methods[0] ?? "");

  useEffect(() => {
    if (methods.length === 0) {
      setSelectedMethod("");
      return;
    }
    if (!methods.includes(selectedMethod)) {
      setSelectedMethod(methods[0]);
    }
  }, [locationId, activeArea?.id, methods, selectedMethod]);

  const activeMethod = methods.includes(selectedMethod)
    ? selectedMethod
    : (methods[0] ?? "");

  const aggregatedWildRows = useMemo<AggregatedWildSlot[]>(() => {
    if (!activeArea || !activeMethod) {
      return [];
    }
    const rawEntries = activeArea.encounters[activeMethod] ?? [];
    const grouped = new Map<string, AggregatedWildSlot>();

    for (const entry of rawEntries) {
      const normalizedConditions = [...entry.conditions].sort();
      const groupKey = `${entry.pokemon_id}|${normalizedConditions.join(",")}`;
      const existing = grouped.get(groupKey);
      const displayName =
        bundle.pokemon[entry.pokemon_id]?.display_name ?? entry.pokemon_id;

      if (existing) {
        existing.minLevel = Math.min(existing.minLevel, entry.min_level);
        existing.maxLevel = Math.max(existing.maxLevel, entry.max_level);
        existing.rate += entry.rate;
      } else {
        grouped.set(groupKey, {
          key: groupKey,
          pokemonId: entry.pokemon_id,
          displayName,
          minLevel: entry.min_level,
          maxLevel: entry.max_level,
          rate: entry.rate,
          conditions: normalizedConditions,
        });
      }
    }

    return Array.from(grouped.values()).sort(
      (a, b) =>
        b.rate - a.rate ||
        a.minLevel - b.minLevel ||
        a.displayName.localeCompare(b.displayName),
    );
  }, [activeArea, activeMethod, bundle.pokemon]);

  if (!location) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Location <span className="font-semibold">{locationId}</span> was not found in{" "}
        {bundle.meta.name}.
      </div>
    );
  }

  const nearbyLocations: Array<NearbyLocation & { name: string }> = location.nearby
    .map((item) => {
      const target = bundle.locations[item.location_id];
      return target ? { ...item, name: target.name } : null;
    })
    .filter((item): item is NearbyLocation & { name: string } => item !== null);

  const encounterRecord = run.encounters[locationId];
  const caughtPokemon =
    encounterRecord?.pokemonSlug !== null &&
    encounterRecord?.pokemonSlug !== undefined
      ? bundle.pokemon[encounterRecord.pokemonSlug]
      : undefined;
  const dupesClauseActive = run.rules.includes("dupes-clause");

  const visibleTrainerIds = filterTrainersForStarter(
    bundle,
    dexIndex,
    run,
    location.trainer_ids,
  );

  const trainers = visibleTrainerIds
    .map((trainerId) => {
      const trainer = bundle.trainers[trainerId];
      return trainer ? { id: trainerId, trainer } : null;
    })
    .filter(
      (item): item is { id: string; trainer: NonNullable<typeof item>["trainer"] } =>
        item !== null,
    );

  return (
    <div className="space-y-6">
      {/* Header row */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            {location.name}
          </h1>

          {nearbyLocations.length > 0 && (
            <p className="text-sm text-slate-500">
              {nearbyLocations.length === 1 ? "Near " : "Between "}
              {nearbyLocations.map((nearby, idx) => {
                const isLast = idx === nearbyLocations.length - 1;
                const isSecondToLast = idx === nearbyLocations.length - 2;
                let separator = "";
                if (!isLast) {
                  if (nearbyLocations.length === 2) {
                    separator = " and ";
                  } else if (isSecondToLast) {
                    separator = ", and ";
                  } else {
                    separator = ", ";
                  }
                }
                return (
                  <Fragment key={nearby.location_id}>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenTab("location", nearby.location_id, nearby.name)
                      }
                      className="font-medium text-indigo-700 underline decoration-indigo-300 underline-offset-2 transition hover:text-indigo-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                      {nearby.name}
                    </button>
                    {separator}
                  </Fragment>
                );
              })}
            </p>
          )}
        </div>

        {/* Your encounter here card */}
        <div className="min-w-[260px] rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500">
                Your encounter here
              </div>
              {!encounterRecord ? (
                <div className="mt-1 text-sm font-semibold text-slate-900">
                  {location.is_encounter_area ? "Encounter open" : "Not logged"}
                </div>
              ) : encounterRecord.outcome === "caught" &&
                encounterRecord.pokemonSlug ? (
                <>
                  <div
                    className={`mt-1 text-base font-bold ${
                      encounterRecord.status === "dead"
                        ? "text-red-700"
                        : "text-slate-900"
                    }`}
                  >
                    {encounterRecord.nickname.trim()
                      ? `${encounterRecord.nickname.trim()} the ${caughtPokemon?.display_name ?? encounterRecord.pokemonSlug}`
                      : (caughtPokemon?.display_name ?? encounterRecord.pokemonSlug)}
                    {encounterRecord.status === "dead" ? ", dead" : ""}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {encounterRecord.status === "dead" ? (
                      <>
                        {encounterRecord.level !== null
                          ? `Caught/lost at Lv. ${encounterRecord.level}`
                          : "Lost"}
                        {encounterRecord.deathNote.trim()
                          ? ` — ${encounterRecord.deathNote.trim()}`
                          : ""}
                      </>
                    ) : (
                      <>
                        {encounterRecord.status === "party"
                          ? "In party"
                          : "In box"}
                        {encounterRecord.level !== null
                          ? `, Lv. ${encounterRecord.level}`
                          : ""}
                      </>
                    )}
                  </div>
                </>
              ) : (
                <div className="mt-1 text-sm font-semibold text-slate-600">
                  {encounterRecord.outcome === "missed"
                    ? "Encounter missed"
                    : "Encounter skipped"}
                </div>
              )}
            </div>

            {!encounterRecord ? (
              <button
                type="button"
                onClick={() => onOpenEncounterModal(locationId)}
                className="shrink-0 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                Log encounter
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenEncounterModal(locationId)}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
                Edit
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Wild Pokémon card */}
      {methods.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Wild Pokémon</h2>
              {encounterRecord && (
                <p className="mt-1 text-xs text-slate-500">
                  Your encounter on this route is used, so this list is for
                  reference only.
                </p>
              )}
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5"
              role="tablist"
              aria-label="Encounter methods"
            >
              {methods.map((method) => {
                const isActive = method === activeMethod;
                return (
                  <button
                    key={method}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setSelectedMethod(method)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? "bg-[#161e2e] text-white"
                        : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {formatMethodName(method)}
                  </button>
                );
              })}
            </div>
          </div>

          {areas.length > 1 && activeArea && (
            <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-slate-100 pb-3">
              <span className="text-xs font-medium text-slate-500">Area</span>
              {areas.length <= 4 ? (
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="tablist"
                  aria-label="Sub-areas"
                >
                  {areas.map((area) => {
                    const isActive = area.id === activeArea.id;
                    return (
                      <button
                        key={area.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setSelectedAreaId(area.id)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          isActive
                            ? "bg-indigo-50 text-indigo-800 ring-1 ring-inset ring-indigo-200"
                            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {area.name}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <select
                  aria-label="Sub-area"
                  value={activeArea.id}
                  onChange={(e) => setSelectedAreaId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 transition hover:border-slate-300 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                >
                  {areas.map((area) => (
                    <option key={area.id} value={area.id}>
                      {area.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Pokémon</th>
                  <th className="py-2.5 pr-4 font-medium">Levels</th>
                  <th className="py-2.5 pr-4 font-medium">Conditions</th>
                  <th className="py-2.5 pr-4 font-medium">Rate</th>
                  {dupesClauseActive && (
                    <th className="py-2.5 font-medium">With the dupes clause</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {aggregatedWildRows.map((row) => {
                  const dupe = dupesClauseActive
                    ? findDupeEncounter(dexIndex, run.encounters, row.pokemonId)
                    : null;
                  const dupeSpecies =
                    dupe?.pokemonSlug !== null && dupe?.pokemonSlug !== undefined
                      ? bundle.pokemon[dupe.pokemonSlug]?.display_name ??
                        dupe.pokemonSlug
                      : undefined;
                  const dupeLabel =
                    dupe?.nickname.trim() || dupeSpecies || "already caught";

                  return (
                    <tr key={row.key} className="align-middle">
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenTab("pokemon", row.pokemonId, row.displayName)
                          }
                          className="font-medium text-indigo-700 underline decoration-indigo-300 underline-offset-2 transition hover:text-indigo-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        >
                          {row.displayName}
                        </button>
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-slate-700">
                        {formatLevelRange(row.minLevel, row.maxLevel)}
                      </td>
                      <td className="py-3 pr-4 text-slate-700">
                        {row.conditions.length === 0
                          ? "Any"
                          : row.conditions.map(formatCondition).join(", ")}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-slate-700">
                        {formatRate(row.rate)}
                      </td>
                      {dupesClauseActive && (
                        <td className="py-3 whitespace-nowrap">
                          {dupe ? (
                            <span className="text-slate-500">
                              {dupe.locationId === locationId
                                ? `Dupe, caught here as ${dupeLabel}`
                                : `Dupe, you have ${dupeLabel}`}
                            </span>
                          ) : (
                            <span className="font-semibold text-slate-900">
                              New species
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Trainers card */}
      {trainers.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">Trainers</h2>
            {onOpenCalcForRoute && (
              <button
                type="button"
                onClick={() =>
                  onOpenCalcForRoute(location.name, visibleTrainerIds)
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <Calculator
                  className="h-3.5 w-3.5 text-indigo-600"
                  aria-hidden="true"
                />
                <span>
                  Calc route trainers ({visibleTrainerIds.length})
                </span>
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Trainer</th>
                  <th className="py-2.5 pr-4 font-medium">Team</th>
                  <th className="py-2.5 font-medium">Your run</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trainers.map(({ id: trainerId, trainer }) => {
                  const isBeaten = Boolean(run.beatenTrainers[trainerId]?.beaten);
                  const teamSummary = trainer.party
                    .map((mon) => {
                      const species =
                        bundle.pokemon[mon.pokemon_id]?.display_name ??
                        mon.pokemon_id;
                      return `${species} Lv. ${mon.level}`;
                    })
                    .join(", ");

                  const trainerLabel = formatTrainerDisplayName(trainer);

                  return (
                    <tr key={trainerId} className="align-middle">
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenTab("trainer", trainerId, trainerLabel)
                          }
                          className="font-medium text-indigo-700 underline decoration-indigo-300 underline-offset-2 transition hover:text-indigo-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        >
                          {trainerLabel}
                        </button>
                      </td>
                      <td className="py-3 pr-4 text-slate-700">
                        {teamSummary || "—"}
                      </td>
                      <td className="py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {isBeaten ? (
                            <button
                              type="button"
                              onClick={() =>
                                onToggleTrainerBeaten(trainerId, false)
                              }
                              title="Click to mark as unbeaten"
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Beaten
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                onToggleTrainerBeaten(trainerId, true)
                              }
                              className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                            >
                              Mark as beaten
                            </button>
                          )}
                          {onOpenCalcForRoute && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenCalcForRoute(
                                  location.name,
                                  visibleTrainerIds,
                                  trainerId,
                                )
                              }
                              title="Calc starting from this trainer"
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                            >
                              <Calculator
                                className="h-3.5 w-3.5 text-indigo-600"
                                aria-hidden="true"
                              />
                              <span>Calc</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
