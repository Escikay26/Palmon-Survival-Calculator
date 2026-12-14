import {
  loadEquipmentState,
  saveEquipmentState,
  loadTeamState
} from "./storage.js";

import {
  EQUIPMENT_MAX_LEVEL,
  EQUIPMENT_MAX_ASCENSION,
  EQUIPMENT_STAT_NAMES,
  getEquipmentDefinition,
  getEquipmentDefinitionByCategoryAndRarity,
  getEquipmentStats,
  getEquipmentAscensionLabel,
  getEquipmentEnhancementCostForLevel,
  getEquipmentAscensionCostForLevel,
  getEquipmentEnhancementStepCost,
  getEquipmentAscensionStepCost,
  normalizeEquipmentLevel,
  normalizeEquipmentAscension
} from "./palmon-equipment.js";


// ========================================
// STATE
// ========================================

let equipmentData = null;

let palmonNameById = {};

let items = [];
let currentItems = [];
let plannedItems = [];
let archivedCurrentItems = [];
let archivedPlannedItems = [];

let buildMode =
  "unlimited";

let temperitCounts = {
  large: 0,
  medium: 0,
  small: 0
};

let ownedOpusPearls = 0;

let budgetBaseCost = {
  enhancementXp: 0,
  opusPearls: 0
};

let budgetBaseItems = {};

let nextInstanceId = 1;

let equipmentPickerOpen = false;
let allowEquipmentOverBudget = false;
let selectedItemId = null;
const openEnhancementIds = new Set();

let budgetWarning = "";

let selectedEquipmentFilter =
  "all";

let collapsedItemIds =
  new Set();

let collapsedCategoryIds =
  new Set();


// ========================================
// FORMAT
// ========================================

function formatNumber(
  number
) {
  return new Intl.NumberFormat(
    "en-US",
    {
      maximumFractionDigits: 2
    }
  ).format(
    number
  );
}


function formatMainStatValue(
  stat
) {
  if (
    stat.unit ===
    "percent"
  ) {
    return `${formatNumber(
      stat.value
    )}%`;
  }

  return formatNumber(
    stat.value
  );
}


function formatSignedNumber(
  value,
  suffix = ""
) {
  const number =
    Number(value) || 0;

  const prefix =
    number > 0
      ? "+"
      : "";

  return `${prefix}${formatNumber(
    number
  )}${suffix}`;
}


function formatEffectValue(
  effect
) {
  const value =
    Number(
      effect.value
    ) || 0;

  const prefix =
    value > 0
      ? "+"
      : "";

  if (
    effect.unit ===
    "percent"
  ) {
    return `${prefix}${formatNumber(
      value
    )}%`;
  }

  return `${prefix}${formatNumber(
    value
  )}`;
}


// ========================================
// INITIALIZE
// ========================================

export async function
initEquipmentSystem() {
  const root =
    document.getElementById(
      "equipment-root"
    );

  if (!root) {
    return;
  }

  try {
    const [
      equipmentResponse,
      palmonResponse
    ] =
      await Promise.all([
        fetch(
          "./data/equipment.json"
        ),
        fetch(
          "./data/palmons.json"
        )
      ]);

    if (
      !equipmentResponse.ok ||
      !palmonResponse.ok
    ) {
      throw new Error(
        "Could not load Equipment planner data."
      );
    }

    equipmentData =
      await equipmentResponse.json();

    const palmonData =
      await palmonResponse.json();

    palmonNameById =
      Object.fromEntries(
        (
          palmonData.palmons ||
          []
        ).map(
          palmon => [
            palmon.id,
            palmon.name
          ]
        )
      );

    loadSavedState();

    addHelpListeners();

    window.addEventListener(
      "palmon-team-state-changed",
      render
    );

    render();
  }

  catch (error) {
    console.error(
      "Could not load equipment data.",
      error
    );

    root.innerHTML = `
      <div class="equipment-error">
        Equipment data could not be loaded.
      </div>
    `;
  }
}


// ========================================
// SAVE / LOAD
// ========================================

function copyInventory(inventory) {
  return inventory.map(item => ({ ...item }));
}

export function reconcileEquipmentPlan(previous, current, planned) {
  const old = new Map(previous.map(item => [item.instanceId, item]));
  const targets = new Map(planned.map(item => [item.instanceId, item]));
  return current.map(item => {
    const base = old.get(item.instanceId);
    const target = targets.get(item.instanceId);
    if (!base || !target || base.equipmentId !== item.equipmentId) return { ...item };
    return {
      ...item,
      enhancementLevel: target.enhancementLevel === base.enhancementLevel
        ? item.enhancementLevel : Math.max(item.enhancementLevel, target.enhancementLevel),
      ascensionLevel: target.ascensionLevel === base.ascensionLevel
        ? item.ascensionLevel : Math.max(item.ascensionLevel, target.ascensionLevel)
    };
  });
}

function refreshEquipmentBaseline() {
  budgetBaseItems = Object.fromEntries(currentItems.map(item => [item.instanceId, {
    enhancementLevel: item.enhancementLevel, ascensionLevel: item.ascensionLevel
  }]));
  budgetBaseCost = currentItems.reduce((total, item) => {
    const cost = getItemCost(item);
    total.enhancementXp += cost.enhancementXp;
    total.opusPearls += cost.opusPearls;
    return total;
  }, { enhancementXp: 0, opusPearls: 0 });
}

function saveState() {
  if (buildMode === "unlimited") {
    plannedItems = reconcileEquipmentPlan(currentItems, items, plannedItems);
    currentItems = copyInventory(items);
  } else {
    plannedItems = copyInventory(items);
  }
  refreshEquipmentBaseline();
  saveEquipmentState({
    items: [...items, ...(buildMode === "budget" ? archivedPlannedItems : archivedCurrentItems)],
    currentItems: [...currentItems, ...archivedCurrentItems],
    plannedItems: [...plannedItems, ...archivedPlannedItems],
    buildMode, temperitCounts,
    ownedOpusPearls, budgetBaseCost, budgetBaseItems, nextInstanceId
  });
  window.dispatchEvent(new CustomEvent("equipment-state-changed"));
}

function loadSavedState() {
  const data =
    loadEquipmentState();

  items =
    Array.isArray(
      data.items
    )
      ? data.items
          .map(
            item => ({
              instanceId:
                String(
                  item.instanceId ||
                  ""
                ),

              equipmentId:
                String(
                  item.equipmentId ||
                  ""
                ),

              enhancementLevel:
                normalizeEquipmentLevel(
                  item.enhancementLevel
                ),

              ascensionLevel:
                normalizeEquipmentAscension(
                  item.ascensionLevel
                )
            })
          )
          .filter(
            item =>
              item.instanceId &&
              getEquipmentDefinition(
                equipmentData,
                item.equipmentId
              )
          )
      : [];

  buildMode =
    data.buildMode ===
      "budget"
      ? "budget"
      : "unlimited";

  temperitCounts = {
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
  };


  // Migration from the first Equipment
  // planner version, which allowed raw XP.
  // Temperit is the only Equipment XP source,
  // so legacy XP is converted to Small Temperit.
  if (
    temperitCounts.large === 0 &&
    temperitCounts.medium === 0 &&
    temperitCounts.small === 0 &&
    Number(
      data.legacyEnhancementXp
    ) > 0
  ) {
    const smallTemperitXp =
      Number(
        equipmentData
          ?.enhancement
          ?.temperitXp
          ?.small
      ) || 10;

    temperitCounts.small =
      Math.floor(
        Number(
          data.legacyEnhancementXp
        ) /
        smallTemperitXp
      );

    if (
      Number(
        data.legacyEnhancementXp
      ) %
        smallTemperitXp !==
      0
    ) {
      console.warn(
        "Legacy Equipment XP could not be converted to Temperit without a remainder."
      );
    }
  }


  ownedOpusPearls =
    Math.max(
      0,
      Math.floor(
        Number(
          data.ownedOpusPearls
        ) || 0
      )
    );

  budgetBaseCost = {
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
  };


  budgetBaseItems = {};

  Object.entries(
    data.budgetBaseItems ||
    {}
  ).forEach(
    ([instanceId, item]) => {

      if (
        !getItem(
          instanceId
        )
      ) {
        return;
      }

      budgetBaseItems[
        instanceId
      ] = {
        enhancementLevel:
          normalizeEquipmentLevel(
            item?.enhancementLevel
          ),

        ascensionLevel:
          normalizeEquipmentAscension(
            item?.ascensionLevel
          )
      };

    }
  );


  nextInstanceId =
    Math.max(
      1,
      Math.floor(
        Number(
          data.nextInstanceId
        ) || 1
      )
    );

  const usedNumbers =
    items
      .map(
        item =>
          Number(
            item.instanceId
              .replace(
                /^eq-/,
                ""
              )
          )
      )
      .filter(
        Number.isFinite
      );

  if (
    usedNumbers.length > 0
  ) {
    nextInstanceId =
      Math.max(
        nextInstanceId,
        Math.max(
          ...usedNumbers
        ) + 1
      );
  }


  // Migration for a Budget Build saved before
  // per-item baselines existed.
  if (
    buildMode ===
      "budget" &&
    Object.keys(
      budgetBaseItems
    ).length === 0
  ) {
    budgetBaseItems =
      createBudgetSnapshot();

    budgetBaseCost =
      calculateInventoryCost();
  }


  // Preserve old Budget Build targets, using its saved baseline as actual inventory.
  const normalizeInventory = inventory => inventory.map(item => ({
    instanceId: String(item.instanceId || ""),
    equipmentId: String(item.equipmentId || ""),
    enhancementLevel: normalizeEquipmentLevel(item.enhancementLevel),
    ascensionLevel: normalizeEquipmentAscension(item.ascensionLevel)
  })).filter(item => item.instanceId && getEquipmentDefinition(equipmentData, item.equipmentId));
  currentItems = data.currentItems !== null
    ? normalizeInventory(data.currentItems)
    : items.map(item => ({ ...item, ...(buildMode === "budget" ? budgetBaseItems[item.instanceId] : {}) }));
  plannedItems = data.plannedItems !== null
    ? normalizeInventory(data.plannedItems) : copyInventory(items);
  // Equipment refunds are not confirmed: preserve inventory but plan upgrades only.
  const originalPlannedItems = copyInventory(plannedItems);
  const targets = new Map(plannedItems.map(item => [item.instanceId, item]));
  plannedItems = currentItems.map(item => {
    const target = targets.get(item.instanceId);
    return { ...item,
      enhancementLevel: Math.max(item.enhancementLevel, target?.enhancementLevel || 0),
      ascensionLevel: Math.max(item.ascensionLevel, target?.ascensionLevel || 0)
    };
  });
  nextInstanceId = Math.max(nextInstanceId, ...currentItems.map(item =>
    (Number(item.instanceId.replace(/^eq-/, "")) || 0) + 1));
  // Keep unsupported gear in the save, but outside every active calculation.
  archivedCurrentItems = currentItems.filter(item => !isUREquipment(item));
  archivedPlannedItems = originalPlannedItems.filter(item => !isUREquipment(item));
  currentItems = currentItems.filter(isUREquipment);
  plannedItems = plannedItems.filter(isUREquipment);
  buildMode = "unlimited";
  items = copyInventory(currentItems);
  refreshEquipmentBaseline();

  // Existing inventory starts compact.
  // Newly created items are opened automatically.
  collapsedItemIds =
    new Set(
      items.map(
        item =>
          item.instanceId
      )
    );


  saveState();
}


// ========================================
// INVENTORY HELPERS
// ========================================

function getItem(
  instanceId
) {
  return items.find(
    item =>
      item.instanceId ===
      instanceId
  ) || null;
}


function isUREquipment(item) {
  return getEquipmentDefinition(equipmentData, item.equipmentId)?.rarity === "UR";
}

function getDefinition(
  item
) {
  return getEquipmentDefinition(
    equipmentData,
    item?.equipmentId
  );
}


function getTemperitXpValue(
  type
) {
  return (
    Number(
      equipmentData
        ?.enhancement
        ?.temperitXp
        ?.[type]
    ) || 0
  );
}


function getOwnedEnhancementXp() {
  return (
    temperitCounts.large *
      getTemperitXpValue(
        "large"
      ) +
    temperitCounts.medium *
      getTemperitXpValue(
        "medium"
      ) +
    temperitCounts.small *
      getTemperitXpValue(
        "small"
      )
  );
}


function createBudgetSnapshot() {
  return Object.fromEntries(
    items.map(
      item => [
        item.instanceId,
        {
          enhancementLevel:
            item.enhancementLevel,

          ascensionLevel:
            item.ascensionLevel
        }
      ]
    )
  );
}


function isEquipmentItemChanged(
  item
) {

  if (
    buildMode !==
      "budget" ||
    !item
  ) {
    return false;
  }

  const base =
    budgetBaseItems[
      item.instanceId
    ];

  if (!base) {
    return false;
  }

  return (
    item.enhancementLevel !==
      normalizeEquipmentLevel(
        base.enhancementLevel
      ) ||
    item.ascensionLevel !==
      normalizeEquipmentAscension(
        base.ascensionLevel
      )
  );

}


function matchesEquipmentFilter(
  item
) {

  if (
    selectedEquipmentFilter ===
    "all"
  ) {
    return true;
  }

  if (
    selectedEquipmentFilter ===
    "changed"
  ) {
    return isEquipmentItemChanged(
      item
    );
  }

  const definition =
    getDefinition(
      item
    );

  return (
    definition?.rarity ===
    selectedEquipmentFilter
  );

}


function getBudgetBaseItem(
  instanceId
) {
  const base =
    budgetBaseItems[
      instanceId
    ];

  if (!base) {
    return null;
  }

  const current =
    getItem(
      instanceId
    );

  if (!current) {
    return null;
  }

  return {
    ...current,

    enhancementLevel:
      normalizeEquipmentLevel(
        base.enhancementLevel
      ),

    ascensionLevel:
      normalizeEquipmentAscension(
        base.ascensionLevel
      )
  };
}


function getEquipmentAssignment(
  instanceId
) {
  const teamState =
    loadTeamState();

  for (
    const team of
    teamState.teams ||
    []
  ) {
    for (
      const member of
      team.palmons ||
      []
    ) {
      const category =
        Object.entries(
          member.equipment ||
          {}
        ).find(
          ([, equipmentId]) =>
            equipmentId ===
            instanceId
        )?.[0];

      if (!category) {
        continue;
      }

      return {
        teamName:
          team.name,
        palmonName:
          palmonNameById[
            member.palmonId
          ] ||
          member.palmonId,
        category
      };
    }
  }

  return null;
}


function getItemDisplayName(
  item
) {
  const definition =
    getDefinition(
      item
    );

  if (!definition) {
    return "Unknown Equipment";
  }

  const matchingItems =
    items.filter(
      candidate =>
        candidate.equipmentId ===
        item.equipmentId
    );

  if (
    matchingItems.length <= 1
  ) {
    return definition.name;
  }

  const index =
    matchingItems.findIndex(
      candidate =>
        candidate.instanceId ===
        item.instanceId
    );

  return `${definition.name} #${index + 1}`;
}


function createItem(
  equipmentId
) {
  const definition =
    getEquipmentDefinition(
      equipmentData,
      equipmentId
    );

  if (definition?.rarity !== "UR" || buildMode !== "unlimited") {
    return;
  }

  const instanceId =
    `eq-${nextInstanceId}`;

  items.push({
    instanceId,

    equipmentId:
      definition.id,

    enhancementLevel: 0,

    ascensionLevel: 0
  });

  nextInstanceId += 1;

  selectedItemId = instanceId;
  selectedEquipmentFilter = "all";
  collapsedItemIds.delete(instanceId);

  equipmentPickerOpen = false;

  saveState();

  render();
}


function duplicateItem(
  instanceId
) {
  if (
    buildMode !==
    "unlimited"
  ) {
    return;
  }

  const source =
    getItem(
      instanceId
    );

  if (!source) {
    return;
  }

  const newInstanceId =
    `eq-${nextInstanceId}`;

  items.push({
    ...source,

    instanceId:
      newInstanceId
  });

  nextInstanceId += 1;

  selectedItemId = newInstanceId;
  selectedEquipmentFilter = "all";
  collapsedItemIds.delete(newInstanceId);

  saveState();

  render();
}


function removeItem(
  instanceId
) {
  if (
    buildMode !==
    "unlimited"
  ) {
    return;
  }

  const item =
    getItem(
      instanceId
    );

  if (!item) {
    return;
  }

  const confirmed =
    window.confirm(
      `Remove ${getItemDisplayName(
        item
      )} from your inventory?`
    );

  if (!confirmed) {
    return;
  }

  items =
    items.filter(
      entry =>
        entry.instanceId !==
        instanceId
    );

  if (selectedItemId === instanceId) selectedItemId = null;
  collapsedItemIds.delete(instanceId);

  saveState();

  render();
}


// ========================================
// COSTS
// ========================================

function getItemCost(
  item
) {
  return {
    enhancementXp:
      getEquipmentEnhancementCostForLevel(
        equipmentData,
        item.enhancementLevel
      ),

    opusPearls:
      getEquipmentAscensionCostForLevel(
        equipmentData,
        item.ascensionLevel
      )
  };
}


function calculateInventoryCost() {
  return items.reduce(
    (
      total,
      item
    ) => {

      const cost =
        getItemCost(
          item
        );

      total.enhancementXp +=
        cost.enhancementXp;

      total.opusPearls +=
        cost.opusPearls;

      return total;

    },
    {
      enhancementXp: 0,
      opusPearls: 0
    }
  );
}


function getAvailableBudget() {
  if (
    buildMode ===
    "unlimited"
  ) {
    return {
      enhancementXp:
        Infinity,

      opusPearls:
        Infinity
    };
  }

  const currentCost =
    calculateInventoryCost();

  return {
    enhancementXp:
      (
        budgetBaseCost
          .enhancementXp +
        getOwnedEnhancementXp()
      ) -
      currentCost
        .enhancementXp,

    opusPearls:
      (
        budgetBaseCost
          .opusPearls +
        ownedOpusPearls
      ) -
      currentCost
        .opusPearls
  };
}


function getPlanCostDelta() {
  const currentCost =
    calculateInventoryCost();

  return {
    enhancementXp:
      currentCost
        .enhancementXp -
      budgetBaseCost
        .enhancementXp,

    opusPearls:
      currentCost
        .opusPearls -
      budgetBaseCost
        .opusPearls
  };
}


// ========================================
// LEVEL CHANGES
// ========================================

export function canSpendEquipmentResource(delta, remaining, allow = false) {
  return allow || delta <= 0 || delta <= remaining;
}
function equipmentTargetCost(item, field, target) {
  const cost = field === "ascensionLevel" ? getEquipmentAscensionCostForLevel : getEquipmentEnhancementCostForLevel;
  return cost(equipmentData,target)-cost(equipmentData,item[field]);
}
function equipmentTargetAllowed(item,field,target) {
  const remaining=getAvailableBudget()[field==="ascensionLevel"?"opusPearls":"enhancementXp"];
  return buildMode!=="budget"||canSpendEquipmentResource(equipmentTargetCost(item,field,target),remaining,allowEquipmentOverBudget);
}
function affordableEnhancementMax(item) {
  if(buildMode!=="budget"||allowEquipmentOverBudget)return EQUIPMENT_MAX_LEVEL;
  let max=item.enhancementLevel;
  while(max<EQUIPMENT_MAX_LEVEL&&equipmentTargetAllowed(item,"enhancementLevel",max+1))max++;
  return max;
}

function setEnhancementLevel(instanceId, requestedLevel) {
  const item = getItem(instanceId);
  if (!item) return;
  const minimum = buildMode === "budget" ? budgetBaseItems[instanceId]?.enhancementLevel || 0 : 0;
  const target = Math.max(minimum, normalizeEquipmentLevel(requestedLevel));
  if (!equipmentTargetAllowed(item,"enhancementLevel",target)) { render(); return; }
  item.enhancementLevel = target;
  saveState();
  render();
}

function setAscensionLevel(instanceId, requestedAscension) {
  const item = getItem(instanceId);
  if (!item) return;
  const minimum = buildMode === "budget" ? budgetBaseItems[instanceId]?.ascensionLevel || 0 : 0;
  const target = Math.max(minimum, normalizeEquipmentAscension(requestedAscension));
  if (!equipmentTargetAllowed(item,"ascensionLevel",target)) { render(); return; }
  item.ascensionLevel = target;
  saveState();
  render();
}

// ========================================
// BUILD MODE
// ========================================

function setBuildMode(newMode) {
  if (!["budget", "unlimited"].includes(newMode) || newMode === buildMode) return;
  buildMode = newMode;
  allowEquipmentOverBudget = false;
  items = copyInventory(newMode === "budget" ? plannedItems : currentItems);
  if (!getItem(selectedItemId)) selectedItemId = null;
  refreshEquipmentBaseline();
  equipmentPickerOpen = false;
  completionOpen = false;
  budgetWarning = "";
  if (newMode === "unlimited" && selectedEquipmentFilter === "changed") selectedEquipmentFilter = "all";
  saveState();
  render();
}

function resetPlan(
  instanceId = null
) {
  completionOpen = false;
  allowEquipmentOverBudget = false;
  if (
    buildMode !==
    "budget"
  ) {
    return;
  }

  items.forEach(
    item => {

      if (
        instanceId &&
        item.instanceId !==
          instanceId
      ) {
        return;
      }

      const base =
        budgetBaseItems[
          item.instanceId
        ];

      if (!base) {
        return;
      }

      item.enhancementLevel =
        normalizeEquipmentLevel(
          base.enhancementLevel
        );

      item.ascensionLevel =
        normalizeEquipmentAscension(
          base.ascensionLevel
        );

    }
  );

  budgetWarning = "";

  saveState();

  render();
}


// ========================================
// RENDER HELPERS
// ========================================

function renderMainStats(
  stats
) {
  return stats
    .map(
      stat => `
        <div class="equipment-stat-chip">
          <span>
            ${
              EQUIPMENT_STAT_NAMES[
                stat.stat
              ] ||
              stat.stat
            }
          </span>

          <strong>
            ${formatMainStatValue(
              stat
            )}
          </strong>
        </div>
      `
    )
    .join("");
}


function renderExtraEffects(
  effects
) {
  if (
    effects.length === 0
  ) {
    return `
      <span class="equipment-no-extra">
        No Ascension extra effects yet.
      </span>
    `;
  }

  return effects
    .map(
      effect => `
        <div class="equipment-extra-chip">
          <span>
            ${
              EQUIPMENT_STAT_NAMES[
                effect.stat
              ] ||
              effect.label ||
              effect.stat
            }
          </span>

          <strong>
            ${formatEffectValue(
              effect
            )}
          </strong>
        </div>
      `
    )
    .join("");
}


// Keep main stats and extra effects separate; aggregate only identical stat/unit pairs.
export function compareEquipmentStatRows(current, planned) {
  const aggregate = values => {
    const map = new Map();
    for (const entry of values || []) {
      const unit = entry.unit === "percent" ? "percent" : "flat";
      const key = entry.stat + "|" + unit;
      const row = map.get(key) || { stat: entry.stat, unit, value: 0 };
      row.value += Number(entry.value) || 0;
      map.set(key, row);
    }
    return map;
  };
  const before = aggregate(current), after = aggregate(planned);
  return [...new Set([...before.keys(), ...after.keys()])].map(key => {
    const row = after.get(key) || before.get(key);
    const currentValue = before.get(key)?.value || 0;
    const plannedValue = after.get(key)?.value || 0;
    return { stat: row.stat, unit: row.unit, current: currentValue, planned: plannedValue,
      delta: Number((plannedValue - currentValue).toFixed(8)) };
  });
}

function renderEquipmentComparisonTable(title, current, planned) {
  const rows = compareEquipmentStatRows(current, planned);
  if (!rows.length) return `<div class="equipment-comparison-group"><h5>${title}</h5><p class="equipment-baseline-note">No effects yet.</p></div>`;
  return `<div class="equipment-comparison-group"><h5>${title}</h5>
    <div class="equipment-comparison-scroll"><table class="equipment-comparison-table">
      <thead><tr><th scope="col">Stat</th><th scope="col">Current</th><th scope="col">Planned</th><th scope="col">Change</th></tr></thead>
      <tbody>${rows.map(row => {
        const suffix = row.unit === "percent" ? "%" : "";
        const label = EQUIPMENT_STAT_NAMES[row.stat] || row.stat;
        const bothUnits = rows.some(other => other.stat === row.stat && other.unit !== row.unit);
        return `<tr><th scope="row">${label}${bothUnits ? ' <small>' + (suffix || "Flat") + '</small>' : ""}</th>
          <td>${formatNumber(row.current)}${suffix}</td><td>${formatNumber(row.planned)}${suffix}</td>
          <td class="${row.delta > 0 ? "stat-gain" : row.delta < 0 ? "stat-loss" : ""}">${row.delta ? formatSignedNumber(row.delta, suffix) : "—"}</td></tr>`;
      }).join("")}</tbody>
    </table></div></div>`;
}

function renderPlanComparison(item, definition, plannedStats) {
  if (buildMode !== "budget") return "";
  const baseItem = getBudgetBaseItem(item.instanceId);
  if (!baseItem) return "";
  const baseStats = getEquipmentStats({ equipmentData, equipmentId: definition.id, level: baseItem.enhancementLevel, ascension: baseItem.ascensionLevel });
  const baseCost = getItemCost(baseItem), plannedCost = getItemCost(item);
  return `<div class="equipment-comparison-panel">
    <div class="equipment-plan-header"><div><span class="equipment-card-section-label">Current → Planned</span>
      <strong>Lv${baseItem.enhancementLevel} · ${getEquipmentAscensionLabel(equipmentData, baseItem.ascensionLevel)} → Lv${item.enhancementLevel} · ${getEquipmentAscensionLabel(equipmentData, item.ascensionLevel)}</strong></div>
      <button type="button" class="equipment-plan-reset-item" data-equipment-reset-item="${item.instanceId}" ${isEquipmentItemChanged(item) ? "" : "disabled"}>Reset Item</button></div>
    ${renderEquipmentComparisonTable("Main Stats", baseStats.mainStats, plannedStats.mainStats)}
    ${renderEquipmentComparisonTable("Ascension Extra Effects", baseStats.extraEffects, plannedStats.extraEffects)}
    <p class="equipment-baseline-note">Extra effects are shown separately. Red stars replace corresponding Gold star effects.</p>
    <div class="equipment-plan-costs"><span>Opus Pearls <strong>${formatSignedNumber(plannedCost.opusPearls - baseCost.opusPearls)}</strong></span>
      <span>Enhancement XP <strong>${formatSignedNumber(plannedCost.enhancementXp - baseCost.enhancementXp)}</strong></span></div>
  </div>`;
}

export function canCompleteEquipmentPlan(cost, owned, changed) {
  return changed && Number.isFinite(cost.opusPearls) && Number.isFinite(cost.enhancementXp) &&
    cost.opusPearls >= 0 && cost.enhancementXp >= 0 &&
    cost.opusPearls <= owned.opusPearls && cost.enhancementXp <= owned.enhancementXp;
}

let completionOpen = false;
function completeEquipmentPlan() {
  const cost = getPlanCostDelta();
  if (buildMode !== "budget" || !canCompleteEquipmentPlan(cost,
    { opusPearls: ownedOpusPearls, enhancementXp: getOwnedEnhancementXp() }, items.some(isEquipmentItemChanged))) return;
  const remaining = { ...temperitCounts };
  if (cost.enhancementXp > 0) {
    for (const type of ["large", "medium", "small"]) {
      const field = document.querySelector('[data-equipment-remaining="' + type + '"]');
      const value = Number(field?.value);
      if (!field || field.value.trim() === "" || !Number.isSafeInteger(value) || value < 0 || value > temperitCounts[type]) {
        budgetWarning = "Enter valid remaining Temperit counts after completing the upgrades.";
        render();
        return;
      }
      remaining[type] = value;
    }
  }
  if (!window.confirm("Confirm that all planned upgrades have been completed in the game?")) return;
  ownedOpusPearls -= cost.opusPearls;
  temperitCounts = remaining;
  currentItems = copyInventory(items);
  plannedItems = copyInventory(items);
  completionOpen = false;
  budgetWarning = "";
  buildMode = "unlimited";
  selectedEquipmentFilter = "all";
  saveState();
  render();
}

function renderEquipmentCompletion() {
  if (buildMode !== "budget" || !completionOpen) return "";
  const cost = getPlanCostDelta();
  return `<section class="equipment-completion-panel">
    <h3>Mark as Completed</h3>
    <p>Only confirm after performing the upgrades in the game. ${formatNumber(cost.opusPearls)} Opus Pearls will be deducted.</p>
    ${cost.enhancementXp > 0 ? `<p>Enter your actual remaining Temperit after the upgrades. XP carryover and item consumption are not confirmed.</p>
      <div class="equipment-temperit-grid">${["large","medium","small"].map(type => `<label class="equipment-temperit-input"><span>${type}</span><input type="number" min="0" max="${temperitCounts[type]}" step="1" data-equipment-remaining="${type}" required></label>`).join("")}</div>` : ""}
    <div class="equipment-completion-actions"><button type="button" class="equipment-card-action" data-equipment-complete-cancel>Cancel</button><button type="button" class="equipment-add-button" data-equipment-complete-confirm>Confirm completion</button></div>
  </section>`;
}

function renderEquipmentResourceOverlay(available, planDelta) {
  if (buildMode !== "budget") return "";
  const balance = (label, value, cost) => `<div class="equipment-overlay-balance ${value < 0 ? "is-needed" : ""}">
    <span>${label} ${value < 0 ? "needed" : "available"}</span><strong>${formatNumber(Math.abs(value))}</strong>
    <small>Plan cost: ${formatNumber(cost)}</small></div>`;
  return `<aside class="equipment-resource-overlay" aria-label="Equipment plan resources" role="status" aria-atomic="true">
    ${balance("Opus Pearls", available.opusPearls, planDelta.opusPearls)}
    ${balance("Enhancement XP", available.enhancementXp, planDelta.enhancementXp)}
    <div class="equipment-overlay-actions"><button type="button" class="equipment-reset-plan-button" data-equipment-reset-plan ${items.some(isEquipmentItemChanged) ? "" : "disabled"}>Reset Plan</button><button type="button" class="equipment-add-button" data-equipment-complete-open ${canCompleteEquipmentPlan(planDelta, { opusPearls: ownedOpusPearls, enhancementXp: getOwnedEnhancementXp() }, items.some(isEquipmentItemChanged)) ? "" : "disabled"}>Mark as Completed</button></div>
  </aside>`;
}

function renderInventorySummary() {
  const rarityCounts =
    Object.fromEntries(
      (
        equipmentData?.rarities ||
        []
      ).map(
        rarity => [
          rarity,
          items.filter(
            item =>
              getDefinition(
                item
              )?.rarity ===
              rarity
          ).length
        ]
      )
    );

  const categoryCounts =
    Object.fromEntries(
      (
        equipmentData?.categories ||
        []
      ).map(
        category => [
          category.id,
          items.filter(
            item =>
              getDefinition(
                item
              )?.category ===
              category.id
          ).length
        ]
      )
    );

  return `
    <div class="equipment-inventory-summary">

      <div class="equipment-inventory-summary-card">
        <span>Total</span>
        <strong>${items.length}</strong>
      </div>

      ${
        (
          equipmentData?.rarities ||
          []
        )
          .map(
            rarity => `
              <div class="equipment-inventory-summary-card">
                <span>${rarity}</span>
                <strong>
                  ${rarityCounts[rarity] || 0}
                </strong>
              </div>
            `
          )
          .join("")
      }

      ${
        (
          equipmentData?.categories ||
          []
        )
          .map(
            category => `
              <div class="equipment-inventory-summary-card">
                <span>${category.name}</span>
                <strong>
                  ${categoryCounts[category.id] || 0}
                </strong>
              </div>
            `
          )
          .join("")
      }

    </div>
  `;
}


function renderAscensionOptions(
  currentAscension
) {
  let html = "";

  for (
    let ascension = 0;
    ascension <=
      EQUIPMENT_MAX_ASCENSION;
    ascension += 1
  ) {
    html += `
      <option
        value="${ascension}"
        ${
          ascension ===
          currentAscension
            ? "selected"
            : ""
        }
      >
        ${getEquipmentAscensionLabel(
          equipmentData,
          ascension
        )}
      </option>
    `;
  }

  return html;
}


function renderAscensionStars(item, minimum) {
  const button = level => {
    const active = item.ascensionLevel === level;
    const label = getEquipmentAscensionLabel(equipmentData, level);
    const tier = level > 5 ? "red" : level > 0 ? "gold" : "zero";
    const step = level ? getEquipmentAscensionStepCost(equipmentData, level) : 0;
    const delta=equipmentTargetCost(item,"ascensionLevel",level);
    const remaining=getAvailableBudget().opusPearls;
    const status=buildMode==="budget"&&level>=minimum&&delta>0?(delta<=remaining?" affordable-target":" over-budget-target"):"";
    const tip=buildMode==="budget"? (delta<0?"Release "+formatNumber(-delta):"Cost "+formatNumber(delta))+" Pearls · "+formatNumber(Math.abs(remaining-delta))+(remaining-delta<0?" needed":" remaining"):label+(level?" · "+formatNumber(step)+" Pearls for this step":"");
    return `<button type="button" class="equipment-star ${tier}${status} ${level <= item.ascensionLevel && level > 0 ? "reached" : ""} ${active ? "selected" : ""}"
      data-equipment-ascension-target="${level}" data-equipment-instance-id="${item.instanceId}"
      aria-pressed="${active}" aria-label="${label} · ${tip}" title="${tip}"
      ${level < minimum || !equipmentTargetAllowed(item,"ascensionLevel",level) ? "disabled" : ""}>
      <span aria-hidden="true">${level ? "★" : "0"}</span><small>${level ? (level > 5 ? level - 5 : level) : "No stars"}</small>
    </button>`;
  };
  return `<div class="equipment-star-picker" role="group" aria-label="Ascension target">
    <div class="equipment-star-zero">${button(0)}</div>
    <div class="equipment-star-tier"><span>Gold</span><div class="equipment-star-row">${[1,2,3,4,5].map(button).join("")}</div></div>
    <div class="equipment-star-tier"><span>Red</span><div class="equipment-star-row">${[6,7,8,9,10].map(button).join("")}</div></div>
  </div>`;
}

function renderItemCard(item) {
  const definition = getDefinition(item);
  if (!definition) return "";
  const displayName = getItemDisplayName(item);
  const planning = buildMode === "budget";
  const base = planning ? getBudgetBaseItem(item.instanceId) : null;
  const minimumAscension = base?.ascensionLevel || 0;
  const minimumEnhancement = base?.enhancementLevel || 0;
  const maxEnhancement=affordableEnhancementMax(item);
  const xpRemaining=getAvailableBudget().enhancementXp;
  const xpStatus=next=>next===null?"MAX":next<=xpRemaining?"Affordable":formatNumber(next-xpRemaining)+" more XP needed";
  const stats = getEquipmentStats({ equipmentData, equipmentId: definition.id, level: item.enhancementLevel, ascension: item.ascensionLevel });
  const nextEnhancementCost = item.enhancementLevel >= EQUIPMENT_MAX_LEVEL ? null : getEquipmentEnhancementStepCost(equipmentData, item.enhancementLevel);
  const nextAscensionCost = item.ascensionLevel >= EQUIPMENT_MAX_ASCENSION ? null : getEquipmentAscensionStepCost(equipmentData, item.ascensionLevel + 1);
  const invested = getEquipmentAscensionCostForLevel(equipmentData, item.ascensionLevel);
  const baseline = getEquipmentAscensionCostForLevel(equipmentData, minimumAscension);
  const ascensionBoost = item.ascensionLevel * (Number(equipmentData?.ascension?.mainStatPercentPerLevel) || 10);
  return `
    <article class="equipment-card expanded equipment-focused-editor" data-equipment-instance="${item.instanceId}">
      <div class="equipment-card-header">
        <div><div class="equipment-card-title-row">${equipmentArtwork(definition.category,"editor")}<span class="equipment-rarity equipment-rarity-ur">UR</span><h4>${displayName}</h4></div>
          <p>Enhancement Lv${item.enhancementLevel} · ${getEquipmentAscensionLabel(equipmentData, item.ascensionLevel)}</p></div>
        <div class="equipment-card-actions">
          <button type="button" class="equipment-card-action" data-equipment-toggle="${item.instanceId}">Close</button>
          ${planning ? "" : `<button type="button" class="equipment-card-action" data-equipment-duplicate="${item.instanceId}">Duplicate</button><button type="button" class="equipment-card-action equipment-card-remove" data-equipment-remove="${item.instanceId}">Remove</button>`}
        </div>
      </div>
      <div class="equipment-card-details">
        <section class="equipment-control-section equipment-ascension-primary">
          <div class="equipment-control-heading"><div><strong>Ascension</strong><span>${getEquipmentAscensionLabel(equipmentData, item.ascensionLevel)}</span></div><span class="equipment-main-boost">+${ascensionBoost}% main stats</span></div>
          ${planning ? `<p class="equipment-baseline-note">Current: ${getEquipmentAscensionLabel(equipmentData, minimumAscension)} · Select your target</p>` : ""}
          ${renderAscensionStars(item, minimumAscension)}
          <div class="equipment-ascension-cost-grid">
            <div><small>${planning ? "Planned Opus Pearls" : "Invested Opus Pearls"}</small><strong>${formatNumber(planning ? invested - baseline : invested)}</strong></div>
            <div><small>Next star</small><strong>${nextAscensionCost === null ? "MAX" : formatNumber(nextAscensionCost) + " Pearls"}</strong></div>
          </div>
        </section>
        ${planning ? renderPlanComparison(item, definition, stats) : `        <div class="equipment-current-stats">
          <span class="equipment-card-section-label">${planning ? "Planned Main Stats" : "Current Main Stats"}</span>
          <div class="equipment-stat-list">${renderMainStats(stats.mainStats)}</div>
        </div>
        <div class="equipment-extra-section">
          <span class="equipment-card-section-label">Active Ascension Extra Effects</span>
          <div class="equipment-extra-list">${renderExtraEffects(stats.extraEffects)}</div>
          <p class="equipment-baseline-note">Red stars replace the corresponding Gold star effects.</p>
        </div>

`}
        <details class="equipment-enhancement-details" data-equipment-enhancement-details="${item.instanceId}" ${openEnhancementIds.has(item.instanceId) ? "open" : ""}>
          <summary>Enhancement <span>Lv. ${item.enhancementLevel}</span></summary>
                <div class="equipment-control-section equipment-enhancement-body">

        <div class="equipment-control-heading">
          <div>
            <strong>
              Enhancement
            </strong>

            <span>
              Lv0–100
            </span>
          </div>

          <span>
            Next:
            <strong>
              ${
                nextEnhancementCost ===
                  null
                  ? "MAX"
                  : `${formatNumber(
                      nextEnhancementCost
                    )} XP`
              }
            </strong>
          </span>
        </div>


        ${planning?`<p class="equipment-budget-status ${nextEnhancementCost!==null&&nextEnhancementCost>xpRemaining?"is-over-budget":"is-affordable"}">${xpStatus(nextEnhancementCost)} · ${allowEquipmentOverBudget?"Over-budget enabled":"Affordable max Lv. "+maxEnhancement}</p>`:""}
        <div class="equipment-level-controls">

          <button
            type="button"
            data-equipment-level-step="-10"
            data-equipment-instance-id="${item.instanceId}"
            ${item.enhancementLevel <= (buildMode === "budget" ? budgetBaseItems[item.instanceId]?.enhancementLevel || 0 : 0) ? "disabled" : ""}
          >
            −10
          </button>

          <button
            type="button"
            data-equipment-level-step="-1"
            data-equipment-instance-id="${item.instanceId}"
            ${item.enhancementLevel <= (buildMode === "budget" ? budgetBaseItems[item.instanceId]?.enhancementLevel || 0 : 0) ? "disabled" : ""}
          >
            −1
          </button>

          <input
            class="equipment-level-input"
            type="number"
            min="${minimumEnhancement}"
            max="${maxEnhancement}"
            step="1"
            value="${item.enhancementLevel}"
            data-equipment-level-input="${item.instanceId}"
            aria-label="Enhancement level"
          >

          <button
            type="button"
            data-equipment-level-step="1"
            data-equipment-instance-id="${item.instanceId}"
            ${item.enhancementLevel >= 100 || !equipmentTargetAllowed(item,"enhancementLevel",item.enhancementLevel+1) ? "disabled" : ""}
          >
            +1
          </button>

          <button
            type="button"
            data-equipment-level-step="10"
            data-equipment-instance-id="${item.instanceId}"
            ${item.enhancementLevel >= 100 || !equipmentTargetAllowed(item,"enhancementLevel",Math.min(100,item.enhancementLevel+10)) ? "disabled" : ""}
          >
            +10
          </button>

          <button
            type="button"
            class="equipment-level-max-button"
            data-equipment-level-max="${item.instanceId}"
            ${item.enhancementLevel >= maxEnhancement ? "disabled" : ""}
          >
            ${planning && !allowEquipmentOverBudget ? "Affordable MAX" : "MAX"}
          </button>

        </div>


        <input
          class="equipment-level-range"
          type="range"
          min="${minimumEnhancement}"
          max="${maxEnhancement}"
          step="1"
          value="${item.enhancementLevel}"
          data-equipment-level-range="${item.instanceId}"
          aria-label="Enhancement level slider"
        >

      </div>



        </details>
      </div>
    </article>`;
}

function renderInventoryRow(item) {
  const definition = getDefinition(item);
  if (!definition) return "";
  const base = buildMode === "budget" ? getBudgetBaseItem(item.instanceId) : null;
  const changed = isEquipmentItemChanged(item);
  const selected = selectedItemId === item.instanceId;
  const ascension = getEquipmentAscensionLabel(equipmentData, item.ascensionLevel);
  const baseAscension = base ? getEquipmentAscensionLabel(equipmentData, base.ascensionLevel) : "";
  const level = base && base.enhancementLevel !== item.enhancementLevel
    ? `${base.enhancementLevel} → ${item.enhancementLevel}` : item.enhancementLevel;
  return `
    <button type="button" class="equipment-inventory-row ${selected ? "selected" : ""} ${changed ? "changed" : ""}"
      data-equipment-select="${item.instanceId}" aria-expanded="${selected}" aria-controls="equipment-selected-editor">
      <span class="equipment-row-art">${equipmentArtwork(definition.category)}<span class="equipment-row-rarity equipment-rarity equipment-rarity-${definition.rarity.toLowerCase()}">${definition.rarity}</span></span>
      <span class="equipment-row-name"><strong>${getItemDisplayName(item)}</strong><small>Enhancement Lv. ${level}</small></span>
      <span class="equipment-row-ascension"><small>Ascension</small><strong>${base && base.ascensionLevel !== item.ascensionLevel ? baseAscension + " → " : ""}${ascension}</strong></span>
      <span class="equipment-row-arrow" aria-hidden="true">${selected ? "−" : "›"}</span>
    </button>`;
}

// Neutral, locally defined symbols; replace with permitted game assets later.
// Original UR artwork, stored locally.
function equipmentArtwork(category, size="small") {
  return ["weapon","shield","accessory","headgear"].includes(category)
    ? `<img class="game-equipment-icon game-equipment-icon-${size}" src="./assets/equipment/${category}.png" alt="" aria-hidden="true">` : "";
}

function renderEquipmentPicker() {
  if (!equipmentPickerOpen || buildMode !== "unlimited") return "";
  const choices = (equipmentData.categories || []).map(category => {
    const item = getEquipmentDefinitionByCategoryAndRarity(equipmentData, category.id, "UR");
    if (!item) return "";
    const count = items.filter(entry => entry.equipmentId === item.id).length;
    return `<button type="button" class="equipment-picker-option" data-equipment-add-id="${item.id}">
      <span class="equipment-picker-symbol" aria-hidden="true">${equipmentArtwork(category.id,"picker")}</span>
      <strong>${item.name}</strong><small>${category.name} · ${count} owned</small>
    </button>`;
  }).join("");
  return `<section id="equipment-picker" class="equipment-picker" aria-labelledby="equipment-picker-title">
    <div class="equipment-picker-heading"><div><h3 id="equipment-picker-title">Add Equipment</h3><p>Select a UR item to add another copy.</p></div><button type="button" class="equipment-card-action" data-equipment-picker-close aria-label="Close equipment picker">Close</button></div>
    <div class="equipment-picker-grid">${choices}</div>
  </section>`;
}

function renderCompactInventory() {
  const groups = (equipmentData.categories || []).map(category => {
    const visible = items.filter(item => getDefinition(item)?.category === category.id && matchesEquipmentFilter(item));
    if (!visible.length) return "";
    return `<section class="equipment-list-group">
      <div class="equipment-list-group-heading"><h3>${category.name} <small>${visible.length}</small></h3></div>
      <div class="equipment-list-rows">${visible.map(renderInventoryRow).join("") || '<p class="equipment-list-empty">No equipment added yet.</p>'}</div>
    </section>`;
  }).join("");
  const selected = getItem(selectedItemId);
  return `<div class="equipment-workspace">
    <div class="equipment-list-pane">${groups || `<p class="equipment-list-empty">${items.length ? 'No matching equipment.' : 'No UR equipment added yet.'}</p>`}</div>
    <div id="equipment-selected-editor" class="equipment-editor-pane" ${selected ? "" : "hidden"}>
      ${selected ? renderItemCard(selected) : ""}
    </div>
  </div>`;
}

// ========================================
// RENDER
// ========================================

// Optimizer applies only a fresh, complete UR target inventory, never actual progress.
export function applyEquipmentOptimizerPlan(targets) {
  if(!equipmentData||!Array.isArray(targets)||targets.length!==currentItems.length)return false;
  const byId=new Map(targets.map(t=>[t.instanceId,t]));
  if(byId.size!==currentItems.length)return false;
  const next=currentItems.map(base=>{
    const t=byId.get(base.instanceId);
    if(!t||t.equipmentId!==base.equipmentId||!Number.isInteger(t.enhancementLevel)||!Number.isInteger(t.ascensionLevel)||t.enhancementLevel<base.enhancementLevel||t.enhancementLevel>100||t.ascensionLevel<base.ascensionLevel||t.ascensionLevel>10)return null;
    return {...base,enhancementLevel:t.enhancementLevel,ascensionLevel:t.ascensionLevel};
  });
  if(next.some(t=>!t))return false;
  const cost=next.reduce((sum,t,i)=>{const a=getItemCost(t),b=getItemCost(currentItems[i]);sum.enhancementXp+=a.enhancementXp-b.enhancementXp;sum.opusPearls+=a.opusPearls-b.opusPearls;return sum;},{enhancementXp:0,opusPearls:0});
  if(cost.enhancementXp>getOwnedEnhancementXp()||cost.opusPearls>ownedOpusPearls)return false;
  plannedItems=copyInventory(next);items=copyInventory(next);buildMode="budget";allowEquipmentOverBudget=false;selectedEquipmentFilter="all";equipmentPickerOpen=false;completionOpen=false;budgetWarning="";saveState();render();return true;
}

function render() {
  const root =
    document.getElementById(
      "equipment-root"
    );

  if (
    !root ||
    !equipmentData
  ) {
    return;
  }

  const currentCost =
    calculateInventoryCost();

  const available =
    getAvailableBudget();

  const planDelta =
    getPlanCostDelta();

  const ownedEnhancementXp =
    getOwnedEnhancementXp();

  document.getElementById("page-equipment")?.classList.toggle("has-equipment-overlay", buildMode === "budget");
  root.innerHTML = `

    <section class="build-settings equipment-build-settings">

      <div class="build-settings-header">

        <div>
          <h3>
            Progress &amp; Planning
          </h3>

          <p>
            Enter your actual inventory and resources, then open Upgrade Plan to compare upgrades.
          </p>
        </div>


        <div class="build-mode-toggle">

          <button
            type="button"
            class="equipment-build-mode-button ${
              buildMode ===
                "unlimited"
                ? "active"
                : ""
            }"
            data-equipment-build-mode="unlimited"
          >
            Current Progress
          </button>

          <button
            type="button"
            class="equipment-build-mode-button ${
              buildMode ===
                "budget"
                ? "active"
                : ""
            }"
            data-equipment-build-mode="budget"
          >
            Upgrade Plan
          </button>

        </div>

      </div>


      <div class="equipment-budget-summary">

        <div class="summary-card equipment-temperit-card">

          <span class="summary-label">
            <img class="game-resource-icon" src="./assets/resources/temperit-large.png" alt=""> Owned Temperit
          </span>

          <div class="equipment-temperit-grid">

            ${
              [
                ["large", "Large"],
                ["medium", "Medium"],
                ["small", "Small"]
              ]
                .map(
                  ([type, label]) => `
                    <label class="equipment-temperit-input">
                      <span>
                        <img class="game-resource-icon" src="./assets/resources/temperit-${type}.png" alt=""> ${label}
                        <small>
                          +${formatNumber(
                            getTemperitXpValue(
                              type
                            )
                          )} XP
                        </small>
                      </span>

                      <input
                        type="number"
                        min="0"
                        step="1"
                        value="${temperitCounts[type]}"
                        data-equipment-temperit="${type}"
                      >
                    </label>
                  `
                )
                .join("")
            }

          </div>

          <div class="equipment-temperit-total">
            Total Enhancement XP
            <strong>
              ${formatNumber(
                ownedEnhancementXp
              )}
            </strong>
          </div>

        </div>


        <div class="summary-card">

          <span class="summary-label">
            ${buildMode === "budget" && available.enhancementXp < 0 ? "XP needed" : "Available XP"}
          </span>

          <strong>
            ${
              buildMode === "unlimited" ? formatNumber(ownedEnhancementXp) : formatNumber(Math.abs(available.enhancementXp))
            }
          </strong>

        </div>


        <div class="summary-card">

          <span class="summary-label">
            ${
              buildMode ===
                "budget"
                ? "Plan XP Spend"
                : "Inventory XP Value"
            }
          </span>

          <strong>
            ${
              buildMode ===
                "budget"
                ? formatSignedNumber(
                    planDelta
                      .enhancementXp
                  )
                : formatNumber(
                    currentCost
                      .enhancementXp
                  )
            }
          </strong>

        </div>


        <label class="summary-card token-input-card">

          <span class="summary-label">
            <img class="game-resource-icon" src="./assets/resources/opus-pearl.png" alt=""> Owned Opus Pearls
          </span>

          <input
            id="equipment-owned-pearls"
            class="token-input"
            type="number"
            min="0"
            step="1"
            value="${ownedOpusPearls}"
          >

        </label>


        <div class="summary-card">

          <span class="summary-label">
            ${buildMode === "budget" && available.opusPearls < 0 ? "Opus Pearls needed" : "Available Pearls"}
          </span>

          <strong>
            ${
              buildMode === "unlimited" ? formatNumber(ownedOpusPearls) : formatNumber(Math.abs(available.opusPearls))
            }
          </strong>

        </div>


        <div class="summary-card">

          <span class="summary-label">
            ${
              buildMode ===
                "budget"
                ? "Plan Pearl Spend"
                : "Inventory Pearl Value"
            }
          </span>

          <strong>
            ${
              buildMode ===
                "budget"
                ? formatSignedNumber(
                    planDelta
                      .opusPearls
                  )
                : formatNumber(
                    currentCost
                      .opusPearls
                  )
            }
          </strong>

        </div>

      </div>


      ${buildMode==="budget"?`<div class="achievement-budget-controls equipment-budget-protection"><label><input type="checkbox" id="equipment-allow-over-budget" ${allowEquipmentOverBudget?"checked":""}> Allow over-budget planning</label><p>${allowEquipmentOverBudget?"Over-budget planning enabled.":"Budget protection on. Red stars are blocked; planned upgrades can always be reduced."}</p></div>`:""}
      <div class="equipment-budget-note">

        <span>
          ${
            buildMode ===
              "budget"
              ? "Your current inventory stays unchanged. Enable over-budget planning to exceed either resource budget. Planned upgrades can be reduced back to current progress."
              : "Configure the equipment you currently own here. Temperit is converted into Enhancement XP."
          }
        </span>

        ${
          buildMode ===
            "budget"
            ? `
              <button
                type="button"
                class="equipment-reset-plan-button"
                data-equipment-reset-plan
              >
                Reset Plan
              </button>
            `
            : ""
        }

      </div>

    </section>


    ${
      budgetWarning
        ? `
          <div class="equipment-budget-warning">
            ${budgetWarning}
          </div>
        `
        : ""
    }


    <section class="section">

      <div class="section-header equipment-inventory-header">

        <div>
          <h2>
            UR Equipment Inventory
          </h2>

          <p>
            Only UR equipment is supported. Add multiple copies of the same item if needed.
          </p>
        </div>

        <span class="equipment-inventory-count">
          ${items.length}
          ${items.length === 1 ? "item" : "items"}
        </span>

      </div>





      <div class="equipment-toolbar">

        <div class="equipment-filters">

          ${
            [
              ["all", "All"],
              ["changed", "Changed"]
            ]
              .map(
                ([value, label]) => `
                  <button
                    type="button"
                    class="equipment-filter-button ${selectedEquipmentFilter === value ? "active" : ""}"
                    data-equipment-filter="${value}"
                    ${value === "changed" && buildMode !== "budget" ? "disabled" : ""}
                  >
                    ${label}
                  </button>
                `
              )
              .join("")
          }

        </div>


        ${buildMode === "unlimited" ? `<button type="button" class="equipment-add-button equipment-picker-trigger" data-equipment-picker-open aria-expanded="${equipmentPickerOpen}" aria-controls="equipment-picker">+ Add Equipment</button>` : ""}
      </div>
      ${renderEquipmentPicker()}
      ${renderCompactInventory()}

    </section>
    ${renderEquipmentCompletion()}
    ${renderEquipmentResourceOverlay(available, planDelta)}

  `;

  addListeners();
}


// ========================================
// HELP MODAL
// ========================================

function addHelpListeners() {

  const openButton =
    document.getElementById(
      "equipment-help-button"
    );

  const modal =
    document.getElementById(
      "equipment-help-modal"
    );

  const closeButton =
    document.getElementById(
      "equipment-help-close"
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

    document.body.style.overflow =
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

    document.body.style.overflow =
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
        event.key ===
          "Escape" &&
        modal.classList.contains(
          "open"
        )
      ) {
        closeHelp();
      }
    }
  );
}


// ========================================
// LISTENERS
// ========================================

function addListeners() {
  document.getElementById("equipment-allow-over-budget")?.addEventListener("change",event=>{allowEquipmentOverBudget=event.target.checked;render();});
  document.querySelector("[data-equipment-complete-open]")?.addEventListener("click", () => { completionOpen = true; render(); document.querySelector(".equipment-completion-panel")?.scrollIntoView({block:"center"}); });
  document.querySelector("[data-equipment-complete-cancel]")?.addEventListener("click", () => { completionOpen = false; render(); });
  document.querySelector("[data-equipment-complete-confirm]")?.addEventListener("click", completeEquipmentPlan);
  document.querySelectorAll("[data-equipment-ascension-target]").forEach(button => {
    button.addEventListener("click", () => {
      const instanceId = button.dataset.equipmentInstanceId;
      const target = Number(button.dataset.equipmentAscensionTarget);
      setAscensionLevel(instanceId, target);
      document.querySelectorAll("[data-equipment-ascension-target]").forEach(next => {
        if (next.dataset.equipmentInstanceId === instanceId && Number(next.dataset.equipmentAscensionTarget) === target) next.focus({ preventScroll: true });
      });
    });
  });
  document.querySelectorAll("[data-equipment-enhancement-details]").forEach(details => {
    details.addEventListener("toggle", () => {
      const id = details.dataset.equipmentEnhancementDetails;
      if (details.open) openEnhancementIds.add(id);
      else openEnhancementIds.delete(id);
    });
  });


  document
    .querySelectorAll(
      "[data-equipment-filter]"
    )
    .forEach(
      button => {

        button.addEventListener(
          "click",
          () => {

            if (
              button.disabled
            ) {
              return;
            }

            selectedEquipmentFilter = button.dataset.equipmentFilter;
            const selected = getItem(selectedItemId);
            if (selected && !matchesEquipmentFilter(selected)) selectedItemId = null;
            render();

          }
        );

      }
    );


  document.querySelectorAll("[data-equipment-select]").forEach(button => {
    button.addEventListener("click", () => {
      const id = button.dataset.equipmentSelect;
      selectedItemId = selectedItemId === id ? null : id;
      render();
      if (selectedItemId) {
        const editor = document.getElementById("equipment-selected-editor");
        if (window.matchMedia("(max-width: 900px)").matches) editor?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    });
  });
  document.querySelectorAll("[data-equipment-toggle]").forEach(button => {
    button.addEventListener("click", () => {
      const id = selectedItemId;
      selectedItemId = null;
      render();
      document.querySelectorAll("[data-equipment-select]").forEach(row => {
        if (row.dataset.equipmentSelect === id) row.focus({ preventScroll: true });
      });
    });
  });

  document
    .querySelectorAll(
      "[data-equipment-build-mode]"
    )
    .forEach(
      button => {

        button.addEventListener(
          "click",
          () => {

            setBuildMode(
              button.dataset
                .equipmentBuildMode
            );

          }
        );

      }
    );


  document
    .querySelectorAll(
      "[data-equipment-temperit]"
    )
    .forEach(
      input => {

        input.addEventListener(
          "change",
          () => {

            const type =
              input.dataset
                .equipmentTemperit;

            if (
              !Object.prototype
                .hasOwnProperty
                .call(
                  temperitCounts,
                  type
                )
            ) {
              return;
            }

            temperitCounts[
              type
            ] =
              Math.max(
                0,
                Math.floor(
                  Number(
                    input.value
                  ) || 0
                )
              );

            saveState();

            render();

          }
        );

      }
    );


  document.querySelectorAll("[data-equipment-reset-plan]").forEach(button => {
    button.addEventListener("click", () => resetPlan());
  });

  document
    .querySelectorAll(
      "[data-equipment-reset-item]"
    )
    .forEach(
      button => {

        button.addEventListener(
          "click",
          () => {

            resetPlan(
              button.dataset
                .equipmentResetItem
            );

          }
        );

      }
    );


  const pearlInput =
    document.getElementById(
      "equipment-owned-pearls"
    );

  if (pearlInput) {
    pearlInput.addEventListener(
      "change",
      event => {

        ownedOpusPearls =
          Math.max(
            0,
            Math.floor(
              Number(
                event.target.value
              ) || 0
            )
          );

        saveState();

        render();

      }
    );
  }


  const pickerTrigger = document.querySelector("[data-equipment-picker-open]");
  pickerTrigger?.addEventListener("click", () => {
    if (buildMode !== "unlimited") return;
    equipmentPickerOpen = !equipmentPickerOpen;
    render();
    document.querySelector(equipmentPickerOpen ? "[data-equipment-add-id]" : "[data-equipment-picker-open]")?.focus({ preventScroll: true });
  });
  const closePicker = () => {
    equipmentPickerOpen = false;
    render();
    document.querySelector("[data-equipment-picker-open]")?.focus({ preventScroll: true });
  };
  document.querySelector("[data-equipment-picker-close]")?.addEventListener("click", closePicker);
  document.getElementById("equipment-picker")?.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); closePicker(); }
  });
  document.querySelectorAll("[data-equipment-add-id]").forEach(button => {
    button.addEventListener("click", () => {
      if (buildMode !== "unlimited") return;
      createItem(button.dataset.equipmentAddId);
      const editor = document.getElementById("equipment-selected-editor");
      if (editor && selectedItemId) {
        editor.querySelector("[data-equipment-ascension-target]:not(:disabled)")?.focus({ preventScroll: true });
        editor.scrollIntoView({ block: "nearest", behavior: "auto" });
      }
    });
  });

  document
    .querySelectorAll(
      "[data-equipment-duplicate]"
    )
    .forEach(
      button => {

        button.addEventListener(
          "click",
          () => {

            duplicateItem(
              button.dataset
                .equipmentDuplicate
            );

          }
        );

      }
    );


  document
    .querySelectorAll(
      "[data-equipment-remove]"
    )
    .forEach(
      button => {

        button.addEventListener(
          "click",
          () => {

            removeItem(
              button.dataset
                .equipmentRemove
            );

          }
        );

      }
    );


  document
    .querySelectorAll(
      "[data-equipment-level-step]"
    )
    .forEach(
      button => {

        button.addEventListener(
          "click",
          () => {

            const item =
              getItem(
                button.dataset
                  .equipmentInstanceId
              );

            if (!item) {
              return;
            }

            const step =
              Number(
                button.dataset
                  .equipmentLevelStep
              ) || 0;

            setEnhancementLevel(
              item.instanceId,
              item.enhancementLevel +
                step
            );

          }
        );

      }
    );


  document
    .querySelectorAll(
      "[data-equipment-level-input]"
    )
    .forEach(
      input => {

        input.addEventListener(
          "change",
          () => {

            setEnhancementLevel(
              input.dataset
                .equipmentLevelInput,
              input.value
            );

          }
        );

      }
    );


  document
    .querySelectorAll(
      "[data-equipment-level-range]"
    )
    .forEach(
      input => {

        input.addEventListener(
          "change",
          () => {

            setEnhancementLevel(
              input.dataset
                .equipmentLevelRange,
              input.value
            );

          }
        );

      }
    );


  document
    .querySelectorAll(
      "[data-equipment-level-max]"
    )
    .forEach(
      button => {

        button.addEventListener(
          "click",
          () => {

            setEnhancementLevel(
              button.dataset
                .equipmentLevelMax,
              affordableEnhancementMax(getItem(button.dataset.equipmentLevelMax))
            );

          }
        );

      }
    );


  document
    .querySelectorAll(
      "[data-equipment-ascension-step]"
    )
    .forEach(
      button => {

        button.addEventListener(
          "click",
          () => {

            const item =
              getItem(
                button.dataset
                  .equipmentInstanceId
              );

            if (!item) {
              return;
            }

            const step =
              Number(
                button.dataset
                  .equipmentAscensionStep
              ) || 0;

            setAscensionLevel(
              item.instanceId,
              item.ascensionLevel +
                step
            );

          }
        );

      }
    );


  document
    .querySelectorAll(
      "[data-equipment-ascension-select]"
    )
    .forEach(
      select => {

        select.addEventListener(
          "change",
          () => {

            setAscensionLevel(
              select.dataset
                .equipmentAscensionSelect,
              select.value
            );

          }
        );

      }
    );


  document
    .querySelectorAll(
      "[data-equipment-ascension-max]"
    )
    .forEach(
      button => {

        button.addEventListener(
          "click",
          () => {

            setAscensionLevel(
              button.dataset
                .equipmentAscensionMax,
              EQUIPMENT_MAX_ASCENSION
            );

          }
        );

      }
    );

}
