import { loadAchievementPlannerState, loadEquipmentState } from "./storage.js";
import { calculateAchievementStats, getAchievementProgressCost, planAchievementLevel } from "./achievements.js";
import { getEquipmentStats, getEquipmentInstanceCost } from "./palmon-equipment.js";

const fmt=n=>Number(n).toLocaleString("en-US",{maximumFractionDigits:2});
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const elements=["Water","Fire","Earth","Electric"];
const stats=["attack","defense","hp","critRate","critDamage","accuracy","tenacity","rageSkillDamage","finalDamage"];
const aliases={critChance:"critRate",rageSkillDamageBonus:"rageSkillDamage"};
const flatScale={attack:1000,defense:200,hp:100000};
function weighted(stat,value,unit,weights){
  stat=aliases[stat]||stat;
  return (weights[stat]||0)*value/(unit==="percent"?1:(flatScale[stat]||1));
}
function achievementScore(result,weights,composition){
  const total=elements.reduce((sum,e)=>sum+(composition[e]||0),0);
  const score=group=>Object.entries(group||{}).reduce((sum,[stat,row])=>sum+weighted(stat,row.flat||0,"flat",weights)+weighted(stat,row.percent||0,"percent",weights),0);
  return score(result.general)+elements.reduce((sum,e)=>sum+score(result.elements[e])*(total?(composition[e]||0)/total:0),0);
}
function gearScore(result,weights){
  return [...result.mainStats,...result.extraEffects].reduce((sum,row)=>sum+weighted(row.stat,row.value,row.unit,weights),0);
}
export function rankAchievementUpgrades(definitions,current,budget,weights,composition){
  const cost=getAchievementProgressCost(definitions,current), baseline=achievementScore(calculateAchievementStats(current,definitions),weights,composition);
  const rows=[];
  for(const item of definitions){
    if(!current.unlocked[item.name])continue;
    for(const level of item.levels){
      if(level.level<=(current.levels[item.name]||1))continue;
      const target=planAchievementLevel(definitions,current,item.name,level.level);
      if(!target)continue;
      const spend=getAchievementProgressCost(definitions,target)-cost;
      const gain=achievementScore(calculateAchievementStats(target,definitions),weights,composition)-baseline;
      if(spend>=0&&spend<=budget&&gain>0)rows.push({name:item.name,target:level.level,cost:spend,gain,changes:definitions.filter(d=>(target.levels[d.name]||0)!==(current.levels[d.name]||0)).map(d=>d.name+" Lv"+target.levels[d.name]).join(", ")});
    }
  }
  return rows.sort((a,b)=>b.gain-a.gain||a.cost-b.cost);
}
export function rankEquipmentUpgrades(data,inventory,budget,weights){
  const rows=[];
  for(const item of inventory){
    const definition=data.equipment.find(d=>d.id===item.equipmentId&&d.rarity==="UR");
    if(!definition)continue;
    const baseCost=getEquipmentInstanceCost(data,item), base=gearScore(getEquipmentStats({equipmentData:data,equipmentId:item.equipmentId,level:item.enhancementLevel,ascension:item.ascensionLevel}),weights);
    for(let level=item.enhancementLevel;level<=100;level++){
      for(let ascension=item.ascensionLevel;ascension<=10;ascension++){
        if(level===item.enhancementLevel&&ascension===item.ascensionLevel)continue;
        const cost=getEquipmentInstanceCost(data,{enhancementLevel:level,ascensionLevel:ascension});
        const xp=cost.enhancementXp-baseCost.enhancementXp,pearls=cost.opusPearls-baseCost.opusPearls;
        if(xp>budget.enhancementXp||pearls>budget.opusPearls)continue;
        const gain=gearScore(getEquipmentStats({equipmentData:data,equipmentId:item.equipmentId,level,ascension}),weights)-base;
        if(gain>0)rows.push({name:definition.name,id:item.instanceId,level,ascension,xp,pearls,gain});
      }
    }
  }
  return rows.sort((a,b)=>b.gain-a.gain||a.pearls-b.pearls||a.xp-b.xp);
}
let dataPromise;
export async function renderOptimizer(){
  const root=document.getElementById("optimizer-root");if(!root)return;
  root.textContent="Loading optimizer…";
  try{
    dataPromise ||= Promise.all(["achievements","equipment"].map(async n=>{const r=await fetch("./data/"+n+".json");if(!r.ok)throw Error(n);return r.json();}));
    const [a,e]=await dataPromise;
    const achievement=loadAchievementPlannerState(),equipment=loadEquipmentState();
    const inventory=equipment.currentItems||equipment.items;
    const xp=Object.entries(equipment.temperitCounts).reduce((sum,[type,count])=>sum+count*(e.enhancement.temperitXp[type]||0),0);
    root.innerHTML=`<section class="shared-planner"><h3>Upgrade preferences</h3><p>Recommendations are individual alternatives, not a combined global optimum or a damage prediction. Existing unlocked achievements and owned UR gear only. No refunds or redistribution are modeled here.</p>
    <div class="build-mode-toggle"><label>Mode <select id="opt-mode"><option value="achievement">Achievements</option><option value="equipment">Equipment</option></select></label></div>
    <div class="opt-fields"><label>UR Tokens<input id="opt-tokens" type="number" min="0" value="${achievement.ownedTokens}"></label><label>Opus Pearls<input id="opt-pearls" type="number" min="0" value="${equipment.ownedOpusPearls}"></label><label>Enhancement XP<input id="opt-xp" type="number" min="0" value="${xp}"></label></div>
    <h4>Stat priorities</h4><div class="opt-fields">${stats.map(stat=>`<label>${stat}<select data-opt-stat="${stat}">${["Ignore","Low","Medium","High"].map((label,i)=>`<option value="${i}" ${i===2&&["attack","defense","hp"].includes(stat)?"selected":""}>${label}</option>`).join("")}</select></label>`).join("")}</div>
    <h4>Element composition (Achievements)</h4><div class="opt-fields">${elements.map(e=>`<label>${e}<input type="number" min="0" max="7" step="1" data-opt-element="${e}" value="${e==="Water"?7:0}"></label>`).join("")}</div><p>Flat score scales: 1,000 Attack, 200 Defense, 100,000 HP = 1 point; 1% = 1 point before priority weighting. These are configurable-model assumptions, not in-game equivalences.</p><button class="equipment-add-button" id="opt-run">Find upgrades</button></section><section id="opt-results" aria-live="polite"></section>`;
    root.querySelector("#opt-run").addEventListener("click",()=>{
      const weights=Object.fromEntries([...root.querySelectorAll("[data-opt-stat]")].map(x=>[x.dataset.optStat,Number(x.value)]));
      const composition=Object.fromEntries([...root.querySelectorAll("[data-opt-element]")].map(x=>[x.dataset.optElement,Math.max(0,Math.floor(Number(x.value)||0))]));
      const count=Object.values(composition).reduce((a,b)=>a+b,0);
      const mode=root.querySelector("#opt-mode").value, output=root.querySelector("#opt-results");
      if(mode==="achievement"&&(count<1||count>7)){output.textContent="Enter a squad of 1–7 Palmon.";return;}
      const num=id=>Math.max(0,Math.floor(Number(root.querySelector(id).value)||0));
      const rows=mode==="achievement"?rankAchievementUpgrades(a.achievements,achievement.current,num("#opt-tokens"),weights,composition):rankEquipmentUpgrades(e,inventory,{opusPearls:num("#opt-pearls"),enhancementXp:num("#opt-xp")},weights);
      output.innerHTML=`<h3>Top affordable alternatives</h3><div class="shared-table-scroll"><table class="shared-comparison"><thead><tr><th>Upgrade</th><th>Cost</th><th>Score gain</th></tr></thead><tbody>${rows.slice(0,20).map(r=>`<tr><th>${esc(r.name)} ${mode==="achievement"?"Lv"+r.target:"("+esc(r.id)+") · Lv"+r.level+" · Asc "+r.ascension}<small class="opt-detail">${esc(r.changes||"")}</small></th><td>${mode==="achievement"?fmt(r.cost)+" Tokens":fmt(r.pearls)+" Pearls / "+fmt(r.xp)+" XP"}</td><td>+${fmt(r.gain)}</td></tr>`).join("")||'<tr><td colspan="3">No affordable upgrades for these priorities.</td></tr>'}</tbody></table></div>`;
    });
  }catch(error){dataPromise=null;root.textContent="Could not load optimizer data: "+error.message;}
}
