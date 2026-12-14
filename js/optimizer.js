import { applyEquipmentOptimizerPlan } from "./equipment.js";
import { loadAchievementPlannerState, loadEquipmentState } from "./storage.js";
import { calculateAchievementStats, getAchievementProgressCost, planAchievementLevel, applyAchievementOptimizerPlan } from "./achievements.js";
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
// Exact multiple-choice knapsack for independent prerequisite-connected components.
export function optimizeAchievements(definitions,current,budget,weights,composition,redistribute=false){
  const baseCost=getAchievementProgressCost(definitions,current);
  const baseScore=achievementScore(calculateAchievementStats(current,definitions),weights,composition);
  const capacity=Math.max(0,Math.floor(budget))+(redistribute?baseCost:0);
  const unlocked=definitions.filter(d=>current.unlocked[d.name]);
  const byName=new Map(unlocked.map(d=>[d.name,d]));
  const children=new Map(unlocked.map(d=>[d.name,[]]));
  for(const d of unlocked)if(children.has(d.prerequisite))children.get(d.prerequisite).push(d);
  const roots=unlocked.filter(d=>!byName.has(d.prerequisite));
  const options=[];
  const visited=new Set();
  function subtree(d,parentMax){
    visited.add(d.name);
    const out=[];
    const min=redistribute?1:(Number(current.levels[d.name])||1);
    for(const row of d.levels){
      if(row.level<min||(d.prerequisite&&!parentMax&&row.level>1))continue;
      const snapshot={levels:{[d.name]:row.level},unlocked:{[d.name]:true}};
      const score=achievementScore(calculateAchievementStats(snapshot,[d]),weights,composition);
      const full=d.levels.reduce((sum,r)=>sum+(r.level<=row.level?r.cost:0),0);
      const actual=d.levels.reduce((sum,r)=>sum+(r.level<=(current.levels[d.name]||1)?r.cost:0),0);
      let states=[{cost:redistribute?full:full-actual,score,levels:snapshot.levels}];
      for(const child of children.get(d.name)||[]){
        const branch=subtree(child,row.level===6);
        states=states.flatMap(a=>branch.map(b=>({cost:a.cost+b.cost,score:a.score+b.score,levels:{...a.levels,...b.levels}}))).filter(x=>x.cost<=capacity);
      }
      out.push(...states);
    }
    return out;
  }
  for(const root of roots)options.push(subtree(root,!root.prerequisite));
  if(visited.size!==unlocked.length)throw Error("Unsupported cyclic prerequisite data.");
  let frontier=[{cost:0,score:0,levels:{}}];
  for(const group of options){
    const map=new Map();
    for(const a of frontier)for(const b of group){
      const cost=a.cost+b.cost;if(cost>capacity)continue;
      const score=a.score+b.score;
      if(!map.has(cost)||score>map.get(cost).score+1e-9)map.set(cost,{cost,score,levels:{...a.levels,...b.levels}});
    }
    let best=-Infinity;
    frontier=[...map.values()].sort((a,b)=>a.cost-b.cost).filter(x=>{if(x.score<=best+1e-9)return false;best=x.score;return true;});
  }
  const best=frontier.at(-1);
  if(!best)return {target:current,cost:0,gain:0,exact:true};
  const target={levels:{...current.levels,...best.levels},unlocked:{...current.unlocked}};
  return {target,cost:getAchievementProgressCost(definitions,target)-baseCost,gain:achievementScore(calculateAchievementStats(target,definitions),weights,composition)-baseScore,exact:true};
}

// Two-resource multiple-choice search. Pareto-prune per-item and global states;
// cap global frontier to keep browser runtime predictable on large inventories.
export function optimizeEquipment(data,inventory,budget,weights,limit=2500){
  const owned=inventory.filter(item=>data.equipment.some(d=>d.id===item.equipmentId&&d.rarity==="UR"));
  const xpBudget=Math.max(0,Math.floor(budget.enhancementXp)),pearlBudget=Math.max(0,Math.floor(budget.opusPearls));
  let exact=true,frontier=[{xp:0,pearls:0,gain:0,targets:[]}];
  function pareto(states){
    const map=new Map();
    for(const s of states){const k=s.xp+"|"+s.pearls;if(!map.has(k)||s.gain>map.get(k).gain+1e-9)map.set(k,s);}
    const sorted=[...map.values()].sort((a,b)=>a.pearls-b.pearls||a.xp-b.xp||b.gain-a.gain);
    const xs=[...new Set(sorted.map(s=>s.xp))].sort((a,b)=>a-b),positions=new Map(xs.map((x,i)=>[x,i+1])),bit=new Float64Array(xs.length+1);bit.fill(-Infinity);
    const kept=[];
    for(const s of sorted){
      const i=positions.get(s.xp);let best=-Infinity;
      for(let j=i;j>0;j-=j&-j)best=Math.max(best,bit[j]);
      if(best>=s.gain-1e-9)continue;
      kept.push(s);for(let j=i;j<bit.length;j+=j&-j)bit[j]=Math.max(bit[j],s.gain);
    }
    if(kept.length<=limit)return kept;
    exact=false;
    // Keep high scores and low-cost anchors for both resource dimensions.
    const top=[...kept].sort((a,b)=>b.gain-a.gain||a.pearls-b.pearls||a.xp-b.xp);
    const chosen=new Set(top.slice(0,Math.floor(limit*.6)));
    const remaining=limit-chosen.size;
    const byXp=[...kept].sort((a,b)=>a.xp-b.xp||a.pearls-b.pearls),byPearl=kept;
    for(let i=0;i<remaining;i++){const source=i%2?byXp:byPearl;chosen.add(source[Math.floor((i/remaining)*(source.length-1))]);}
    return [...chosen];
  }
  for(const item of owned){
    const baseCost=getEquipmentInstanceCost(data,item),base=gearScore(getEquipmentStats({equipmentData:data,equipmentId:item.equipmentId,level:item.enhancementLevel,ascension:item.ascensionLevel}),weights);
    const choices=[];
    for(let level=item.enhancementLevel;level<=100;level++){
      for(let ascension=item.ascensionLevel;ascension<=10;ascension++){
        const target={...item,enhancementLevel:level,ascensionLevel:ascension};
        const cost=getEquipmentInstanceCost(data,target),xp=cost.enhancementXp-baseCost.enhancementXp,pearls=cost.opusPearls-baseCost.opusPearls;
        if(xp>xpBudget||pearls>pearlBudget)continue;
        const gain=gearScore(getEquipmentStats({equipmentData:data,equipmentId:item.equipmentId,level,ascension}),weights)-base;
        choices.push({xp,pearls,gain,targets:[target]});
      }
    }
    const group=pareto(choices);
    let next=[];
    for(const a of frontier){
      for(const b of group){
        const xp=a.xp+b.xp,pearls=a.pearls+b.pearls;if(xp>xpBudget||pearls>pearlBudget)continue;
        next.push({xp,pearls,gain:a.gain+b.gain,targets:[...a.targets,...b.targets]});
      }
      if(next.length>50000)next=pareto(next);
    }
    frontier=pareto(next);
  }
  const best=frontier.sort((a,b)=>b.gain-a.gain||a.pearls-b.pearls||a.xp-b.xp)[0]||{xp:0,pearls:0,gain:0,targets:owned};
  return {...best,exact};
}

let dataPromise;
export async function renderOptimizer(){
  const root=document.getElementById("optimizer-root");if(!root)return;
  root.textContent="Loading optimizer…";
  try{
    dataPromise ||= Promise.all(["achievements","equipment"].map(async n=>{const r=await fetch("./data/"+n+".json");if(!r.ok)throw Error(n);return r.json();}));
    const [a,e]=await dataPromise;
    const achievement=loadAchievementPlannerState(),equipment=loadEquipmentState();
    const inventory=(equipment.currentItems||equipment.items).filter(item=>e.equipment.some(d=>d.id===item.equipmentId&&d.rarity==="UR"));
    const xp=Object.entries(equipment.temperitCounts).reduce((sum,[type,count])=>sum+count*(e.enhancement.temperitXp[type]||0),0);
    root.innerHTML=`<section class="shared-planner"><h3>Upgrade preferences</h3><p>Optimize a complete upgrade combination from actual progress. Scores are planning estimates, not damage predictions.</p>
    <div class="build-mode-toggle"><label>Mode <select id="opt-mode"><option value="achievement">Achievements</option><option value="equipment">Equipment</option></select></label></div>
    <div class="opt-fields"><label data-opt-mode="achievement"><span><img class="game-resource-icon" src="./assets/resources/ur-token.png" alt=""> UR Tokens</span><input id="opt-tokens" type="number" min="0" value="${achievement.ownedTokens}"></label><label data-opt-mode="equipment" hidden><span><img class="game-resource-icon" src="./assets/resources/opus-pearl.png" alt=""> Opus Pearls</span><input id="opt-pearls" type="number" min="0" value="${equipment.ownedOpusPearls}"></label><label data-opt-mode="equipment" hidden><span><img class="game-resource-icon" src="./assets/resources/temperit-large.png" alt=""> Enhancement XP</span><input id="opt-xp" type="number" min="0" value="${xp}"></label></div>
    <label data-opt-mode="achievement"><input type="checkbox" id="opt-redistribute"> Allow redistribution of invested UR Tokens</label>
    <h4>Stat priorities</h4><div class="opt-fields">${stats.map(stat=>`<label>${stat.replace(/([A-Z])/g," $1").replace(/^./,x=>x.toUpperCase())}<select data-opt-stat="${stat}">${["Ignore","Low","Medium","High"].map((label,i)=>`<option value="${i}" ${i===2&&["attack","defense","hp"].includes(stat)?"selected":""}>${label}</option>`).join("")}</select></label>`).join("")}</div>
    <div data-opt-mode="achievement"><h4>Element composition</h4><div class="opt-fields">${elements.map(e=>`<label>${e}<input type="number" min="0" max="7" step="1" data-opt-element="${e}" value="${e==="Water"?7:0}"></label>`).join("")}</div></div>
    <details><summary>Scoring assumptions</summary><p>1,000 flat Attack, 200 Defense, 100,000 HP = 1 point; 1 percentage point = 1 point, multiplied by priority. Element bonuses are weighted by squad share. Equipment scores assume equal weight per item. These are not verified in-game equivalences.</p></details>
    <button class="equipment-add-button" id="opt-run">Find upgrade combination</button></section><section id="opt-results" aria-live="polite"></section>`;
    const modeField=root.querySelector("#opt-mode"),output=root.querySelector("#opt-results");
    const clear=()=>{output.innerHTML="";};
    root.querySelectorAll("input,select").forEach(field=>field.addEventListener("change",clear));
    modeField.addEventListener("change",()=>root.querySelectorAll("[data-opt-mode]").forEach(el=>el.hidden=el.dataset.optMode!==modeField.value));
    root.querySelector("#opt-run").addEventListener("click",()=>{
      try{
      const weights=Object.fromEntries([...root.querySelectorAll("[data-opt-stat]")].map(x=>[x.dataset.optStat,Number(x.value)]));
      const composition=Object.fromEntries([...root.querySelectorAll("[data-opt-element]")].map(x=>[x.dataset.optElement,Math.max(0,Math.floor(Number(x.value)||0))]));
      const count=Object.values(composition).reduce((a,b)=>a+b,0),mode=modeField.value;
      if(mode==="achievement"&&(count<1||count>7)){output.textContent="Enter a squad of 1–7 Palmon.";return;}
      if(!Object.values(weights).some(v=>v>0)){output.textContent="Choose at least one stat priority.";return;}
      const num=id=>Math.max(0,Math.floor(Number(root.querySelector(id).value)||0));
      const achievementMode=mode==="achievement";
      const tokenBudget=num("#opt-tokens"),budget={opusPearls:num("#opt-pearls"),enhancementXp:num("#opt-xp")};
      const result=achievementMode?optimizeAchievements(a.achievements,achievement.current,tokenBudget,weights,composition,root.querySelector("#opt-redistribute").checked):optimizeEquipment(e,inventory,budget,weights);
      const rows = achievementMode
        ? a.achievements.filter(d=>(result.target.levels[d.name]||0)!==(achievement.current.levels[d.name]||0)).map(d=>({
          name:d.name, before:"Lv "+achievement.current.levels[d.name], after:"Lv "+result.target.levels[d.name],
          direction:Number(result.target.levels[d.name])>Number(achievement.current.levels[d.name])?"up":"down"
        }))
        : result.targets.filter(t=>{const b=inventory.find(i=>i.instanceId===t.instanceId);return t.enhancementLevel!==b.enhancementLevel||t.ascensionLevel!==b.ascensionLevel;}).map(t=>{
          const b=inventory.find(i=>i.instanceId===t.instanceId);
          return {name:e.equipment.find(d=>d.id===t.equipmentId).name+" ("+t.instanceId+")",before:"Lv "+b.enhancementLevel+" · Asc "+b.ascensionLevel,after:"Lv "+t.enhancementLevel+" · Asc "+t.ascensionLevel,direction:"up"};
        });
      const withinActual=achievementMode?result.cost<=achievement.ownedTokens:result.xp<=xp&&result.pearls<=equipment.ownedOpusPearls;
      output.innerHTML=`<section class="shared-planner"><h3>${result.exact?"Best combination for these priorities":"Best combination found (bounded search)"}</h3><p>Score gain: ${fmt(result.gain)} · ${achievementMode?(result.cost<0?"Net refund: "+fmt(-result.cost):"Net cost: "+fmt(result.cost))+" UR Tokens":fmt(result.pearls)+" Pearls / "+fmt(result.xp)+" XP"}</p><p>${achievementMode?fmt(tokenBudget-result.cost)+" Tokens remaining":fmt(budget.opusPearls-result.pearls)+" Pearls / "+fmt(budget.enhancementXp-result.xp)+" XP remaining"}</p><div class="shared-table-scroll"><table class="shared-comparison optimizer-results-table"><thead><tr><th scope="col">Upgrade</th><th scope="col">Current</th><th scope="col" class="optimizer-change-cell">Change</th><th scope="col">Planned</th></tr></thead><tbody>${rows.map(r=>`<tr><th scope="row">${esc(r.name)}</th><td>${esc(r.before)}</td><td class="optimizer-change-cell"><span class="optimizer-direction ${r.direction}" role="img" aria-label="${r.direction==="up"?"Upgrade":"Downgrade"}" title="${r.direction==="up"?"Upgrade":"Downgrade"}">${r.direction==="up"?"↑":"↓"}</span></td><td>${esc(r.after)}</td></tr>`).join("")||'<tr><td colspan="4">No beneficial changes within budget.</td></tr>'}</tbody></table></div><p>Applying replaces the existing Upgrade Plan, not Current Progress. ${withinActual?"":"Result exceeds actual saved resources. Adjust your budget or update Current Progress."}</p><button class="equipment-add-button" id="opt-apply" ${rows.length&&withinActual?"":"disabled"}>Apply to Upgrade Plan</button><p id="opt-apply-status" role="status"></p></section>`;
      output.querySelector("#opt-apply").addEventListener("click",()=>{
        if(!confirm("Replace the existing Upgrade Plan with this combination? Current Progress and resources will not change."))return;
        const nowA=loadAchievementPlannerState(),nowE=loadEquipmentState();
        const unchanged=achievementMode?JSON.stringify(nowA.current)===JSON.stringify(achievement.current):JSON.stringify(nowE.currentItems||nowE.items)===JSON.stringify(equipment.currentItems||equipment.items);
        const ok=unchanged&&(achievementMode?applyAchievementOptimizerPlan(result.target):applyEquipmentOptimizerPlan(result.targets));
        if(ok)window.dispatchEvent(new CustomEvent("palmon-navigate",{detail:{page:achievementMode?"achievements":"equipment"}}));
        else output.querySelector("#opt-apply-status").textContent="Saved progress or resources changed. Reopen the optimizer and calculate again.";
      });
      }catch(error){output.textContent="Optimization failed: "+error.message;}
    });
  }catch(error){dataPromise=null;root.textContent="Could not load optimizer data: "+error.message;}
}
