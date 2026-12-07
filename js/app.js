import {
  initAchievementSystem
} from "./achievements.js";

import {
  initEquipmentSystem
} from "./equipment.js";

import {
  initBossPalmonSystem
} from "./boss-palmon.js";

import {
  initResearchSystem
} from "./research.js";

import { renderOverview } from "./overview.js";
import { renderOptimizer } from "./optimizer.js";
import { exportPlannerBackup, importPlannerBackup } from "./storage.js";

import {
  clearAchievementState,
  clearEquipmentState,
  clearBossPalmonState,
  clearResearchState,
  clearAllPlannerState
} from "./storage.js";


// =============================
// PAGE STATE
// =============================

let currentPage =
  "overview";


// =============================
// NAVIGATION
// =============================

function showPage(
  pageName
) {
  const targetPage =
    document.getElementById(
      `page-${pageName}`
    );


  if (!targetPage) {
    console.error(
      `Page not found: ${pageName}`
    );

    return;
  }


  currentPage =
    pageName;


  document
    .querySelectorAll(
      ".app-page"
    )
    .forEach(
      page => {
        page.classList.remove(
          "active"
        );
      }
    );


  document
    .querySelectorAll(
      ".nav-button"
    )
    .forEach(
      button => {
        button.classList.remove(
          "active"
        );
      }
    );


  targetPage.classList.add(
    "active"
  );
  if (pageName === "overview") renderOverview();
  if (pageName === "optimizer") renderOptimizer();


  const activeButton =
    document.querySelector(
      `.nav-button[data-page="${pageName}"]`
    );


  if (activeButton) {
    activeButton.classList.add(
      "active"
    );
  }


  window.dispatchEvent(
    new CustomEvent(
      "palmon-page-shown",
      {
        detail: {
          page:
            pageName
        }
      }
    )
  );
}


function addNavigationListeners() {
  document
    .querySelectorAll(
      ".nav-button, .hub-tool[data-page]"
    )
    .forEach(
      button => {

        button.addEventListener(
          "click",
          () => {

            const page =
              button.dataset.page;


            showPage(
              page
            );

          }
        );

      }
    );
}


// =============================
// RESET HELPERS
// =============================

function reloadAfterReset() {
  window.location.reload();
}


function addResetListener({
  buttonId,
  message,
  reset
}) {
  const button =
    document.getElementById(
      buttonId
    );


  if (!button) {
    return;
  }


  button.addEventListener(
    "click",
    () => {

      const confirmed =
        window.confirm(
          message
        );


      if (!confirmed) {
        return;
      }


      reset();

      reloadAfterReset();

    }
  );
}


// =============================
// RESET LISTENERS
// =============================

function addResetListeners() {

  // ---------------------------------
  // GLOBAL RESET
  // ---------------------------------

  addResetListener({
    buttonId:
      "reset-all-button",

    message:
      "Reset ALL saved calculator progress?\n\nAchievements, Equipment, Boss Palmon, Research and previously saved Teams will all be reset.",

    reset:
      clearAllPlannerState
  });


  // ---------------------------------
  // ACHIEVEMENTS
  // ---------------------------------

  addResetListener({
    buttonId:
      "achievements-reset-button",

    message:
      "Reset all Achievement progress, UR Tokens and build settings?",

    reset:
      clearAchievementState
  });


  // ---------------------------------
  // EQUIPMENT
  // ---------------------------------

  addResetListener({
    buttonId:
      "equipment-reset-button",

    message:
      "Reset all Equipment inventory, levels, Ascension and budget settings?",

    reset:
      clearEquipmentState
  });


  // ---------------------------------
  // BOSS PALMON
  // ---------------------------------

  addResetListener({
    buttonId:
      "boss-palmon-reset-button",

    message:
      "Reset all Boss Palmon progress?",

    reset:
      clearBossPalmonState
  });


  // ---------------------------------
  // RESEARCH
  // ---------------------------------

  addResetListener({
    buttonId:
      "research-reset-all-button",

    message:
      "Reset ALL Research progress?\n\nThis resets every Research tree.",

    reset:
      clearResearchState
  });
}


// =============================
// START APP
// =============================

function addBackupListeners() {
  const status = document.getElementById("backup-status");
  const file = document.getElementById("backup-file");
  document.getElementById("backup-export")?.addEventListener("click",()=>{
    try {
      const url=URL.createObjectURL(new Blob([JSON.stringify(exportPlannerBackup(),null,2)],{type:"application/json"}));
      const link=document.createElement("a");link.href=url;link.download="palmon-backup-"+new Date().toISOString().slice(0,10)+".json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      status.textContent="Backup exported.";
    }catch(error){status.textContent=error.message;}
  });
  document.getElementById("backup-import")?.addEventListener("click",()=>file.click());
  file?.addEventListener("change",async()=>{
    try {
      if(!file.files[0])return;
      if(file.files[0].size>10000000)throw new Error("Backup exceeds 10 MB.");
      const backup=JSON.parse(await file.files[0].text());
      if(!confirm("Replace all locally saved progress with this backup? Export your current data first if needed."))return;
      importPlannerBackup(backup);location.reload();
    }catch(error){status.textContent="Import failed: "+error.message;}finally{file.value="";}
  });
}

function initTheme() {
  const button=document.getElementById("theme-toggle");
  const media=window.matchMedia("(prefers-color-scheme: dark)");
  let preference=null;
  try { preference=localStorage.getItem("palmonTheme"); } catch (_) {}
  const apply=theme=>{
    document.documentElement.dataset.theme=theme;
    button.textContent=theme==="dark"?"Light mode":"Dark mode";
    button.setAttribute("aria-pressed",String(theme==="dark"));
  };
  apply(preference==="dark"||preference==="light"?preference:media.matches?"dark":"light");
  button.addEventListener("click",()=>{
    preference=document.documentElement.dataset.theme==="dark"?"light":"dark";
    apply(preference);
    try { localStorage.setItem("palmonTheme",preference); } catch (_) {}
  });
  media.addEventListener?.("change",event=>{if(!preference)apply(event.matches?"dark":"light");});
}
function initGuides() {
  const dialog=document.getElementById("shared-guide");
  if(!dialog)return;
  document.querySelectorAll("[data-guide]").forEach(button=>button.addEventListener("click",()=>{
    const template=document.getElementById("guide-"+button.dataset.guide);
    if(!template)return;
    document.getElementById("shared-guide-content").replaceChildren(template.content.cloneNode(true));
    dialog.showModal();
  }));
  dialog.querySelector("[data-guide-close]").addEventListener("click",()=>dialog.close());
  dialog.addEventListener("click",event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}});
}
async function startApp() {
  initGuides();
  window.addEventListener("palmon-navigate",event=>showPage(event.detail.page));
  initTheme();
  addBackupListeners();

  addNavigationListeners();

  addResetListeners();

  showPage(
    currentPage
  );


  await Promise.all([
    initAchievementSystem(),
    initEquipmentSystem(),
    initBossPalmonSystem(),
    initResearchSystem()
  ]);


  // Team builder code and saved assignments are retained but no longer initialized.
  if (currentPage === "overview") renderOverview();
}


startApp();
