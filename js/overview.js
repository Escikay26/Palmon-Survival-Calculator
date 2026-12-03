import { loadAchievementPlannerState, loadEquipmentState } from "./storage.js";
import { getAchievementProgressCost, normalizeAchievementDependencies } from "./achievements.js";
import { getEquipmentInstanceCost, getEquipmentDefinition } from "./palmon-equipment.js";

let definitionsPromise;
function loadDefinitions() {
  if (!definitionsPromise) {
    definitionsPromise = Promise.all(["achievements", "equipment"].map(async name => {
      const response = await fetch("./data/" + name + ".json");
      if (!response.ok) throw new Error("Could not load " + name);
      return response.json();
    })).catch(error => {
      definitionsPromise = null;
      throw error;
    });
  }
  return definitionsPromise;
}

export function getOverviewEquipmentCost(data, state) {
  // Budget mode retains the actual invested resources in its original snapshot.
  if (!Array.isArray(state.currentItems) && state.buildMode === "budget") return { ...state.budgetBaseCost };
  return (state.currentItems || state.items).reduce((total, item) => {
    if (!getEquipmentDefinition(data, item.equipmentId)) return total;
    const cost = getEquipmentInstanceCost(data, item);
    total.enhancementXp += cost.enhancementXp;
    total.opusPearls += cost.opusPearls;
    return total;
  }, { enhancementXp: 0, opusPearls: 0 });
}

export async function renderOverview() {
  try {
    const [achievementData, equipmentData] = await loadDefinitions();
    const definitions = achievementData.achievements || [];
    const current = normalizeAchievementDependencies(definitions, loadAchievementPlannerState().current);
    const urTokens = getAchievementProgressCost(definitions, current);
    const equipment = getOverviewEquipmentCost(equipmentData, loadEquipmentState());
    const values = {
      "hub-ur-tokens": urTokens,
      "hub-opus-pearls": equipment.opusPearls,
      "hub-enhancement-xp": equipment.enhancementXp
    };
    for (const [id, value] of Object.entries(values)) {
      const element = document.getElementById(id);
      if (element) element.textContent = Number(value).toLocaleString("en-US");
    }
  } catch (error) {
    console.error("Could not calculate overview resources.", error);
  }
}
