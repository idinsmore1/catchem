import { useMemo, useState, type ReactElement } from "react";
import { Check, Pencil } from "lucide-react";
import { getNextBoss, type DerivedDexIndex } from "../data/dex";
import type { GameBundle } from "../types/bundle";
import {
  KNOWN_RULES,
  STARTER_LOCATION_ID,
  type EncounterRecord,
  type PokemonStatus,
  type RunState,
  type TabKind,
} from "../types/run";

export interface RunViewProps {
  bundle: GameBundle;
  dexIndex: DerivedDexIndex;
  run: RunState;
  onOpenTab: (kind: TabKind, slug: string, label: string) => void;
  onOpenEncounterModal: (locationId: string) => void;
  onUpdateRules: (rules: string[]) => void;
  onSetPokemonStatus: (
    locationId: string,
    status: PokemonStatus,
    deathNote?: string,
  ) => void;
}

interface EncounterRowItem {
  locationId: string;
  locationName: string;
  isStarter: boolean;
  record: EncounterRecord | undefined;
}

function formatSpecialty(specialtyType: string | null, trainerClass: string): string {
  if (specialtyType && specialtyType.trim().length > 0) {
    const trimmed = specialtyType.trim();
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  }
  return trainerClass;
}

function formatRuleLabel(ruleId: string): string {
  return KNOWN_RULES[ruleId]?.label ?? ruleId;
}

/**
 * Primary run overview tab: summary header, rules editor, boss progression grid,
 * and story-order Nuzlocke encounter log.
 */
export function RunView({
  bundle,
  dexIndex,
  run,
  onOpenTab,
  onOpenEncounterModal,
  onUpdateRules,
  onSetPokemonStatus,
}: RunViewProps): ReactElement {
  const [isEditingRules, setIsEditingRules] = useState(false);
  const [showAllBosses, setShowAllBosses] = useState(false);
  const [encounterFilter, setEncounterFilter] = useState<"story" | "open">("story");

  const encounterRows = useMemo<EncounterRowItem[]>(() => {
    const hasBundleStarter = dexIndex.storyLocations.some(
      ({ id, location }) => id === "starter" && location.is_encounter_area,
    );
    const rows: EncounterRowItem[] = hasBundleStarter
      ? []
      : [
          {
            locationId: STARTER_LOCATION_ID,
            locationName: "Starter",
            isStarter: true,
            record: run.encounters[STARTER_LOCATION_ID],
          },
        ];

    for (const { id, location } of dexIndex.storyLocations) {
      if (!location.is_encounter_area) {
        continue;
      }
      rows.push({
        locationId: id,
        locationName: location.name,
        isStarter: id === "starter",
        record: run.encounters[id],
      });
    }

    return rows;
  }, [dexIndex.storyLocations, run.encounters]);

  const { aliveCount, deadCount, openCount } = useMemo(() => {
    let alive = 0;
    let dead = 0;
    for (const record of Object.values(run.encounters)) {
      if (record.outcome !== "caught") {
        continue;
      }
      if (record.status === "dead") {
        dead += 1;
      } else {
        alive += 1;
      }
    }

    let open = 0;
    for (const row of encounterRows) {
      if (!row.record) {
        open += 1;
      }
    }

    return { aliveCount: alive, deadCount: dead, openCount: open };
  }, [encounterRows, run.encounters]);

  const displayedRows = useMemo(() => {
    if (encounterFilter === "open") {
      return encounterRows.filter((row) => !row.record);
    }
    return encounterRows;
  }, [encounterFilter, encounterRows]);

  const hasNonGymBosses = dexIndex.bosses.length > dexIndex.gymLeaders.length;
  const displayedBosses = useMemo(() => {
    if (showAllBosses || dexIndex.gymLeaders.length === 0) {
      return dexIndex.bosses;
    }
    return dexIndex.gymLeaders;
  }, [dexIndex.bosses, dexIndex.gymLeaders, showAllBosses]);

  const nextBoss = useMemo(
    () => getNextBoss(dexIndex, run.beatenTrainers),
    [dexIndex, run.beatenTrainers],
  );

  const handleToggleRule = (ruleId: string): void => {
    const isSelected = run.rules.includes(ruleId);
    if (isSelected) {
      onUpdateRules(run.rules.filter((id) => id !== ruleId));
      return;
    }
    const knownOrder = Object.keys(KNOWN_RULES);
    const updated = [...run.rules, ruleId].sort((a, b) => {
      const ia = knownOrder.indexOf(a);
      const ib = knownOrder.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
    onUpdateRules(updated);
  };

  return (
    <div className="space-y-6">
      {/* Header row */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">
              {run.name}
            </h1>
            <p className="text-sm text-slate-500">
              {aliveCount} alive, {deadCount} dead, {openCount} encounters open
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {run.rules.map((ruleId) => (
              <span
                key={ruleId}
                className="inline-flex items-center rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700"
                title={KNOWN_RULES[ruleId]?.description}
              >
                {formatRuleLabel(ruleId)}
              </span>
            ))}
            <button
              type="button"
              onClick={() => setIsEditingRules((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 underline decoration-indigo-300 underline-offset-2 transition hover:text-indigo-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {isEditingRules ? "Done" : "Edit rules"}
            </button>
          </div>
        </div>

        {isEditingRules && (
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Run rules</h2>
              <button
                type="button"
                onClick={() => setIsEditingRules(false)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(KNOWN_RULES).map(([ruleId, meta]) => {
                const checked = run.rules.includes(ruleId);
                return (
                  <label
                    key={ruleId}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-left transition ${
                      checked
                        ? "border-indigo-200 bg-indigo-50/50"
                        : "border-slate-200 bg-slate-50/50 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleRule(ruleId)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-500"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-slate-900">
                        {meta.label}
                      </span>
                      <span className="block text-[11px] leading-snug text-slate-500">
                        {meta.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Gym leaders / Bosses card */}
      {displayedBosses.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">Gym leaders</h2>
            {hasNonGymBosses && dexIndex.gymLeaders.length > 0 && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 select-none">
                <input
                  type="checkbox"
                  checked={showAllBosses}
                  onChange={(event) => setShowAllBosses(event.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-700 focus:ring-indigo-500"
                />
                Show Elite Four &amp; Champion
              </label>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-4">
            {displayedBosses.map((boss) => {
              const isBeaten = Boolean(run.beatenTrainers[boss.id]?.beaten);
              const isNext = !isBeaten && nextBoss?.id === boss.id;
              const specialtyLabel = formatSpecialty(
                boss.trainer.specialty_type,
                boss.trainer.trainer_class,
              );
              const subtitle =
                boss.trainer.level_cap !== null
                  ? `${specialtyLabel}, cap ${boss.trainer.level_cap}`
                  : specialtyLabel;

              const cardClasses = isNext
                ? "border-[#161e2e] bg-[#161e2e] text-white hover:bg-slate-800"
                : isBeaten
                  ? "border-emerald-200 bg-emerald-50/50 text-slate-900 hover:border-emerald-300 hover:bg-emerald-50"
                  : "border-slate-200 bg-slate-50 text-slate-900 hover:border-slate-300 hover:bg-slate-100";

              return (
                <button
                  key={boss.id}
                  type="button"
                  onClick={() => onOpenTab("trainer", boss.id, boss.trainer.name)}
                  className={`flex flex-col justify-between rounded-lg border px-3.5 py-2.5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${cardClasses}`}
                >
                  <div>
                    <div className="truncate text-sm font-bold">
                      {boss.trainer.name}
                    </div>
                    <div
                      className={`mt-0.5 truncate text-xs ${
                        isNext ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      {subtitle}
                    </div>
                  </div>

                  {isNext && (
                    <div className="mt-2 text-xs font-semibold text-white">
                      Next
                    </div>
                  )}

                  {isBeaten && (
                    <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Beaten
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Encounters card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">Encounters</h2>

          <div
            className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
            role="group"
            aria-label="Encounter filter"
          >
            <button
              type="button"
              onClick={() => setEncounterFilter("story")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                encounterFilter === "story"
                  ? "bg-[#161e2e] text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Story order
            </button>
            <button
              type="button"
              onClick={() => setEncounterFilter("open")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                encounterFilter === "open"
                  ? "bg-[#161e2e] text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Open only
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2.5 pr-4 font-medium">Location</th>
                <th className="py-2.5 pr-4 font-medium">Encounter</th>
                <th className="py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="py-8 text-center text-sm text-slate-500"
                  >
                    All story encounters have been logged.
                  </td>
                </tr>
              ) : (
                displayedRows.map((row) => {
                  const record = row.record;
                  const pokemon =
                    record?.pokemonSlug !== null && record?.pokemonSlug !== undefined
                      ? bundle.pokemon[record.pokemonSlug]
                      : undefined;
                  const speciesDisplay =
                    pokemon?.display_name ?? record?.pokemonSlug ?? "";
                  const trimmedNickname = record?.nickname.trim() ?? "";

                  return (
                    <tr key={row.locationId} className="align-middle">
                      <td className="py-3 pr-4 whitespace-nowrap">
                        {row.isStarter ? (
                          <span className="font-medium text-slate-900">
                            {row.locationName}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenTab("location", row.locationId, row.locationName)
                            }
                            className="font-medium text-indigo-700 underline decoration-indigo-300 underline-offset-2 transition hover:text-indigo-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                          >
                            {row.locationName}
                          </button>
                        )}
                      </td>

                      <td className="py-3 pr-4">
                        {!record ? (
                          <span className="font-semibold text-slate-900">Open</span>
                        ) : record.outcome === "caught" && record.pokemonSlug ? (
                          <span className="inline-flex flex-wrap items-baseline gap-1.5">
                            {trimmedNickname && (
                              <span className="font-semibold text-slate-900">
                                {trimmedNickname}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onOpenTab(
                                  "pokemon",
                                  record.pokemonSlug!,
                                  speciesDisplay,
                                )
                              }
                              className={`text-indigo-700 underline decoration-indigo-300 underline-offset-2 transition hover:text-indigo-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                                trimmedNickname ? "font-normal" : "font-semibold"
                              }`}
                            >
                              {speciesDisplay}
                            </button>
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            {record.outcome === "missed" ? "Missed" : "Skipped"}
                            {speciesDisplay ? ` (${speciesDisplay})` : ""}
                          </span>
                        )}
                      </td>

                      <td className="py-3">
                        {!record ? (
                          <button
                            type="button"
                            onClick={() => onOpenEncounterModal(row.locationId)}
                            className="inline-flex items-center rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                          >
                            Log encounter
                          </button>
                        ) : record.outcome === "caught" ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {record.status === "dead" ? (
                              <span className="font-medium text-red-700">
                                Dead
                                {record.level !== null
                                  ? ` at Lv. ${record.level}`
                                  : ""}
                                {record.deathNote.trim()
                                  ? `, ${record.deathNote.trim()}`
                                  : ""}
                              </span>
                            ) : (
                              <span className="text-slate-700">
                                {record.status === "party"
                                  ? "In party"
                                  : "In box"}
                                {record.level !== null
                                  ? `, Lv. ${record.level}`
                                  : ""}
                              </span>
                            )}

                            <div className="flex items-center gap-1.5">
                              {record.status !== "dead" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSetPokemonStatus(
                                      row.locationId,
                                      record.status === "party" ? "box" : "party",
                                    )
                                  }
                                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                                >
                                  {record.status === "party" ? "Box" : "Party"}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onOpenEncounterModal(row.locationId)}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                              >
                                <Pencil className="h-3 w-3" aria-hidden="true" />
                                Edit
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-slate-400">
                              {record.outcome === "missed"
                                ? "Missed encounter"
                                : "Skipped encounter"}
                            </span>
                            <button
                              type="button"
                              onClick={() => onOpenEncounterModal(row.locationId)}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              Edit
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
