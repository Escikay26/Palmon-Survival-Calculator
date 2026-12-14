import {
  loadBossPalmonState,
  saveBossPalmonState
} from "./storage.js";

let bossData = [];
let selectedBossId = "inkuisitor";
let bossStates = {};
let bossCurrent = {}, bossPlanned = {}, bossView = 'current';
const copyBoss = value => JSON.parse(JSON.stringify(value));

const STAT_LABELS = {
  attack: "Attack",
  defense: "Defense",
  hp: "HP",
  critRate: "Crit Rate",
  tenacity: "Tenacity",
  armigoMorale: "Armigo Morale",

  counterFire: "Counter Fire",
  counterWater: "Counter Water",
  counterElectric: "Counter Electric",
  counterEarth: "Counter Earth",

  finalDamage: "Final Damage",
  finalDamageTaken: "Final Damage Taken"
};

function getDefaultBossState() {
  return {
    level: 1,
    ascensionProgress: 0,
    skillLevels: {}
  };
}

function getCurrentBoss() {
  return bossData.find(
    boss => boss.id === selectedBossId
  ) || null;
}

function getCurrentState() {
  if (!bossStates[selectedBossId]) {
    bossStates[selectedBossId] =
      getDefaultBossState();
  }

  return bossStates[selectedBossId];
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-US")
    .format(value);
}

function formatPercent(value) {
  return `${value}%`;
}

function getStars(ascensionProgress) {
  return Math.floor(ascensionProgress / 5);
}

function getAscensionLabel(progress) {
  if (progress <= 0) {
    return "0★ 0/5";
  }

  const stars = Math.floor(progress / 5);
  const subLevel = progress % 5;

  if (subLevel === 0) {
    return `${stars}★`;
  }

  return `${stars}★ ${subLevel}/5`;
}

function getLevelFlatStats(boss, level) {
  const totals = {
    attack: 0,
    defense: 0,
    hp: 0
  };

  for (
    let gainedLevel = 2;
    gainedLevel <= level;
    gainedLevel++
  ) {
    const growth = boss.levelGrowth.find(
      range =>
        gainedLevel >= range.minLevel &&
        gainedLevel <= range.maxLevel
    );

    if (!growth) continue;

    totals.attack +=
      growth.perLevelIncrease.attack || 0;

    totals.defense +=
      growth.perLevelIncrease.defense || 0;

    totals.hp +=
      growth.perLevelIncrease.hp || 0;
  }

  return totals;
}

function getAscensionFlatStats(
  boss,
  progress
) {
  const totals = {
    attack: 0,
    defense: 0,
    hp: 0
  };

  for (
    let step = 1;
    step <= progress;
    step++
  ) {
    const tierIndex =
      Math.floor((step - 1) / 5);

    const tier =
      boss.ascensionTiers[tierIndex];

    if (!tier) continue;

    totals.attack +=
      tier.perStepFlatStats.attack || 0;

    totals.defense +=
      tier.perStepFlatStats.defense || 0;

    totals.hp +=
      tier.perStepFlatStats.hp || 0;
  }

  return totals;
}

function getTitanSealCost(
  boss,
  progress
) {
  let total = 0;

  for (
    let step = 1;
    step <= progress;
    step++
  ) {
    const tierIndex =
      Math.floor((step - 1) / 5);

    const tier =
      boss.ascensionTiers[tierIndex];

    if (tier) {
      total += tier.titanSealsPerStep || 0;
    }
  }

  return total;
}

function getAscensionPercentBonuses(
  boss,
  progress
) {
  const bonuses = new Map();

  boss.ascensionSteps
    .filter(step => step.progress <= progress)
    .forEach(step => {
      const effect = step.effect;

      if (
        !effect ||
        !effect.stat ||
        effect.unit !== "percent"
      ) {
        return;
      }

      const key = [
        effect.scope,
        effect.element || "general",
        effect.stat
      ].join(":");

      const existing = bonuses.get(key);

      if (effect.stacking === "replace") {
        bonuses.set(key, {
          ...effect,
          value: effect.value
        });

        return;
      }

      if (
        effect.stacking === "additive" &&
        existing
      ) {
        bonuses.set(key, {
          ...effect,
          value:
            existing.value + effect.value
        });

        return;
      }

      if (
        effect.stacking === "additive"
      ) {
        bonuses.set(key, {
          ...effect,
          value: effect.value
        });

        return;
      }

      bonuses.set(key, {
        ...effect,
        value: effect.value
      });
    });

  return [...bonuses.values()];
}

function getActiveSkillEffects(
  boss,
  state
) {
  const stars =
    getStars(state.ascensionProgress);

  const effects = [];
  const battleEffects = [];

  boss.skills.forEach(skill => {
    if (stars < skill.requiredStars) {
      return;
    }

    const selectedLevel = Math.max(
      skill.minLevelWhenUnlocked || 1,
      Number(
        state.skillLevels[skill.id]
      ) || 1
    );

    const levelData =
      skill.levels.find(
        level =>
          level.level === selectedLevel
      );

    if (
      !levelData ||
      !levelData.effect
    ) {
      return;
    }

    const effect = levelData.effect;

    if (
      effect.scope === "conditional" ||
      effect.type?.startsWith(
        "conditional"
      )
    ) {
      battleEffects.push({
        skillName: skill.name,
        description:
          effect.description
      });

      return;
    }

    if (effect.stat) {
      effects.push({
        ...effect,
        source: skill.name
      });
    }
  });

  return {
    effects,
    battleEffects
  };
}

function combinePercentBonuses(
  ascensionEffects,
  skillEffects
) {
  const totals = new Map();

  [
    ...ascensionEffects,
    ...skillEffects
  ].forEach(effect => {
    const key = [
      effect.scope,
      effect.element || "general",
      effect.stat
    ].join(":");

    const existing =
      totals.get(key);

    totals.set(key, {
      ...effect,
      value:
        (existing?.value || 0) +
        effect.value
    });
  });

  return [...totals.values()];
}

function getPaidSkillUpgradeCount(
  boss,
  state
) {
  const stars =
    getStars(state.ascensionProgress);

  return boss.skills.reduce(
    (total, skill) => {
      if (
        stars < skill.requiredStars
      ) {
        return total;
      }

      const level = Math.max(
        skill.minLevelWhenUnlocked || 1,
        Number(
          state.skillLevels[skill.id]
        ) || 1
      );

      return (
        total +
        Math.max(0, level - 1)
      );
    },
    0
  );
}

function getBloomstoneCost(
  boss,
  state
) {
  const paidUpgrades =
    getPaidSkillUpgradeCount(
      boss,
      state
    );

  const costs =
    boss.skillUpgradeCosts?.costs || [];

  return costs
    .slice(0, paidUpgrades)
    .reduce(
      (sum, cost) => sum + cost,
      0
    );
}

function getNextTitanSealCost(
  boss,
  state
) {
  const nextProgress =
    state.ascensionProgress + 1;

  if (
    nextProgress >
    boss.ascensionSteps.length
  ) {
    return null;
  }

  const tierIndex =
    Math.floor(
      (nextProgress - 1) / 5
    );

  const tier =
    boss.ascensionTiers[tierIndex];

  if (!tier) {
    return null;
  }

  return (
    tier.titanSealsPerStep || 0
  );
}

function getNextBloomstoneCost(
  boss,
  state
) {
  const paidUpgrades =
    getPaidSkillUpgradeCount(
      boss,
      state
    );

  const costs =
    boss.skillUpgradeCosts
      ?.costs || [];

  if (
    paidUpgrades >= costs.length
  ) {
    return null;
  }

  return costs[paidUpgrades];
}

function normalizeBossState(boss, input, base = null) {
  const state = { level: clamp(Math.floor(Number(input?.level)||1),1,boss.maxLevel), ascensionProgress:clamp(Math.floor(Number(input?.ascensionProgress)||0),0,boss.ascensionSteps.length), skillLevels:{} };
  if(base){state.level=Math.max(state.level,base.level);state.ascensionProgress=Math.max(state.ascensionProgress,base.ascensionProgress);}
  for(const skill of boss.skills){
    if(getStars(state.ascensionProgress)<skill.requiredStars)continue;
    state.skillLevels[skill.id]=clamp(Math.max(Math.floor(Number(input?.skillLevels?.[skill.id])||1),base?.skillLevels?.[skill.id]||1),1,skill.maxLevel);
  }
  return state;
}
function normalizeUnlockedSkills() {
  const boss=getCurrentBoss();if(boss)bossStates[boss.id]=normalizeBossState(boss,getCurrentState(),bossView==="plan"?bossCurrent[boss.id]:null);
}
function saveState() {
  for(const boss of bossData){
    const id=boss.id;
    if(bossView==="current"){
      const old=bossCurrent[id]||getDefaultBossState(), actual=normalizeBossState(boss,bossStates[id]);
      const target=bossPlanned[id]||old;
      const merged={level:target.level===old.level?actual.level:target.level,ascensionProgress:target.ascensionProgress===old.ascensionProgress?actual.ascensionProgress:target.ascensionProgress,skillLevels:{}};
      for(const skill of boss.skills){const k=skill.id;merged.skillLevels[k]=(target.skillLevels?.[k]||0)===(old.skillLevels?.[k]||0)?actual.skillLevels[k]:target.skillLevels?.[k];}
      bossCurrent[id]=actual;bossPlanned[id]=normalizeBossState(boss,merged,actual);
    }else bossPlanned[id]=normalizeBossState(boss,bossStates[id],bossCurrent[id]);
  }
  bossStates=copyBoss(bossView==="plan"?bossPlanned:bossCurrent);
  saveBossPalmonState({selectedBossId,bosses:bossCurrent,current:bossCurrent,planned:bossPlanned});
}
function loadState(){
  const saved=loadBossPalmonState();
  selectedBossId=bossData.some(b=>b.id===saved.selectedBossId)?saved.selectedBossId:bossData[0]?.id;
  bossCurrent=copyBoss(saved.current||saved.bosses||{});bossPlanned=copyBoss(saved.planned||bossCurrent);
  for(const boss of bossData){bossCurrent[boss.id]=normalizeBossState(boss,bossCurrent[boss.id]);bossPlanned[boss.id]=normalizeBossState(boss,bossPlanned[boss.id],bossCurrent[boss.id]);}
  bossStates=copyBoss(bossCurrent);saveState();
}

function renderBossSelector() {
  return `
    <div class="boss-selector">
      ${bossData.map(boss => `
        <button
          class="
            boss-selector-button
            ${
              boss.id === selectedBossId
                ? "active"
                : ""
            }
          "
          data-boss-id="${boss.id}"
          type="button"
        >
          ${boss.name}
        </button>
      `).join("")}
    </div>
  `;
}

function renderProgressControls(
  boss,
  state
) {
  return `
    <section
      class="boss-card boss-progress-card boss-art-${boss.element.toLowerCase()}"
    >
      ${["flapnir","oinkohm","inkuisitor","bogolem"].includes(boss.id)?`<img class="boss-watermark" src="./assets/bosses/${boss.id}.png" alt="" aria-hidden="true">`:""}
      <div class="boss-card-header">
        <div>
          <span
            class="
              boss-element-badge
              ${boss.element.toLowerCase()}
            "
          >
            ${boss.element}
          </span>

          <h3>${boss.name}</h3>
        </div>
      </div>

      <div class="boss-progress-grid">
        <div class="boss-control-group">
          <span class="boss-control-label">
            Boss Level
          </span>

          <div class="boss-stepper">
            <button
              type="button"
              data-level-change="-1"
            >
              −
            </button>

            <input
              id="boss-level-input"
              type="number"
              min="1"
              max="${boss.maxLevel}"
              value="${state.level}"
            >

            <button
              type="button"
              data-level-change="1"
            >
              +
            </button>
          </div>

          <span class="boss-control-hint">
            Max ${boss.maxLevel}
          </span>
        </div>

        <div class="boss-control-group">
          <span class="boss-control-label">
            Ascension
          </span>

          <div
            class="
              boss-stepper
              boss-ascension-stepper
            "
          >
            <button
              type="button"
              data-ascension-change="-1"
            >
              −
            </button>

            <strong>
              ${getAscensionLabel(
                state.ascensionProgress
              )}
            </strong>

            <button
              type="button"
              data-ascension-change="1"
            >
              +
            </button>
          </div>

          <span class="boss-control-hint">
            ${state.ascensionProgress}
            /
            ${boss.ascensionSteps.length}
            steps
          </span>
        </div>
      </div>
    </section>
  `;
}

function renderResourceSummary(
  boss,
  state
) {
  const nextTitanSealCost =
    getNextTitanSealCost(
      boss,
      state
    );

  const nextBloomstoneCost =
    getNextBloomstoneCost(
      boss,
      state
    );

  const paidUpgrades =
    getPaidSkillUpgradeCount(
      boss,
      state
    );

  return `
    <section class="boss-resource-grid">
      <div class="boss-resource-card">
        <span>
          <img class="game-resource-icon" src="./assets/resources/titan-seal.png" alt=""> Next Ascension Upgrade
        </span>

        <strong>
          ${
            nextTitanSealCost === null
              ? "MAX"
              : `${formatNumber(
                  nextTitanSealCost
                )} Titan Seals`
          }
        </strong>

        <small>
          Cost of the next Ascension step
        </small>
      </div>

      <div class="boss-resource-card">
        <span>
          <img class="game-resource-icon" src="./assets/resources/bloomstone.png" alt=""> Next Skill Upgrade
        </span>

        <strong>
          ${
            nextBloomstoneCost === null
              ? "MAX"
              : `${formatNumber(
                  nextBloomstoneCost
                )} Bloomstones`
          }
        </strong>

        <small>
          Cost of the next paid Skill upgrade
        </small>
      </div>

      <div class="boss-resource-card">
        <span>
          Paid Skill Upgrades
        </span>

        <strong>
          ${paidUpgrades}
          /
          ${
            boss.skillUpgradeCosts
              ?.paidUpgradeCountMax ||
            20
          }
        </strong>

        <small>
          Level 1 is free
        </small>
      </div>
    </section>
  `;
}

function renderSkills(
  boss,
  state
) {
  const stars =
    getStars(state.ascensionProgress);

  return `
    <section class="boss-card">
      <div class="boss-card-header">
        <div>
          <h3>Skills</h3>

          <p>
            Unlocked Skills automatically
            start at Level 1.
          </p>
        </div>
      </div>

      <div class="boss-skills">
        ${boss.skills.map(skill => {
          const unlocked =
            stars >= skill.requiredStars;

          const currentLevel =
            unlocked
              ? Math.max(
                  1,
                  Number(
                    state.skillLevels[
                      skill.id
                    ]
                  ) || 1
                )
              : 0;

          const currentData =
            unlocked
              ? skill.levels.find(
                  level =>
                    level.level ===
                    currentLevel
                )
              : null;

          return `
            <div
              class="
                boss-skill
                ${unlocked ? "" : "locked"}
              "
            >
              <div class="boss-skill-info">
                <div>
                  <h4>
                    ${skill.name}
                  </h4>

                  <span>
                    Requires ${skill.requiredStars}★
                  </span>
                </div>

                <strong>
                  ${
                    unlocked
                      ? `Lv. ${currentLevel}/5`
                      : "Locked"
                  }
                </strong>
              </div>

              <div class="boss-skill-levels">
                ${[1, 2, 3, 4, 5].map(level => `
                  <button
                    type="button"
                    class="boss-skill-level ${
                      currentLevel === level
                        ? "active"
                        : ""
                    }"
                    data-skill-id="${skill.id}"
                    data-skill-level="${level}"
                    ${unlocked ? "" : "disabled"}
                  >
                    ${level}
                  </button>
                `).join("")}
              </div>

              <p class="boss-skill-description">
                ${
                  unlocked
                    ? currentData
                        ?.effect
                        ?.description ||
                      "No effect data available."
                    : `Unlocks at ${skill.requiredStars}★.`
                }
              </p>
            </div>
          `;
        }).join("")}
      </div>
    </section>
  `;
}

function renderBonusList(
  title,
  items,
  emptyText
) {
  return `
    <div class="boss-bonus-column">
      <h4>${title}</h4>

      <div class="boss-bonus-list">
        ${
          items.length > 0
            ? items.map(item => `
                <div
                  class="
                    boss-bonus-row
                  "
                >
                  <span>
                    ${item.label}
                  </span>

                  <strong>
                    ${item.value}
                  </strong>
                </div>
              `).join("")
            : `
              <p class="boss-empty-text">
                ${emptyText}
              </p>
            `
        }
      </div>
    </div>
  `;
}

function renderBonuses(
  boss,
  state
) {
  const levelStats =
    getLevelFlatStats(
      boss,
      state.level
    );

  const ascensionStats =
    getAscensionFlatStats(
      boss,
      state.ascensionProgress
    );

  const ascensionEffects =
    getAscensionPercentBonuses(
      boss,
      state.ascensionProgress
    );

  const skillData =
    getActiveSkillEffects(
      boss,
      state
    );

  const percentEffects =
    combinePercentBonuses(
      ascensionEffects,
      skillData.effects
    );

  const generalItems = [
    {
      label: "Attack",
      value:
        `+${formatNumber(
          levelStats.attack +
          ascensionStats.attack
        )}`
    },
    {
      label: "Defense",
      value:
        `+${formatNumber(
          levelStats.defense +
          ascensionStats.defense
        )}`
    },
    {
      label: "HP",
      value:
        `+${formatNumber(
          levelStats.hp +
          ascensionStats.hp
        )}`
    }
  ];

  percentEffects
    .filter(
      effect =>
        effect.scope === "general"
    )
    .forEach(effect => {
      const value =
        effect.value > 0
          ? `+${formatPercent(
              effect.value
            )}`
          : formatPercent(
              effect.value
            );

      generalItems.push({
        label:
          STAT_LABELS[effect.stat] ||
          effect.stat,

        value
      });
    });

  const elementItems =
    percentEffects
      .filter(
        effect =>
          effect.scope === "element" &&
          effect.element ===
            boss.element
      )
      .map(effect => {
        const value =
          effect.value > 0
            ? `+${formatPercent(
                effect.value
              )}`
            : formatPercent(
                effect.value
              );

        return {
          label:
            STAT_LABELS[effect.stat] ||
            effect.stat,

          value
        };
      });

  return `
    <section class="boss-card">
      <div class="boss-card-header">
        <div>
          <h3>${bossView === 'plan' ? 'Planned' : 'Current'} Bonuses</h3>

          <p>
            General bonuses apply to all Palmon
            in the Squad.
            ${boss.element} bonuses apply only
            to ${boss.element} Palmon.
          </p>
        </div>
      </div>

      <div class="boss-bonus-grid">
        ${renderBonusList(
          "General · All Palmon",
          generalItems,
          "No general bonuses."
        )}

        ${renderBonusList(
          `${boss.element} Palmon`,
          elementItems,
          `No ${boss.element}-specific bonuses.`
        )}
      </div>

      <div class="boss-battle-effects">
        <h4>Battle Effects</h4>

        ${
          skillData
            .battleEffects
            .length > 0
            ? skillData
                .battleEffects
                .map(effect => `
                  <div
                    class="
                      boss-battle-effect
                    "
                  >
                    <strong>
                      ${effect.skillName}
                    </strong>

                    <span>
                      ${effect.description}
                    </span>
                  </div>
                `).join("")
            : `
              <p class="boss-empty-text">
                No active conditional
                battle effects.
              </p>
            `
        }
      </div>
    </section>
  `;
}
function renderBossPlanning(boss,state) {
  const base = bossCurrent[boss.id] || getDefaultBossState();
  const planning = bossView === "plan";
  const before = getBossPalmonBonuses(boss,base), after = getBossPalmonBonuses(boss,state);
  const tables = [["All Palmon",before.general,after.general],...new Set([...Object.keys(before.elements),...Object.keys(after.elements)])].slice(0,1);
  for (const element of new Set([...Object.keys(before.elements),...Object.keys(after.elements)])) tables.push([element,before.elements[element]||{},after.elements[element]||{}]);
  const rows = tables.flatMap(([scope,a,b]) => [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(stat => ["flat","percent"].map(unit => {
    const x=a[stat]?.[unit]||0,y=b[stat]?.[unit]||0,d=Number((y-x).toFixed(6)),suffix=unit==="percent"?"%":"";
    return x===y ? "" : `<tr><th>${scope} · ${STAT_LABELS[stat]||stat}</th><td>${formatNumber(x)}${suffix}</td><td>${formatNumber(y)}${suffix}</td><td>${d>0?"+":""}${formatNumber(d)}${suffix}</td></tr>`;
  }))).join("");
  return `<section class="shared-planner"><div class="build-mode-toggle"><button type="button" data-boss-view="current" class="build-mode-button ${!planning?"active":""}">Current Progress</button><button type="button" data-boss-view="plan" class="build-mode-button ${planning?"active":""}">Upgrade Plan</button></div>
  ${planning?`<p>Preview targets. No resource refunds are assumed.</p><div class="shared-plan-actions"><button type="button" data-boss-reset-plan>Reset Plan</button><button type="button" data-boss-complete>Mark as Completed</button></div><p>Titan Seals: ${formatNumber(getTitanSealCost(boss,state.ascensionProgress)-getTitanSealCost(boss,base.ascensionProgress))} additional · Bloomstone: ${formatNumber(getBloomstoneCost(boss,state)-getBloomstoneCost(boss,base))} additional</p><div class="shared-table-scroll"><table class="shared-comparison"><thead><tr><th>Stat</th><th>Current</th><th>Planned</th><th>Change</th></tr></thead><tbody>${rows||'<tr><td colspan="4">No stat changes.</td></tr>'}</tbody></table></div>`:""}</section>`;
}
function render() {
  const root =
    document.getElementById(
      "boss-palmon-root"
    );

  if (!root) return;

  const boss = getCurrentBoss();
  let state = getCurrentState();

  if (!boss) {
    root.innerHTML =
      "<p>Could not load Boss Palmon data.</p>";

    return;
  }

  normalizeUnlockedSkills();
  state = getCurrentState();

  root.innerHTML = `
    ${renderBossPlanning(boss, state)}
    ${renderBossSelector()}

    ${renderBonuses(
      boss,
      state
    )}

    ${renderProgressControls(
      boss,
      state
    )}

    ${renderResourceSummary(
      boss,
      state
    )}

    ${renderSkills(
      boss,
      state
    )}
  `;

  addBossListeners();
}

function changeLevel(amount) {
  const boss = getCurrentBoss();
  const state = getCurrentState();

  if (!boss) return;

  state.level = clamp(
    state.level + amount,
    1,
    boss.maxLevel
  );

  saveState();
  render();
}

function changeAscension(amount) {
  const boss = getCurrentBoss();
  const state = getCurrentState();

  if (!boss) return;

  state.ascensionProgress =
    clamp(
      state.ascensionProgress +
        amount,
      0,
      boss.ascensionSteps.length
    );

  normalizeUnlockedSkills();
  saveState();
  render();
}

function addBossListeners() {
  document.querySelectorAll("[data-boss-view]").forEach(button=>button.addEventListener("click",()=>{
    bossView=button.dataset.bossView; bossStates=copyBoss(bossView==="plan"?bossPlanned:bossCurrent); normalizeUnlockedSkills();render();
  }));
  document.querySelector("[data-boss-reset-plan]")?.addEventListener("click",()=>{bossStates=copyBoss(bossCurrent);saveState();render();});
  document.querySelector("[data-boss-complete]")?.addEventListener("click",()=>{if(!confirm("Confirm all planned Boss Palmon upgrades in game?"))return;bossCurrent=copyBoss(bossStates);bossPlanned=copyBoss(bossStates);bossView="current";saveState();render();});
  document
    .querySelectorAll(
      ".boss-selector-button"
    )
    .forEach(button => {
      button.addEventListener(
        "click",
        () => {
          selectedBossId =
            button.dataset.bossId;

          normalizeUnlockedSkills();
          saveState();
          render();
        }
      );
    });

  document
    .querySelectorAll(
      "[data-level-change]"
    )
    .forEach(button => {
      button.addEventListener(
        "click",
        () => {
          changeLevel(
            Number(
              button.dataset.levelChange
            )
          );
        }
      );
    });

  const levelInput =
    document.getElementById(
      "boss-level-input"
    );

  if (levelInput) {
    levelInput.addEventListener(
      "change",
      event => {
        const boss =
          getCurrentBoss();

        const state =
          getCurrentState();

        if (!boss) return;

        state.level = clamp(
          Math.floor(
            Number(
              event.target.value
            ) || 1
          ),
          1,
          boss.maxLevel
        );

        saveState();
        render();
      }
    );
  }

  document
    .querySelectorAll(
      "[data-ascension-change]"
    )
    .forEach(button => {
      button.addEventListener(
        "click",
        () => {
          changeAscension(
            Number(
              button.dataset
                .ascensionChange
            )
          );
        }
      );
    });

  document
    .querySelectorAll(
      ".boss-skill-level"
    )
    .forEach(button => {
      button.addEventListener(
        "click",
        () => {
          const boss =
            getCurrentBoss();

          const state =
            getCurrentState();

          if (!boss) return;

          const skillId =
            button.dataset.skillId?.trim();

          const targetLevel =
            Number(
              button.dataset.skillLevel
            );

          const skill =
            boss.skills.find(
              item =>
                item.id === skillId
            );

          if (!skill) {
            console.error(
              "Skill not found:",
              skillId
            );

            return;
          }

          const stars =
            getStars(
              state.ascensionProgress
            );

          if (
            stars <
            skill.requiredStars
          ) {
            return;
          }

          state.skillLevels[
            skill.id
          ] = clamp(
            targetLevel,
            1,
            skill.maxLevel
          );

          saveState();
          render();
        }
      );
    });
}

export function getBossPalmonBonuses(boss = getCurrentBoss(), state = bossCurrent[boss?.id] || getDefaultBossState()) {


  const createResult = () => ({
    general: {},
    elements: {},
    battleEffects: []
  });


  const result =
    createResult();


  if (
    !boss ||
    !state
  ) {

    return result;

  }


  const addBonus = (
    target,
    stat,
    value,
    unit
  ) => {

    const numericValue =
      Number(value) || 0;


    if (
      !stat ||
      numericValue === 0
    ) {

      return;

    }


    if (!target[stat]) {

      target[stat] = {
        flat: 0,
        percent: 0
      };

    }


    if (
      unit === "flat"
    ) {

      target[stat].flat +=
        numericValue;

    }

    else {

      target[stat].percent +=
        numericValue;

    }

  };


  // =============================
  // FLAT STATS
  // =============================

  const levelStats =
    getLevelFlatStats(
      boss,
      state.level
    );


  const ascensionStats =
    getAscensionFlatStats(
      boss,
      state.ascensionProgress
    );


  [
    "attack",
    "defense",
    "hp"
  ].forEach(
    stat => {

      addBonus(
        result.general,
        stat,
        (
          Number(
            levelStats[stat]
          ) || 0
        ) +
        (
          Number(
            ascensionStats[stat]
          ) || 0
        ),
        "flat"
      );

    }
  );


  // =============================
  // PERCENT EFFECTS
  // =============================

  const ascensionEffects =
    getAscensionPercentBonuses(
      boss,
      state.ascensionProgress
    );


  const skillData =
    getActiveSkillEffects(
      boss,
      state
    );


  const percentEffects =
    combinePercentBonuses(
      ascensionEffects,
      skillData.effects
    );


  percentEffects.forEach(
    effect => {

      if (
        !effect?.stat
      ) {

        return;

      }


      if (
        effect.scope ===
        "general"
      ) {

        addBonus(
          result.general,
          effect.stat,
          effect.value,
          effect.unit ||
            "percent"
        );

        return;

      }


      if (
        effect.scope ===
          "element" &&
        effect.element
      ) {

        if (
          !result.elements[
            effect.element
          ]
        ) {

          result.elements[
            effect.element
          ] = {};

        }


        addBonus(
          result.elements[
            effect.element
          ],
          effect.stat,
          effect.value,
          effect.unit ||
            "percent"
        );

      }

    }
  );


  result.battleEffects =
    skillData.battleEffects;


  return result;

}
export async function initBossPalmonSystem() {
  try {
    const response =
      await fetch(
        "./data/boss-palmon.json"
      );

    if (!response.ok) {
      throw new Error(
        `Could not load boss-palmon.json (${response.status})`
      );
    }

    const data =
      await response.json();

    bossData =
      data.bosses || [];

    loadState();
    render();
  }
  catch (error) {
    console.error(
      "Could not load Boss Palmon data.",
      error
    );
  }
}
