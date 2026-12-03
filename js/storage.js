// =============================
// STORAGE KEYS
// =============================

const ACHIEVEMENT_STORAGE_KEY =
  "achievementPlanner";

const EQUIPMENT_STORAGE_KEY =
  "equipmentPlanner";

const BOSS_PALMON_STORAGE_KEY =
  "bossPalmonPlanner";

const RESEARCH_STORAGE_KEY =
  "researchPlanner";

const TEAM_STORAGE_KEY =
  "teamPlanner";


const ACHIEVEMENT_V2_KEY = "achievementPlannerV2";
const PLANNER_STORAGE_KEYS = [
  ACHIEVEMENT_V2_KEY,
  ACHIEVEMENT_STORAGE_KEY,
  EQUIPMENT_STORAGE_KEY,
  BOSS_PALMON_STORAGE_KEY,
  RESEARCH_STORAGE_KEY,
  TEAM_STORAGE_KEY
];


// =============================
// RESET / CLEAR STORAGE
// =============================

export function clearAchievementState() {
  localStorage.removeItem(ACHIEVEMENT_V2_KEY);
  localStorage.removeItem(
    ACHIEVEMENT_STORAGE_KEY
  );
}


export function clearEquipmentState() {
  localStorage.removeItem(
    EQUIPMENT_STORAGE_KEY
  );
}


export function clearBossPalmonState() {
  localStorage.removeItem(
    BOSS_PALMON_STORAGE_KEY
  );
}


export function clearResearchState() {
  localStorage.removeItem(
    RESEARCH_STORAGE_KEY
  );
}


export function clearTeamState() {
  localStorage.removeItem(
    TEAM_STORAGE_KEY
  );
}


export function clearAllPlannerState() {
  PLANNER_STORAGE_KEYS.forEach(
    key => {
      localStorage.removeItem(key);
    }
  );
}

// =============================
// ACHIEVEMENTS
// =============================

export function loadAchievementState() {

  const defaultState = {
    element: "Water",
    levels: {},
    unlocked: {},
    ownedTokens: 0,
    buildMode: "unlimited",
    budgetBaseCost: 0,
    budgetBaseLevels: {},
    budgetBaseUnlocked: {}
  };


  const saved =
    localStorage.getItem(
      ACHIEVEMENT_STORAGE_KEY
    );


  if (!saved) {
    return defaultState;
  }


  try {

    const data =
      JSON.parse(saved);


    return {

      element:
        data.element ||
        "Water",

      levels:
        data.levels &&
        typeof data.levels ===
          "object"
          ? data.levels
          : {},

      unlocked:
        data.unlocked &&
        typeof data.unlocked ===
          "object"
          ? data.unlocked
          : {},

      ownedTokens:
        Math.max(
          0,
          Number(
            data.ownedTokens
          ) || 0
        ),

      buildMode:
        data.buildMode ===
          "budget"
          ? "budget"
          : "unlimited",

      budgetBaseCost:
        Math.max(
          0,
          Number(
            data.budgetBaseCost
          ) || 0
        ),

      budgetBaseLevels:
        data.budgetBaseLevels &&
        typeof data.budgetBaseLevels ===
          "object"
          ? data.budgetBaseLevels
          : {},

      budgetBaseUnlocked:
        data.budgetBaseUnlocked &&
        typeof data.budgetBaseUnlocked ===
          "object"
          ? data.budgetBaseUnlocked
          : {}

    };

  }

  catch (error) {

    console.error(
      "Could not load achievement save.",
      error
    );


    return defaultState;

  }

}


export function saveAchievementState(
  state
) {

  try {

    localStorage.setItem(
      ACHIEVEMENT_STORAGE_KEY,
      JSON.stringify(
        state
      )
    );

  }

  catch (error) {

    console.error(
      "Could not save achievement state.",
      error
    );

  }

}



// =============================
// ACHIEVEMENT PROGRESS / PLAN (v2)
// =============================

// Keep the legacy API intact until the Achievement UI is migrated.
// This reader never rewrites localStorage during migration.
function achievementMap(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...value }
    : {};
}

function achievementProgress(levels, unlocked) {
  const progress = {
    levels: achievementMap(levels),
    unlocked: achievementMap(unlocked)
  };

  // Older saves did not always include explicit unlock flags.
  for (const [name, level] of Object.entries(progress.levels)) {
    if (Number(level) > 0) progress.unlocked[name] = true;
  }
  return progress;
}

export function migrateAchievementPlannerState(value) {
  const data = achievementMap(value);
  const tokens = Number(data.ownedTokens);
  const ownedTokens = Number.isFinite(tokens)
    ? Math.max(0, Math.floor(tokens))
    : 0;

  if (data.schemaVersion === 2) {
    return {
      schemaVersion: 2,
      element: data.element || "Water",
      ownedTokens,
      current: achievementProgress(data.current?.levels, data.current?.unlocked),
      planned: achievementProgress(data.planned?.levels, data.planned?.unlocked)
    };
  }

  const planned = achievementProgress(data.levels, data.unlocked);
  const isBudget = data.buildMode === "budget";
  const hasSnapshot = ["budgetBaseLevels", "budgetBaseUnlocked"].every(
    key => data[key] && typeof data[key] === "object" && !Array.isArray(data[key])
  );
  const baseline = achievementProgress(data.budgetBaseLevels, data.budgetBaseUnlocked);
  const hasBaselineEntries = Object.keys(baseline.levels).length > 0 ||
    Object.keys(baseline.unlocked).length > 0;
  // A zero-cost, explicitly stored empty baseline is a valid starting point.
  // A positive-cost baseline without entries cannot be reconstructed.
  const usableBaseline = hasSnapshot && (hasBaselineEntries || Number(data.budgetBaseCost) === 0);
  const current = isBudget && usableBaseline
    ? baseline
    : achievementProgress(planned.levels, planned.unlocked);

  return {
    schemaVersion: 2,
    element: data.element || "Water",
    ownedTokens,
    current,
    planned
  };
}

export function loadAchievementPlannerState() {
  try {
    return migrateAchievementPlannerState(
      JSON.parse(localStorage.getItem(ACHIEVEMENT_V2_KEY) || localStorage.getItem(ACHIEVEMENT_STORAGE_KEY))
    );
  } catch (error) {
    console.error("Could not load achievement planner save.", error);
    return migrateAchievementPlannerState(null);
  }
}

// Call only after switching the Achievement UI to the v2 API.
// A legacy UI must not write over the new schema.
export function saveAchievementPlannerState(state) {
  if (state?.schemaVersion !== 2) {
    throw new TypeError("Expected achievement planner schema version 2.");
  }
  localStorage.setItem(
    ACHIEVEMENT_V2_KEY,
    JSON.stringify(migrateAchievementPlannerState(state))
  );
}

// =============================
// EQUIPMENT
// =============================

export function loadEquipmentState() {

  const defaultState = {
    items: [],
    currentItems: null,
    plannedItems: null,
    buildMode: "unlimited",
    temperitCounts: {
      large: 0,
      medium: 0,
      small: 0
    },
    legacyEnhancementXp: 0,
    ownedOpusPearls: 0,
    budgetBaseCost: {
      enhancementXp: 0,
      opusPearls: 0
    },
    budgetBaseItems: {},
    nextInstanceId: 1
  };


  const saved =
    localStorage.getItem(
      EQUIPMENT_STORAGE_KEY
    );


  if (!saved) {
    return defaultState;
  }


  try {

    const data =
      JSON.parse(saved);


    const hasTemperitCounts =
      data.temperitCounts &&
      typeof data.temperitCounts ===
        "object";


    return {

      items:
        Array.isArray(
          data.items
        )
          ? data.items
          : [],

      currentItems: Array.isArray(data.currentItems) ? data.currentItems : null,
      plannedItems: Array.isArray(data.plannedItems) ? data.plannedItems : null,

      buildMode:
        data.buildMode ===
          "budget"
          ? "budget"
          : "unlimited",

      temperitCounts: {
        large:
          Math.max(
            0,
            Math.floor(
              Number(
                data.temperitCounts
                  ?.large
              ) || 0
            )
          ),

        medium:
          Math.max(
            0,
            Math.floor(
              Number(
                data.temperitCounts
                  ?.medium
              ) || 0
            )
          ),

        small:
          Math.max(
            0,
            Math.floor(
              Number(
                data.temperitCounts
                  ?.small
              ) || 0
            )
          )
      },

      // Migration helper for the very first
      // Equipment-planner version, which
      // stored raw Enhancement XP instead
      // of Temperit counts.
      legacyEnhancementXp:
        hasTemperitCounts
          ? 0
          : Math.max(
              0,
              Math.floor(
                Number(
                  data.ownedEnhancementXp
                ) || 0
              )
            ),

      ownedOpusPearls:
        Math.max(
          0,
          Math.floor(
            Number(
              data.ownedOpusPearls
            ) || 0
          )
        ),

      budgetBaseCost: {
        enhancementXp:
          Math.max(
            0,
            Number(
              data.budgetBaseCost
                ?.enhancementXp
            ) || 0
          ),

        opusPearls:
          Math.max(
            0,
            Number(
              data.budgetBaseCost
                ?.opusPearls
            ) || 0
          )
      },

      budgetBaseItems:
        data.budgetBaseItems &&
        typeof data.budgetBaseItems ===
          "object"
          ? data.budgetBaseItems
          : {},

      nextInstanceId:
        Math.max(
          1,
          Number(
            data.nextInstanceId
          ) || 1
        )

    };

  }

  catch (error) {

    console.error(
      "Could not load Equipment save.",
      error
    );


    return defaultState;

  }

}


export function saveEquipmentState(
  state
) {

  try {

    localStorage.setItem(
      EQUIPMENT_STORAGE_KEY,
      JSON.stringify(
        state
      )
    );

  }

  catch (error) {

    console.error(
      "Could not save Equipment state.",
      error
    );

  }

}




// =============================
// TEAM OVERVIEW
// =============================

function createDefaultTeams() {
  return [
    {
      id: "team-1",
      name: "Team 1",
      palmons: []
    },
    {
      id: "team-2",
      name: "Team 2",
      palmons: []
    },
    {
      id: "team-3",
      name: "Team 3",
      palmons: []
    },
    {
      id: "team-4",
      name: "Team 4",
      palmons: []
    }
  ];
}


function normalizeTeamPalmon(
  item
) {
  if (
    !item ||
    typeof item !==
      "object"
  ) {
    return null;
  }

  const instanceId =
    String(
      item.instanceId ||
      ""
    );

  const palmonId =
    String(
      item.palmonId ||
      ""
    );

  if (
    !instanceId ||
    !palmonId
  ) {
    return null;
  }

  const stars =
    Math.min(
      5,
      Math.max(
        0,
        Math.floor(
          Number(
            item.stars
          ) || 0
        )
      )
    );

  return {
    instanceId,
    palmonId,

    level:
      Math.min(
        350,
        Math.max(
          1,
          Math.floor(
            Number(
              item.level
            ) || 1
          )
        )
      ),

    stars,

    subLevel:
      stars >= 5
        ? 0
        : Math.min(
            4,
            Math.max(
              0,
              Math.floor(
                Number(
                  item.subLevel
                ) || 0
              )
            )
          ),

    evolution: {
      stage:
        Math.min(
          8,
          Math.max(
            0,
            Math.floor(
              Number(
                item.evolution
                  ?.stage
              ) || 0
            )
          )
        ),

      talentIndex:
        Math.max(
          0,
          Math.floor(
            Number(
              item.evolution
                ?.talentIndex
            ) || 0
          )
        ),

      talentLevel:
        Math.min(
          10,
          Math.max(
            0,
            Math.floor(
              Number(
                item.evolution
                  ?.talentLevel
              ) || 0
            )
          )
        ),

      megaEvolved:
        Boolean(
          item.evolution
            ?.megaEvolved
        )
    },

    traitIds:
      Array.isArray(
        item.traitIds
      )
        ? item.traitIds
            .map(String)
            .slice(0, 4)
        : [],

    equipment: {
      weapon:
        item.equipment
          ?.weapon ||
        null,

      shield:
        item.equipment
          ?.shield ||
        null,

      accessory:
        item.equipment
          ?.accessory ||
        null,

      headgear:
        item.equipment
          ?.headgear ||
        null
    }
  };
}


export function loadTeamState() {
  const defaultState = {
    activeTeamId:
      "team-1",

    teams:
      createDefaultTeams(),

    nextPalmonInstanceId: 1
  };

  const saved =
    localStorage.getItem(
      TEAM_STORAGE_KEY
    );

  if (!saved) {
    return defaultState;
  }

  try {
    const data =
      JSON.parse(saved);

    const savedTeams =
      Array.isArray(
        data.teams
      )
        ? data.teams
        : [];

    const defaultTeams =
      createDefaultTeams();

    const teams =
      defaultTeams.map(
        defaultTeam => {
          const savedTeam =
            savedTeams.find(
              team =>
                team?.id ===
                defaultTeam.id
            );

          return {
            id:
              defaultTeam.id,

            name:
              String(
                savedTeam?.name ||
                defaultTeam.name
              ),

            palmons:
              Array.isArray(
                savedTeam?.palmons
              )
                ? savedTeam.palmons
                    .map(
                      normalizeTeamPalmon
                    )
                    .filter(Boolean)
                    .slice(0, 7)
                : []
          };
        }
      );

    const validTeamIds =
      new Set(
        teams.map(
          team =>
            team.id
        )
      );

    return {
      activeTeamId:
        validTeamIds.has(
          data.activeTeamId
        )
          ? data.activeTeamId
          : "team-1",

      teams,

      nextPalmonInstanceId:
        Math.max(
          1,
          Math.floor(
            Number(
              data.nextPalmonInstanceId
            ) || 1
          )
        )
    };
  }
  catch (error) {
    console.error(
      "Could not load Team save.",
      error
    );

    return defaultState;
  }
}


export function saveTeamState(
  state
) {
  try {
    localStorage.setItem(
      TEAM_STORAGE_KEY,
      JSON.stringify(
        state
      )
    );
  }
  catch (error) {
    console.error(
      "Could not save Team state.",
      error
    );
  }
}


// =============================
// BOSS PALMON
// =============================

export function loadBossPalmonState() {

  const saved =
    localStorage.getItem(
      BOSS_PALMON_STORAGE_KEY
    );


  if (!saved) {

    return {
      selectedBossId:
        "inkuisitor",

      bosses: {}
    };

  }


  try {

    const data =
      JSON.parse(saved);


    return {

      selectedBossId:
        data.selectedBossId ||
        "inkuisitor",

      bosses:
        data.bosses ||
        {},
      current: data.current || null,
      planned: data.planned || null

    };

  }

  catch (error) {

    console.error(
      "Could not load Boss Palmon save.",
      error
    );


    return {
      selectedBossId:
        "inkuisitor",

      bosses: {}
    };

  }

}


export function saveBossPalmonState(
  state
) {

  try {

    localStorage.setItem(
      BOSS_PALMON_STORAGE_KEY,
      JSON.stringify(
        state
      )
    );

  }

  catch (error) {

    console.error(
      "Could not save Boss Palmon state.",
      error
    );

  }

}


// =============================
// RESEARCH
// =============================

export function loadResearchState() {

  const saved =
    localStorage.getItem(
      RESEARCH_STORAGE_KEY
    );


  if (!saved) {

    return {
      selectedTreeKey: null,
      levels: {}
    };

  }


  try {

    const data =
      JSON.parse(saved);


    return {

      selectedTreeKey:
        data.selectedTreeKey ||
        null,

      levels:
        data.levels ||
        {},
      current: data.current || null,
      planned: data.planned || null

    };

  }

  catch (error) {

    console.error(
      "Could not load Research save.",
      error
    );


    return {
      selectedTreeKey: null,
      levels: {}
    };

  }

}


export function saveResearchState(
  state
) {

  try {

    localStorage.setItem(
      RESEARCH_STORAGE_KEY,
      JSON.stringify(
        state
      )
    );

  }

  catch (error) {

    console.error(
      "Could not save Research state.",
      error
    );

  }

}

export function exportPlannerBackup() {
  const saves = {};
  for (const key of PLANNER_STORAGE_KEYS) {
    const raw = localStorage.getItem(key);
    if (raw !== null) saves[key] = JSON.parse(raw);
  }
  return { format: "palmon-calculator", version: 1, exportedAt: new Date().toISOString(), saves };
}

export function importPlannerBackup(backup) {
  if (backup?.format !== "palmon-calculator" || backup.version !== 1 ||
      !backup.saves || typeof backup.saves !== "object" || Array.isArray(backup.saves)) throw new Error("Unsupported backup format.");
  const entries = Object.entries(backup.saves);
  if (!entries.length || entries.some(([key,value]) => !PLANNER_STORAGE_KEYS.includes(key) || !value || typeof value !== "object" || Array.isArray(value))) throw new Error("Invalid backup contents.");
  const previous = new Map(PLANNER_STORAGE_KEYS.map(key => [key, localStorage.getItem(key)]));
  try {
    for (const key of PLANNER_STORAGE_KEYS) localStorage.removeItem(key);
    for (const [key,value] of entries) localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    for (const [key,value] of previous) {
      if (value === null) localStorage.removeItem(key); else localStorage.setItem(key,value);
    }
    throw error;
  }
}
