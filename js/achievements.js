import {
  loadAchievementPlannerState,
  saveAchievementPlannerState
} from "./storage.js";


// =============================
// STATE
// =============================

let achievements = [];

let selectedLevels = {};

let unlockedAchievements = {};

let selectedFilter =
  "all";


// Unlimited ist der Standard.
let buildMode = "current";
let allowOverBudget = false;
let plannerState;
let lastCurrentSnapshot;


// Tokens, die der Spieler
// aktuell noch besitzt.
let ownedTokens = 0;


// Wert des Builds in dem Moment,
// in dem Budget Build aktiviert wird.
let budgetBaseCost = 0;


// Snapshot des echten Achievement-Stands
// beim Start des Budget Builds.
let budgetBaseLevels = {};

let budgetBaseUnlocked = {};


// =============================
// STAT NAMES
// =============================

const statNames = {

  attack:
    "Attack",

  defense:
    "Defense",

  hp:
    "HP",

  critChance:
    "Crit Rate",

  critRate:
    "Crit Rate",

  critDamage:
    "Crit Damage",

  accuracy:
    "Accuracy",

  critDamageReduction:
    "Crit Damage Reduction",

  tenacity:
    "Tenacity",

  rage:
    "Rage",

  rageSkillDamageBonus:
    "Rage Skill Damage Bonus",

  rageSkillDamageTakenReduction:
    "Rage Skill Damage Taken Reduction",

  allPalmonArmigoCapacity:
    "Palmon Armigo Capacity",

  armigoAttack:
    "Armigo Attack",

  armigoHP:
    "Armigo HP"

};


// =============================
// INITIALIZE
// =============================

export async function
initAchievementSystem() {

  try {

    const response =
      await fetch(
        "./data/achievements.json"
      );


    if (!response.ok) {

      throw new Error(
        `Could not load achievements.json (${response.status})`
      );

    }


    const data =
      await response.json();


    achievements =
      data.achievements ||
      [];


    loadSavedState();

    addFilterListeners();

    addBuildModeListeners();

    addHelpListeners();

    render();

  }

  catch (error) {

    console.error(
      "Could not load achievement data.",
      error
    );

  }

}

// =============================
// SAVE
// =============================

function copyProgress(progress) {
  return { levels: { ...progress.levels }, unlocked: { ...progress.unlocked } };
}

function saveState() {
  const snapshot = createAchievementBudgetSnapshot();
  if (buildMode === "current") {
    // Follow edits to actual progress only where no separate plan was made.
    const previous = lastCurrentSnapshot || plannerState.current;
    const planned = copyProgress(plannerState.planned);
    const names = new Set([...Object.keys(previous.levels), ...Object.keys(snapshot.levels),
      ...Object.keys(previous.unlocked), ...Object.keys(snapshot.unlocked)]);
    for (const name of names) {
      if ((planned.levels[name] || 0) === (previous.levels[name] || 0) &&
          Boolean(planned.unlocked[name]) === Boolean(previous.unlocked[name])) {
        if (Object.hasOwn(snapshot.levels, name)) planned.levels[name] = snapshot.levels[name];
        else delete planned.levels[name];
        if (Object.hasOwn(snapshot.unlocked, name)) planned.unlocked[name] = snapshot.unlocked[name];
        else delete planned.unlocked[name];
      }
    }
    plannerState.current = snapshot;
    plannerState.planned = normalizeAchievementDependencies(achievements, planned);
    lastCurrentSnapshot = copyProgress(snapshot);
  } else {
    plannerState.planned = snapshot;
  }
  plannerState.ownedTokens = ownedTokens;
  // Refresh the baseline immediately after editing actual progress.
  budgetBaseLevels = { ...plannerState.current.levels };
  budgetBaseUnlocked = { ...plannerState.current.unlocked };
  budgetBaseCost = getAchievementProgressCost(achievements, plannerState.current);
  saveAchievementPlannerState(plannerState);
}

function showProgress(view) {
  dependencyNotice = "";
  buildMode = view;
  allowOverBudget = false;
  const current = plannerState.current;
  budgetBaseLevels = { ...current.levels };
  budgetBaseUnlocked = { ...current.unlocked };
  const progress = copyProgress(view === "plan" ? plannerState.planned : current);
  selectedLevels = progress.levels;
  unlockedAchievements = progress.unlocked;
  lastCurrentSnapshot = copyProgress(current);
  budgetBaseCost = achievements.reduce((total, achievement) => {
    const name = achievement.name;
    return total + (current.unlocked[name] === true
      ? getCostForLevel(achievement, Number(current.levels[name]) || 1) : 0);
  }, 0);
}

function loadSavedState() {
  plannerState = loadAchievementPlannerState();
  // Normalize both snapshots before displaying or comparing them.
  plannerState.current = normalizeAchievementDependencies(achievements, plannerState.current);
  plannerState.planned = normalizeAchievementDependencies(achievements, plannerState.planned);
  ownedTokens = plannerState.ownedTokens;
  showProgress("current");
}

// =============================
// AVAILABILITY
// =============================

function isAvailable(achievement) {
  return unlockedAchievements[achievement.name] === true;
}

// =============================
// CURRENT LEVEL
// =============================

function getLevel(
  name
) {

  return Number(selectedLevels[name]) || 0;

}


// =============================
// PREREQUISITE STATES
// =============================

export function normalizeAchievementDependencies(definitions, progress) {
  const levels = progress.levels;
  const unlocked = progress.unlocked;
  for (const item of definitions) {
    if (unlocked[item.name] === true && !(Number(levels[item.name]) >= 1)) levels[item.name] = 1;
  }
  let changed;
  do {
    changed = false;
    for (const item of definitions) {
      if (unlocked[item.name] === true && Number(levels[item.name]) > 1 &&
          item.prerequisite && !(unlocked[item.prerequisite] === true && Number(levels[item.prerequisite]) === 6)) {
        levels[item.name] = 1;
        changed = true;
      }
    }
  } while (changed);
  return progress;
}

export function planAchievementLevel(definitions, progress, name, target) {
  const byName = new Map(definitions.map(item => [item.name, item]));
  const item = byName.get(name);
  if (!item || progress.unlocked[name] !== true || !item.levels.some(row => row.level === target)) return null;
  const next = { levels: { ...progress.levels }, unlocked: { ...progress.unlocked } };
  const visiting = new Set([name]);
  function ensurePrerequisite(key) {
    if (visiting.has(key)) return false;
    const prerequisite = byName.get(key);
    if (!prerequisite || !prerequisite.levels.some(row => row.level === 6)) return false;
    visiting.add(key);
    if (prerequisite.prerequisite && !ensurePrerequisite(prerequisite.prerequisite)) return false;
    next.unlocked[key] = true;
    next.levels[key] = 6;
    visiting.delete(key);
    return true;
  }
  if (target > 1 && item.prerequisite && !ensurePrerequisite(item.prerequisite)) return null;
  next.levels[name] = target;
  return normalizeAchievementDependencies(definitions, next);
}

export function getAchievementProgressCost(definitions, progress) {
  return definitions.reduce((total, item) => {
    if (progress.unlocked[item.name] !== true) return total;
    const target = Number(progress.levels[item.name]) || 1;
    return total + item.levels.reduce((sum, row) => sum + (row.level <= target ? row.cost : 0), 0);
  }, 0);
}

function updatePrerequisiteStates() {
  normalizeAchievementDependencies(achievements, {
    levels: selectedLevels,
    unlocked: unlockedAchievements
  });
}

let dependencyNotice = "";

// Evaluate the entire transition, including automatically adjusted prerequisites.
export function evaluateAchievementTarget(definitions, progress, name, level, balance) {
  const target = planAchievementLevel(definitions, progress, name, level);
  if (!target) return null;
  const cost = getAchievementProgressCost(definitions, target) - getAchievementProgressCost(definitions, progress);
  return { target, cost, remaining: balance - cost, affordable: balance - cost >= 0 };
}

export function canApplyAchievementTarget(transition, allowOverBudget = false) {
  // A refund remains possible even when an existing plan is already over budget.
  return Boolean(transition && (allowOverBudget || transition.affordable || transition.cost <= 0));
}

function applyAchievementLevel(name, level) {
  const before = createAchievementBudgetSnapshot();
  const transition = evaluateAchievementTarget(achievements, before, name, level, getAvailableTokens());
  if (!canApplyAchievementTarget(transition, buildMode !== "plan" || allowOverBudget)) return;
  const next = transition.target;
  const changes = achievements.filter(item => item.name !== name &&
    (Number(before.levels[item.name] || 0) !== Number(next.levels[item.name] || 0) ||
     Boolean(before.unlocked[item.name]) !== Boolean(next.unlocked[item.name])));
  dependencyNotice = changes.length
    ? "Automatically adjusted: " + changes.map(item =>
        item.name + " Lv. " + (before.levels[item.name] || 0) + " → " + next.levels[item.name]).join(", ")
    : "";
  selectedLevels = next.levels;
  unlockedAchievements = next.unlocked;
  saveState();
  render();
}

// =============================
// UNLOCK
// =============================

function unlockAchievement(
  achievementName
) {
  dependencyNotice = "";

  const achievement =
    achievements.find(
      item =>
        item.name ===
        achievementName
    );


  if (!achievement) {

    return;

  }

  if (
    unlockedAchievements[
      achievement.name
    ] === true
  ) {

    return;

  }


  if (
    achievement.prerequisite
  ) {

    const prerequisiteLevel =
      getLevel(
        achievement.prerequisite
      );


    if (
      prerequisiteLevel !== 6
    ) {

      return;

    }

  }


  unlockedAchievements[
    achievement.name
  ] = true;


  selectedLevels[
    achievement.name
  ] = 1;


  saveState();

  render();

}


// =============================
// COST FOR TARGET LEVEL
// =============================

function getCostForLevel(
  achievement,
  targetLevel
) {

  let total = 0;


  achievement.levels.forEach(
    level => {

      if (
        level.level <=
        targetLevel
      ) {

        total +=
          level.cost;

      }

    }
  );


  return total;

}


// =============================
// CURRENT ACHIEVEMENT COST
// =============================

function getAchievementCost(
  achievement
) {

  const unlocked =
    unlockedAchievements[
      achievement.name
    ] === true;


  if (!unlocked) {

    return 0;

  }


  const currentLevel =
    getLevel(
      achievement.name
    );


  return getCostForLevel(
    achievement,
    currentLevel
  );

}


// =============================
// NEXT COST
// =============================

function getNextCost(achievement) {
  const level = Number(getLevel(achievement.name));
  if (level >= 6) return null;
  const before = createAchievementBudgetSnapshot();
  const next = planAchievementLevel(achievements, before, achievement.name, level + 1);
  return next ? getAchievementProgressCost(achievements, next) -
    getAchievementProgressCost(achievements, before) : null;
}

// =============================
// TOTAL COST
// =============================

function calculateTotalCost() {
  return getAchievementProgressCost(achievements, {
    levels: selectedLevels, unlocked: unlockedAchievements
  });
}

// =============================
// BUDGET SNAPSHOT
// =============================

function createAchievementBudgetSnapshot() {

  return {
    levels: {
      ...selectedLevels
    },

    unlocked: {
      ...unlockedAchievements
    }
  };

}


function getAchievementBaseState(
  achievementName
) {

  const unlocked =
    budgetBaseUnlocked[
      achievementName
    ] === true;

  return {
    unlocked,

    level:
      unlocked
        ? Number(
            budgetBaseLevels[
              achievementName
            ]
          ) || 1
        : 0
  };

}


function isAchievementChanged(
  achievementName
) {

  if (
    buildMode !==
    "plan"
  ) {
    return false;
  }

  const base =
    getAchievementBaseState(
      achievementName
    );

  const currentUnlocked =
    unlockedAchievements[
      achievementName
    ] === true;

  const currentLevel =
    currentUnlocked
      ? getLevel(
          achievementName
        )
      : 0;

  return (
    base.unlocked !==
      currentUnlocked ||
    base.level !==
      currentLevel
  );

}


function hasAchievementPlanChanges() {

  return achievements.some(
    achievement =>
      isAchievementChanged(
        achievement.name
      )
  );

}


function completeAchievementPlan() {
  if(buildMode!=="plan"||!hasAchievementPlanChanges()||getAvailableTokens()<0)return;
  if(!confirm("Confirm that all planned Achievement changes have been completed in game?"))return;
  ownedTokens=getAvailableTokens();
  plannerState.current=createAchievementBudgetSnapshot();
  plannerState.planned=copyProgress(plannerState.current);
  plannerState.ownedTokens=ownedTokens;
  showProgress("current");saveState();render();
}

function resetAchievementPlan() {
  dependencyNotice = "";
  allowOverBudget = false;

  if (
    buildMode !==
    "plan"
  ) {
    return;
  }

  selectedLevels = {
    ...budgetBaseLevels
  };

  unlockedAchievements = {
    ...budgetBaseUnlocked
  };

  updatePrerequisiteStates();

  saveState();

  render();

}


// =============================
// BUILD BUDGET
// =============================

function getTotalBudget() {

  return (
    budgetBaseCost +
    ownedTokens
  );

}


function getAvailableTokens() {

  if (
    buildMode ===
    "current"
  ) {

    return Infinity;

  }


  return (
    getTotalBudget() -
    calculateTotalCost()
  );

}




// =============================
// NEXT UPGRADE COSTS
// =============================

function calculateNextCosts() {

  let total = 0;


  achievements.forEach(
    achievement => {

      if (
        !isAvailable(
          achievement
        )
      ) {

        return;

      }


      const next =
        getNextCost(
          achievement
        );


      if (
        next !== null
      ) {

        total += next;

      }

    }
  );


  return total;

}


// =============================
// STAT VALUE PARSER
// =============================

function parseAchievementStatValue(
  value
) {

  // ---------------------------
  // NORMAL NUMBER = FLAT
  // ---------------------------

  if (
    typeof value === "number" &&
    Number.isFinite(value)
  ) {

    return {
      flat: value,
      percent: 0
    };

  }


  // ---------------------------
  // STRING
  // ---------------------------

  if (
    typeof value !== "string"
  ) {

    return null;

  }


  const normalized =
    value
      .trim()
      .replace(
        ",",
        "."
      );


  if (!normalized) {
    return null;
  }


  // ---------------------------
  // PERCENT
  // ---------------------------

  if (
    normalized.endsWith("%")
  ) {

    const parsed =
      Number(
        normalized.slice(
          0,
          -1
        )
      );


    if (
      !Number.isFinite(
        parsed
      )
    ) {

      return null;

    }


    return {
      flat: 0,
      percent: parsed
    };

  }


  // ---------------------------
  // NUMERIC STRING = FLAT
  // ---------------------------

  const parsed =
    Number(
      normalized
    );


  if (
    !Number.isFinite(
      parsed
    )
  ) {

    return null;

  }


  return {
    flat: parsed,
    percent: 0
  };
}


// =============================
// STATS
// =============================

export function
calculateAchievementStats(progress = { levels: selectedLevels, unlocked: unlockedAchievements }, definitions = achievements) {

  const totals = {

    general: {},

    elements: {
      Water: {},
      Fire: {},
      Earth: {},
      Electric: {}
    }

  };


  definitions.forEach(
    achievement => {

      const unlocked =
        progress.unlocked[
          achievement.name
        ] === true;


      if (!unlocked) {
        return;
      }


      const currentLevel =
        Number(progress.levels[achievement.name]) || 1;


      if (
        currentLevel < 1
      ) {
        return;
      }


      const levelData =
        achievement.levels.find(
          level =>
            level.level ===
            currentLevel
        );


      if (!levelData) {
        return;
      }


      let target =
        totals.general;


      if (
        achievement.scope ===
          "element" &&
        achievement.element
      ) {

        if (
          !totals.elements[
            achievement.element
          ]
        ) {

          totals.elements[
            achievement.element
          ] = {};

        }


        target =
          totals.elements[
            achievement.element
          ];

      }


      Object.entries(
        levelData.stats || {}
      ).forEach(
        ([stat, rawValue]) => {

          const parsed =
            parseAchievementStatValue(
              rawValue
            );


          if (!parsed) {

            console.warn(
              `Invalid achievement stat value: ${achievement.name} Lv${currentLevel} ${stat}`,
              rawValue
            );

            return;

          }


          if (!target[stat]) {

            target[stat] = {
              flat: 0,
              percent: 0
            };

          }


          target[
            stat
          ].flat +=
            parsed.flat;


          target[
            stat
          ].percent +=
            parsed.percent;

        }
      );

    }
  );


  return totals;
}

// =============================
// FORMAT NUMBER
// =============================

function formatNumber(
  number
) {

  return new Intl.NumberFormat(
    "en-US"
  ).format(
    number
  );

}


// =============================
// FORMAT ACHIEVEMENT STAT VALUE
// =============================

function formatAchievementStatValue(
  rawValue
) {

  const parsed =
    parseAchievementStatValue(
      rawValue
    );


  if (!parsed) {
    return "—";
  }


  if (
    parsed.percent !== 0
  ) {

    return `${
      parsed.percent > 0
        ? "+"
        : ""
    }${
      formatNumber(
        parsed.percent
      )
    }%`;

  }


  return `${
    parsed.flat > 0
      ? "+"
      : ""
  }${
    formatNumber(
      parsed.flat
    )
  }`;
}


// =============================
// GET ALL ACHIEVEMENT STAT KEYS
// =============================

function getAchievementStatKeys(
  achievement
) {

  const keys =
    new Set();


  (
    achievement.levels ||
    []
  )
    .forEach(
      level => {

        Object.keys(
          level.stats ||
          {}
        )
          .forEach(
            key => {
              keys.add(key);
            }
          );

      }
    );


  return [
    ...keys
  ];
}


// =============================
// RENDER BUDGET COMPARISON
// =============================

function renderAchievementPlanComparison(
  achievement,
  currentLevel,
  unlocked
) {

  if (
    buildMode !==
      "plan" ||
    !isAchievementChanged(
      achievement.name
    )
  ) {
    return "";
  }

  const base =
    getAchievementBaseState(
      achievement.name
    );

  const plannedLevel =
    unlocked
      ? currentLevel
      : 0;

  const baseCost =
    base.unlocked
      ? getCostForLevel(
          achievement,
          base.level
        )
      : 0;

  const plannedCost =
    unlocked
      ? getCostForLevel(
          achievement,
          plannedLevel
        )
      : 0;

  const costDelta =
    plannedCost -
    baseCost;

  const baseText =
    base.unlocked
      ? `Lv${base.level}`
      : "Locked";

  const plannedText =
    unlocked
      ? `Lv${plannedLevel}`
      : "Locked";

  return `
    <div class="achievement-plan-comparison">

      <span>
        Current → Planned
      </span>

      <strong>
        ${baseText}
        →
        ${plannedText}
      </strong>

      <em>
        ${costDelta >= 0 ? "+" : ""}${formatNumber(
          costDelta
        )} UR Tokens
      </em>

    </div>
  `;

}


// =============================
// RENDER ACHIEVEMENT BOOSTS
// =============================

function renderAchievementBoosts(
  achievement,
  currentLevel,
  unlocked
) {

  const statKeys =
    getAchievementStatKeys(
      achievement
    );


  if (
    statKeys.length === 0
  ) {
    return "";
  }


  // Gesperrte Achievements zeigen
  // eine Level-1-Vorschau.
  const displayLevel =
    unlocked &&
    currentLevel >= 1
      ? currentLevel
      : 1;


  const levelData =
    achievement.levels.find(
      level =>
        level.level ===
        displayLevel
    );


  const stats =
    levelData?.stats ||
    {};


  const chips =
    statKeys
      .map(
        stat => {

          const hasValue =
            Object.prototype
              .hasOwnProperty
              .call(
                stats,
                stat
              );


          const displayName =
            statNames[
              stat
            ] ||
            stat;


          const displayValue =
            hasValue
              ? formatAchievementStatValue(
                  stats[
                    stat
                  ]
                )
              : "—";


          return `
            <span
              class="achievement-boost-chip"
            >
              <span>
                ${displayName}
              </span>

              <strong>
                ${displayValue}
              </strong>
            </span>
          `;

        }
      )
      .join("");


  return `
    <div class="achievement-boosts">

      <span class="achievement-boosts-label">
        ${
          unlocked
            ? `Level ${displayLevel} Boost`
            : "Level 1 Preview"
        }
      </span>

      <div class="achievement-boost-list">
        ${chips}
      </div>

    </div>
  `;
}


// =============================
// RENDER STATS
// =============================

// Keep units separate: percentage deltas are percentage points, not relative growth.
export function compareAchievementStats(current, planned) {
  const keys = new Set([...Object.keys(current), ...Object.keys(planned)]);
  const rows = [];
  for (const key of keys) {
    for (const unit of ["flat", "percent"]) {
      const before = current[key]?.[unit] || 0;
      const after = planned[key]?.[unit] || 0;
      if (!before && !after) continue;
      const delta = Number((after - before).toFixed(8));
      rows.push({ key, unit, before, after, delta });
    }
  }
  return rows;
}

let changedStatsOnly = true;

function signedStat(value, unit) {
  return (value > 0 ? "+" : "") + formatNumber(value) +
    (unit === "percent" ? "%" : "");
}

function renderStatGroup(title, stats, baseline = null, scope = "general") {
  if (baseline) {
    const rows = compareAchievementStats(baseline, stats)
      .filter(row => !changedStatsOnly || row.delta !== 0);
    if (!rows.length) return "";
    return `
      <section class="achievement-stat-comparison-group stat-scope-${scope}">
        <h3>${title}</h3>
        <div class="achievement-stat-table-wrap">
          <table class="achievement-stat-table">
            <thead><tr><th scope="col">Stat</th><th scope="col">Current</th><th scope="col">Planned</th><th scope="col">Change</th></tr></thead>
            <tbody>${rows.map(row => `
              <tr><th scope="row">${statNames[row.key] || row.key}
                ${["attack","defense","hp"].includes(row.key) ? '<small>' + (row.unit === "flat" ? "Flat" : "%") + '</small>' : ""}
              </th><td>${signedStat(row.before,row.unit)}</td>
              <td>${signedStat(row.after,row.unit)}</td>
              <td class="${row.delta > 0 ? "stat-gain" : row.delta < 0 ? "stat-loss" : "stat-unchanged"}">${row.delta ? signedStat(row.delta,row.unit) : "—"}</td></tr>
            `).join("")}</tbody>
          </table>
        </div>
      </section>`;
  }
  const entries = Object.entries(stats).filter(([, value]) => value.flat || value.percent);
  if (!entries.length) return "";
  return `
    <div class="achievement-stat-group stat-scope-${scope}">
      <h3>${title}</h3>
      <div class="stats-grid">${entries.map(([key, stat]) => `
        <div class="stat-card">
          <span class="stat-name">${statNames[key] || key}</span>
          ${["flat","percent"].filter(unit => stat[unit] !== 0).map(unit =>
            `<span class="achievement-stat-value">${signedStat(stat[unit],unit)}</span>`
          ).join("")}
        </div>
      `).join("")}</div>
    </div>`;
}

function renderStats() {
  const container = document.getElementById("stats");
  if (!container) return;
  const planning = buildMode === "plan";
  const stats = calculateAchievementStats();
  const baseline = planning ? calculateAchievementStats(plannerState.current) : null;
  const groups = [["General · All Palmon", stats.general, baseline?.general, "general"],
    ...["Water","Fire","Earth","Electric"].map(element =>
      [element + " Palmon", stats.elements[element], baseline?.elements[element], element.toLowerCase()])];
  const html = groups.map(args => renderStatGroup(...args)).join("");
  container.innerHTML = (planning ? `
    <div class="achievement-stat-comparison-controls">
      <label><input id="achievement-changed-stats-only" type="checkbox" ${changedStatsOnly ? "checked" : ""}> Changed only</label>
      
    </div>` : "") + (html || `<div class="stat-card"><span class="stat-name">${planning && changedStatsOnly ? "No stat changes yet." : "No stats selected yet."}</span></div>`);
  document.getElementById("achievement-changed-stats-only")?.addEventListener("change", event => {
    changedStatsOnly = event.target.checked;
    renderStats();
  });
}

// =============================
// RENDER SUMMARY
// =============================

function renderSummary() {
  const cost = calculateTotalCost();
  const planning = buildMode === "plan";
  const balance = planning ? getAvailableTokens() : ownedTokens;
  const displayedCost = planning ? cost - budgetBaseCost : cost;
  document.getElementById("build-cost").textContent =
    `${formatNumber(Math.abs(displayedCost))} UR Tokens`;
  document.getElementById("achievement-cost-label").textContent =
    planning ? (displayedCost < 0 ? "Net refund" : "Net plan cost") : "Tokens invested";
  const available = document.getElementById("available-tokens");
  available.textContent = `${formatNumber(Math.abs(balance))} UR Tokens`;
  available.style.color = "";
  available.classList.toggle("budget-negative", planning && balance < 0);
  available.classList.toggle("budget-positive", planning && balance >= 0);
  document.getElementById("achievement-balance-label").textContent =
    balance < 0 ? "Needed" : "Available";
  document.getElementById("owned-tokens").value = ownedTokens;
  const overlay = document.getElementById("achievement-token-overlay");
  const netCost = cost - budgetBaseCost;
  overlay.hidden = !planning;
  overlay.classList.toggle("is-needed", balance < 0);
  document.getElementById("page-achievements").classList.toggle("has-token-overlay", planning);
  document.getElementById("achievement-overlay-label").textContent =
    balance < 0 ? "UR Tokens needed" : "UR Tokens available";
  document.getElementById("achievement-overlay-value").textContent = formatNumber(Math.abs(balance));
  document.getElementById("achievement-overlay-cost-label").textContent =
    netCost < 0 ? "Net refund" : "Net plan cost";
  document.getElementById("achievement-overlay-cost").textContent = formatNumber(Math.abs(netCost));
  document.getElementById("achievement-overlay-reset").disabled = !hasAchievementPlanChanges();
  document.getElementById("achievement-changed-filter").hidden = !planning;
  document.getElementById("achievement-budget-controls").hidden = !planning;
  document.getElementById("achievement-allow-over-budget").checked = allowOverBudget;
  document.getElementById("achievement-budget-note").textContent = allowOverBudget
    ? "Over-budget planning enabled. Red levels require extra tokens."
    : "Budget protection on. Red levels are visible but disabled. Refunds remain available.";
  for (const id of ["achievement-affordable-filter","achievement-over-budget-filter"]) document.getElementById(id).hidden = !planning;
  if (!planning && ["changed","affordable","over-budget"].includes(selectedFilter)) {
    selectedFilter = "all";
    document.querySelectorAll("#page-achievements .filter-button").forEach(button =>
      button.classList.toggle("active", button.dataset.filter === selectedFilter));
  }
  const complete = document.getElementById("achievements-complete-plan");
  if(complete){complete.hidden=!planning;complete.disabled=!hasAchievementPlanChanges()||balance<0;}
  const reset = document.getElementById("achievements-reset-plan-button");
  reset.hidden = !planning;
  reset.disabled = !hasAchievementPlanChanges();
  document.querySelectorAll("#page-achievements .build-mode-button").forEach(button => {
    const active = button.dataset.buildMode === buildMode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  document.getElementById("achievement-view-description").textContent = planning
    ? "Try upgrades or redistribute tokens without changing your current progress."
    : "Enter your actual in-game achievement levels and owned UR Tokens.";
  document.getElementById("achievement-stats-title").textContent =
    planning ? "Stat Comparison" : "Current Stats";
}

// =============================
// RENDER ACHIEVEMENTS
// =============================

function renderAchievements() {

  const container =
    document.getElementById(
      "achievements"
    );


  if (!container) {

    return;

  }


  container.innerHTML = "";
  const planning = buildMode === "plan";
  const progress = createAchievementBudgetSnapshot();
  const balance = getAvailableTokens();
  achievements.forEach(
    achievement => {

      const currentLevel =
        getLevel(
          achievement.name
        );


      const unlocked =
        unlockedAchievements[
          achievement.name
        ] === true;


      const prerequisiteMet =
        !achievement.prerequisite ||
        getLevel(
          achievement.prerequisite
        ) === 6;


      const available =
        isAvailable(
          achievement
        );


      const canMarkAsUnlocked = !unlocked && prerequisiteMet;

      const trulyLocked = !unlocked;
      const nextTransition = planning && unlocked && currentLevel < 6 ? evaluateAchievementTarget(achievements, progress, achievement.name, currentLevel + 1, balance) : null;
      if (selectedFilter === "affordable" && (!nextTransition || !nextTransition.affordable)) return;
      if (selectedFilter === "over-budget" && (!nextTransition || nextTransition.affordable)) return;
      if (selectedFilter === "changed" && !isAchievementChanged(achievement.name)) return;


      const planComparison =
        renderAchievementPlanComparison(
          achievement,
          currentLevel,
          unlocked
        );


      // -------------------------
      // FILTER
      // -------------------------

      if (
        selectedFilter ===
          "selected" &&
        !unlocked
      ) {

        return;

      }


      const filterAvailable =
        available ||
        canMarkAsUnlocked;


      if (
        selectedFilter ===
          "available" &&
        !filterAvailable
      ) {

        return;

      }


      if (
        selectedFilter ===
          "locked" &&
        !trulyLocked
      ) {

        return;

      }


      const row =
        document.createElement(
          "div"
        );


      row.className = "achievement";
      if (isAchievementChanged(achievement.name)) row.classList.add("achievement-changed");


      if (
        achievement.scope ===
          "element" &&
        achievement.element
      ) {

        row.classList.add(
          achievement.element
            .toLowerCase()
        );

      }


      if (!unlocked) {

        row.classList.add(
          "locked"
        );

      }

      else if (!available) {

        row.classList.add(
          "upgrade-locked"
        );

      }


      // -------------------------
      // SCOPE / META
      // -------------------------

      let scopeText =
        "All Palmon";


      let scopeClass =
        "general";


      if (
        achievement.scope ===
          "element" &&
        achievement.element
      ) {

        scopeText =
          `${achievement.element} Palmon`;


        scopeClass =
          achievement.element
            .toLowerCase();

      }


      let prerequisiteText =
        "";


      if (
        achievement.prerequisite
      ) {

        prerequisiteText =
          `Requires ${
            achievement.prerequisite
          } Lv. 6`;

      }


      // -------------------------
      // LEVEL BUTTONS
      // -------------------------

      let buttons = "";


      for (
        let level = 1;
        level <= 6;
        level++
      ) {

        const transition = planning && unlocked && level !== currentLevel ? evaluateAchievementTarget(achievements, progress, achievement.name, level, balance) : null;
        const blocked = planning && unlocked && level !== currentLevel && !canApplyAchievementTarget(transition, allowOverBudget);
        const disabled = !unlocked || blocked;
        const status = !transition ? "" : transition.cost < 0 ? "refund" : transition.cost > 0 ? transition.affordable ? "affordable" : "over-budget" : "";
        const buttonTitle = transition ? (transition.cost < 0 ? "Refund " + formatNumber(-transition.cost) : "Costs " + formatNumber(transition.cost)) + " UR Tokens · " + formatNumber(Math.abs(transition.remaining)) + (transition.remaining < 0 ? " needed" : " remaining") : unlocked && level > 1 && !prerequisiteMet ? "Automatically upgrades prerequisite achievements" : "";
        buttons += `
          <button type="button" class="level-button ${status ? "level-"+status : ""} ${unlocked && currentLevel === level ? "active" : ""}"
            data-name="${achievement.name}" data-level="${level}" aria-pressed="${unlocked && currentLevel === level}"
            ${disabled ? "disabled" : ""}
            ${buttonTitle ? `title="${buttonTitle}" aria-label="Level ${level}: ${buttonTitle}"` : ""}>
            ${level}
          </button>
        `;
      }

      // -------------------------
      // COST
      // -------------------------

      const nextCost =
        getNextCost(
          achievement
        );


      const budgetStatus = nextTransition ? `<span class="achievement-affordability ${nextTransition.affordable ? "is-affordable" : "is-over-budget"}">${nextTransition.affordable ? "Affordable" : formatNumber(-nextTransition.remaining) + " more needed"}</span>` : "";
      let costLabelText =
        "Status";


      let costText =
        "Locked";


      if (unlocked) {

        costLabelText =
          "Next Upgrade";


        costText =
          nextCost === null
            ? "MAX"
            : `${formatNumber(
                nextCost
              )} UR Tokens`;

      }


      // -------------------------
      // STATUS MESSAGE
      // -------------------------

      let lockMessage = "";


      if (!unlocked) {

        if (
          achievement.prerequisite &&
          !prerequisiteMet
        ) {

          // Die konkrete Voraussetzung steht
          // bereits oben im Meta-Bereich.
          lockMessage =
            "🔒 Locked";

        }

        else if (
          achievement.prerequisite
        ) {

          lockMessage =
            "🔒 Locked · Additional Palmon requirement not tracked";

        }

        else {

          lockMessage =
            "🔒 Locked · Mark as unlocked when available ingame";

        }

      }

      else if (
        achievement.prerequisite &&
        !prerequisiteMet
      ) {

        // Die konkrete Voraussetzung steht
        // bereits oben im Meta-Bereich.
        lockMessage =
          "✓ Unlocked · Prerequisite will be upgraded automatically";

      }


      // -------------------------
      // UNLOCK BUTTON
      // -------------------------

      let unlockButtonHTML =
        "";


      if (!unlocked) {

        unlockButtonHTML = `
          <button
            class="unlock-button"
            data-unlock="${
              achievement.name
            }"
            ${
              canMarkAsUnlocked
                ? ""
                : "disabled"
            }
          >
            Mark as Unlocked
          </button>
        `;

      }


      // -------------------------
      // HTML
      // -------------------------

      row.innerHTML = `

        <div class="achievement-details">

          <div class="achievement-name">
            ${achievement.name}
          </div>

          <div class="achievement-meta">

            <span
              class="
                achievement-scope
                ${scopeClass}
              "
            >
              ${scopeText}
            </span>

            ${
              prerequisiteText
                ? `
                  <span
                    class="
                      achievement-prerequisite
                    "
                  >
                    ${prerequisiteText}
                  </span>
                `
                : ""
            }

          </div>

          ${
            renderAchievementBoosts(
              achievement,
              currentLevel,
              unlocked
            )
          }

          ${planComparison}

          ${
            lockMessage
              ? `
                <div class="locked-text">
                  ${lockMessage}
                </div>
              `
              : ""
          }

          ${unlockButtonHTML}

        </div>


        <div class="achievement-level-controls">
          <div class="levels" role="group" aria-label="Achievement level">${buttons}</div>
        </div>


        <div class="achievement-cost">

          <span class="cost-label">
            ${costLabelText}
          </span>

          <span class="cost-value">
            ${costText}
          </span>
          ${budgetStatus}

        </div>

      `;


      container.appendChild(
        row
      );

    }
  );


  document.getElementById("achievement-empty-list").hidden = container.children.length !== 0;
  addLevelListeners();

  addUnlockListeners();

}


// =============================
// LEVEL BUTTON EVENTS
// =============================

function addLevelListeners() {
  document.querySelectorAll("#achievements .level-button").forEach(button => {
    button.addEventListener("click", () => {
      applyAchievementLevel(button.dataset.name, Number(button.dataset.level));
    });
  });
}

// =============================
// UNLOCK BUTTON EVENTS
// =============================

function addUnlockListeners() {

  document
    .querySelectorAll(
      ".unlock-button"
    )
    .forEach(
      button => {

        button.addEventListener(
          "click",
          () => {

            const achievementName =
              button.dataset.unlock;


            unlockAchievement(
              achievementName
            );

          }
        );

      }
    );

}


// =============================
// BUILD MODE
// =============================

function addBuildModeListeners() {
  document.getElementById("achievement-allow-over-budget").addEventListener("change", event => { allowOverBudget = event.target.checked; render(); });
  document.getElementById("achievements-complete-plan")?.addEventListener("click",completeAchievementPlan);
  document.getElementById("owned-tokens").addEventListener("input", event => {
    const value = Number(event.target.value);
    ownedTokens = Math.max(0, Number.isFinite(value) ? Math.floor(value) : 0);
    saveState();
    renderSummary();
    renderAchievements();
  });
  document.getElementById("achievements-reset-plan-button")
    .addEventListener("click", resetAchievementPlan);
  document.getElementById("achievement-overlay-reset").addEventListener("click", resetAchievementPlan);
  document.querySelectorAll("#page-achievements .build-mode-button").forEach(button => {
    button.addEventListener("click", () => {
      const view = button.dataset.buildMode;
      if (view === buildMode) return;
      showProgress(view);
      render();
    });
  });
}

// =============================
// FILTERS
// =============================

function addFilterListeners() {

  document
    .querySelectorAll(
      "#page-achievements .filter-button"
    )
    .forEach(
      button => {

        button.addEventListener(
          "click",
          () => {

            selectedFilter =
              button.dataset.filter;


            document
              .querySelectorAll(
                "#page-achievements .filter-button"
              )
              .forEach(
                filterButton => {

                  filterButton
                    .classList
                    .remove(
                      "active"
                    );

                }
              );


            button.classList.add(
              "active"
            );


            renderAchievements();

          }
        );

      }
    );

}


// =============================
// HELP MODAL
// =============================

function addHelpListeners() {

  const openButton =
    document.getElementById(
      "achievements-help-button"
    );


  const modal =
    document.getElementById(
      "achievements-help-modal"
    );


  const closeButton =
    document.getElementById(
      "achievements-help-close"
    );


  const backdrop =
    modal
      ? modal.querySelector(
          ".help-modal-backdrop"
        )
      : null;


  if (
    !openButton ||
    !modal
  ) {

    return;

  }


  function openHelp() {

    modal.classList.add(
      "open"
    );


    modal.setAttribute(
      "aria-hidden",
      "false"
    );


    document.body.style
      .overflow =
      "hidden";

  }


  function closeHelp() {

    modal.classList.remove(
      "open"
    );


    modal.setAttribute(
      "aria-hidden",
      "true"
    );


    document.body.style
      .overflow =
      "";

  }


  openButton.addEventListener(
    "click",
    openHelp
  );


  if (closeButton) {

    closeButton.addEventListener(
      "click",
      closeHelp
    );

  }


  if (backdrop) {

    backdrop.addEventListener(
      "click",
      closeHelp
    );

  }


  document.addEventListener(
    "keydown",
    event => {

      if (
        event.key === "Escape" &&
        modal.classList.contains(
          "open"
        )
      ) {

        closeHelp();

      }

    }
  );

}


// =============================
// RENDER EVERYTHING
// =============================

// Validate a complete optimizer target against the live actual snapshot and wallet.
export function applyAchievementOptimizerPlan(target) {
  if(!plannerState||!target||!target.levels||!target.unlocked)return false;
  const current=plannerState.current;
  for(const item of achievements){
    const name=item.name;
    if(Boolean(target.unlocked[name])!==Boolean(current.unlocked[name]))return false;
    if(target.unlocked[name]&&!item.levels.some(row=>row.level===target.levels[name]))return false;
  }
  const normalized=normalizeAchievementDependencies(achievements,target);
  if(achievements.some(item=>(normalized.levels[item.name]||0)!==(target.levels[item.name]||0)))return false;
  const delta=getAchievementProgressCost(achievements,normalized)-getAchievementProgressCost(achievements,current);
  if(delta>ownedTokens)return false;
  plannerState.planned=copyProgress(normalized);showProgress("plan");selectedFilter="all";saveState();render();
  document.querySelectorAll("#page-achievements .filter-button").forEach(button=>button.classList.toggle("active",button.dataset.filter==="all"));
  return true;
}

function render() {
  let notice = document.getElementById("achievement-dependency-notice");
  if (!notice) {
    notice = document.createElement("p");
    notice.id = "achievement-dependency-notice";
    notice.setAttribute("role", "status");
    document.getElementById("achievements").before(notice);
  }
  notice.textContent = dependencyNotice;
  notice.hidden = !dependencyNotice;

  renderSummary();

  renderStats();

  renderAchievements();

}
