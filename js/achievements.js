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
    plannerState.planned = planned;
    lastCurrentSnapshot = copyProgress(snapshot);
  } else {
    plannerState.planned = snapshot;
  }
  plannerState.ownedTokens = ownedTokens;
  saveAchievementPlannerState(plannerState);
}

function showProgress(view) {
  buildMode = view;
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
  ownedTokens = plannerState.ownedTokens;
  showProgress("current");
}

// =============================
// AVAILABILITY
// =============================

function isAvailable(
  achievement
) {
  const unlocked =
    unlockedAchievements[
      achievement.name
    ] === true;

  if (!unlocked) {
    return false;
  }

  if (!achievement.prerequisite) {
    return true;
  }

  return (
    getLevel(
      achievement.prerequisite
    ) === 6
  );
}


// =============================
// CURRENT LEVEL
// =============================

function getLevel(
  name
) {

  return (
    selectedLevels[name] ||
    0
  );

}


// =============================
// PREREQUISITE STATES
// =============================

function updatePrerequisiteStates() {

  achievements.forEach(
    achievement => {

      const unlocked =
        unlockedAchievements[
          achievement.name
        ] === true;


      if (!unlocked) {

        return;

      }


      // Ein freigeschaltetes
      // Achievement ist immer
      // mindestens Level 1.
      if (
        getLevel(
          achievement.name
        ) < 1
      ) {

        selectedLevels[
          achievement.name
        ] = 1;

      }


      if (
        !achievement.prerequisite
      ) {

        return;

      }


      const prerequisiteLevel =
        getLevel(
          achievement.prerequisite
        );


      // Sinkt die Voraussetzung
      // wieder unter Level 6,
      // fällt das Achievement
      // auf Level 1 zurück.
      if (
        prerequisiteLevel < 6 &&
        getLevel(
          achievement.name
        ) > 1
      ) {

        selectedLevels[
          achievement.name
        ] = 1;

      }

    }
  );

}


// =============================
// UNLOCK
// =============================

function unlockAchievement(
  achievementName
) {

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

function getNextCost(
  achievement
) {

  const currentLevel =
    getLevel(
      achievement.name
    );


  if (
    currentLevel >= 6
  ) {

    return null;

  }


  const nextLevel =
    currentLevel + 1;


  const data =
    achievement.levels.find(
      level =>
        level.level ===
        nextLevel
    );


  return (
    data
      ? data.cost
      : null
  );

}


// =============================
// TOTAL COST
// =============================

function calculateTotalCost() {

  return achievements.reduce(
    (
      total,
      achievement
    ) => {

      return (
        total +
        getAchievementCost(
          achievement
        )
      );

    },
    0
  );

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


function resetAchievementPlan() {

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


function canAffordLevel() {
  // A plan may exceed the currently owned UR Tokens.
  return true;
}

function getMissingTokens() {
  return 0;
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
calculateAchievementStats() {

  const totals = {

    general: {},

    elements: {
      Water: {},
      Fire: {},
      Earth: {},
      Electric: {}
    }

  };


  achievements.forEach(
    achievement => {

      const unlocked =
        unlockedAchievements[
          achievement.name
        ] === true;


      if (!unlocked) {
        return;
      }


      const currentLevel =
        getLevel(
          achievement.name
        );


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

function renderStatGroup(
  title,
  stats
) {

  const entries =
    Object.entries(
      stats
    ).filter(
      ([, value]) => {

        return (
          value.flat !== 0 ||
          value.percent !== 0
        );

      }
    );


  if (
    entries.length === 0
  ) {

    return "";

  }


  let cards = "";


  entries.forEach(
    ([key, stat]) => {

      let valueHTML = "";


      if (
        stat.flat !== 0
      ) {

        valueHTML += `
          <span class="stat-value">
            ${
              stat.flat > 0
                ? "+"
                : ""
            }${
              formatNumber(
                stat.flat
              )
            }
          </span>
        `;

      }


      if (
        stat.percent !== 0
      ) {

        valueHTML += `
          <span class="stat-percent">
            ${
              stat.percent > 0
                ? "+"
                : ""
            }${stat.percent}%
          </span>
        `;

      }


      cards += `
        <div class="stat-card">

          <span class="stat-name">
            ${
              statNames[key] ||
              key
            }
          </span>

          ${valueHTML}

        </div>
      `;

    }
  );


  return `
    <div class="achievement-stat-group">

      <h3>
        ${title}
      </h3>

      <div class="stats-grid">
        ${cards}
      </div>

    </div>
  `;

}

function renderStats() {

  const container =
    document.getElementById(
      "stats"
    );


  if (!container) {

    return;

  }


  const stats =
    calculateAchievementStats();


  const html = `

    ${renderStatGroup(
      "General · All Palmon",
      stats.general
    )}

    ${renderStatGroup(
      "Water Palmon",
      stats.elements.Water
    )}

    ${renderStatGroup(
      "Fire Palmon",
      stats.elements.Fire
    )}

    ${renderStatGroup(
      "Earth Palmon",
      stats.elements.Earth
    )}

    ${renderStatGroup(
      "Electric Palmon",
      stats.elements.Electric
    )}

  `;


  if (
    html.trim() === ""
  ) {

    container.innerHTML = `
      <div class="stat-card">

        <span class="stat-name">
          No stats selected yet.
        </span>

      </div>
    `;

    return;

  }


  container.innerHTML =
    html;

}


// =============================
// RENDER SUMMARY
// =============================

function renderSummary() {
  const cost = calculateTotalCost();
  const planning = buildMode === "plan";
  const balance = planning ? getAvailableTokens() : ownedTokens;
  document.getElementById("build-cost").textContent =
    `${formatNumber(planning ? cost - budgetBaseCost : cost)} UR Tokens`;
  document.getElementById("achievement-cost-label").textContent =
    planning ? "Net plan cost" : "Tokens invested";
  const available = document.getElementById("available-tokens");
  available.textContent = `${formatNumber(Math.abs(balance))} UR Tokens`;
  available.style.color = balance < 0 ? "#ef7777" : "";
  document.getElementById("achievement-balance-label").textContent =
    balance < 0 ? "Needed" : "Available";
  document.getElementById("owned-tokens").value = ownedTokens;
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
    planning ? "Planned Stats" : "Current Stats";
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


  container.innerHTML =
    "";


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

      const trulyLocked =
        !unlocked;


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


      row.className =
        "achievement";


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

        const affordable =
          canAffordLevel(
            achievement,
            level
          );


        const disabled =
          !available ||
          !affordable;


        let buttonTitle =
          "";


        if (
          available &&
          !affordable
        ) {

          const missingTokens =
            getMissingTokens(
              achievement,
              level
            );


          buttonTitle =
            `Not enough UR Tokens · Need ${formatNumber(
              missingTokens
            )} more`;

        }


        buttons += `
          <button
            class="
              level-button
              ${
                unlocked &&
                currentLevel ===
                  level
                  ? "active"
                  : ""
              }

              ${
                !affordable &&
                available
                  ? "unaffordable"
                  : ""
              }
            "
            data-name="${
              achievement.name
            }"
            data-level="${level}"
            ${
              disabled
                ? "disabled"
                : ""
            }
            ${
              buttonTitle
                ? `title="${buttonTitle}"`
                : ""
            }
          >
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
          "✓ Unlocked · Upgrade locked";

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

        <div>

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


        <div class="levels">
          ${buttons}
        </div>


        <div class="achievement-cost">

          <span class="cost-label">
            ${costLabelText}
          </span>

          <span class="cost-value">
            ${costText}
          </span>

        </div>

      `;


      container.appendChild(
        row
      );

    }
  );


  addLevelListeners();

  addUnlockListeners();

}


// =============================
// LEVEL BUTTON EVENTS
// =============================

function addLevelListeners() {

  document
    .querySelectorAll(
      ".level-button"
    )
    .forEach(
      button => {

        button.addEventListener(
          "click",
          () => {

            const name =
              button.dataset.name;


            const level =
              Number(
                button.dataset.level
              );


            const achievement =
              achievements.find(
                item =>
                  item.name ===
                  name
              );


            if (!achievement) {

              return;

            }


            if (
              !isAvailable(
                achievement
              )
            ) {

              return;

            }


            if (
              !canAffordLevel(
                achievement,
                level
              )
            ) {

              return;

            }


            selectedLevels[
              name
            ] = level;


            updatePrerequisiteStates();

            saveState();

            render();

          }
        );

      }
    );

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
  document.getElementById("owned-tokens").addEventListener("input", event => {
    const value = Number(event.target.value);
    ownedTokens = Math.max(0, Number.isFinite(value) ? Math.floor(value) : 0);
    saveState();
    renderSummary();
  });
  document.getElementById("achievements-reset-plan-button")
    .addEventListener("click", resetAchievementPlan);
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
      ".filter-button"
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
                ".filter-button"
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

function render() {

  renderSummary();

  renderStats();

  renderAchievements();

}
