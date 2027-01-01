import{l as S,f as o,y as E}from"./honor-store-DgkIu8_e.js";import{G as _,H as A,I as x,O as C,V as h,X as D}from"./catalog-data-DsE43Wcp.js";import{n as y,L,i as N}from"./world-blueprints-CpxW3D3i.js";import{s as W}from"./index-D34HXXyN.js";import"./solver-core-C8UxUOIZ.js";import"./board-renderer-uUhRIUh_.js";const H={step_pilgrimage:"Diagonals, Anti-Knight, Anti-King, and Non-Consecutive rules intertwine for global step-logic mastery.",line_symphony:"Thermos, Whispers, Renban, and Entropic lines harmonize in rich multi-step line deductions.",arithmetic_cages:"Killer cages, Calcudoku operations, and Arrow sums clash in sharp arithmetic decomposition.",outside_winds:"Sandwich, Skyscraper, X-Sum, and Battlefield clues frame the board for pure outside-in logic.",nikoli_crossover:"Yin-Yang, Star Battle, Akari, Hitori, and Tents bring classic paper-and-pencil logic to the grid.",value_alchemy:"Doublers, Negators, Nullifiers, and 159 Indexing twist digit values and defy routine intuition.",topology_realm:"Jigsaw regions, Squishdoku, Toroidal wrap-around, and Circular grids break standard 3×3 boundaries.",mist_dawn:"Fog of War pairs with Whispers, Thermos, Search-9, and Calcudoku to illuminate hidden terrain.",swift_precision:"Crisp local markers and brisk rulesets test sharp pattern recognition and rapid solving.",chaos_construction:"Chaos Construction, Deconstruction, and Liar rules rebuild spatial order from the ground up.",monochrome_duel:"Kropki dots, Odd/Even, Battenburg, and Sum/Diff dots showcase crisp binary logic.",omni_allstars:"Iconic classics, crowd-favorite mashups, and grandmaster finales put your full mastery to the test."};function F(d){const s=N(),r=_(),a=A(r),l=d.store.weeklyGauntlet?.[r],u=x(l),c=C(l),w=S().weeklyTrophies?.[a.weekKey],m=e=>e?`<span class="camp-seal-done">🏆 ${s?`Weekly Trophy Earned · ${e.badgeTier}`:`已获本周金杯 · ${e.badgeTier}`} · ${o(e.totalSec)}</span>`:"",i=document.createElement("div");i.className="weekly-modal-body";let g=null;const b=a.stages.map(e=>{const n=l?.stages[e.index],t=!!n,p=!t&&(e.index===0||!!l?.stages[e.index-1]),k=e.kind==="mashup"&&e.mashupRecipe?s?e.mashupRecipe.enName:e.mashupRecipe.name:y(h[e.variant]),v=L(D[e.difficulty]),$=e.rules.map(T=>y(h[T],!0)).join(" + ");return`
        <div class="weekly-stage-card${t?" is-done":""}${p?" is-next":""}">
          <div class="wsc-head">
            <span class="wsc-step">${s?e.labelEn:e.labelZh}</span>
            <span class="wsc-diff is-tier-${e.difficulty}">${v}</span>
          </div>
          <div class="wsc-main">
            <strong class="wsc-title">${k}</strong>
            <span class="wsc-rules">${$}</span>
          </div>
          <div class="wsc-foot">
            ${t&&n?`<span class="wsc-cleared-tag">✦ ${s?"Cleared":"已通关"} · ${o(n.elapsedSeconds)} · ${n.badgeTier}</span>`:`<span class="wsc-pending-tag">${p?s?"Ready to challenge":"当前挑战关卡":s?"Playable anytime":"随时可开战"}</span>`}
            <button type="button" class="wsc-go-btn${p?" is-primary":""}" data-stage-idx="${e.index}">
              ${t?s?"Replay":"再战":s?"Play →":"开战 →"}
            </button>
          </div>
        </div>
      `}).join(""),f=s?H[a.themeId]??"This week’s rotating themed 3-stage deterministic gauntlet.":a.themeDescZh;i.innerHTML=`
    <div class="weekly-banner-summary" style="border-left: 3.5px solid ${a.themeAccent}; border-color: color-mix(in srgb, ${a.themeAccent} 36%, var(--border-subtle)); background: linear-gradient(135deg, color-mix(in srgb, ${a.themeAccent} 13%, var(--surface-card)), var(--surface-card));">
      <div class="wbs-left">
        <div class="wsc-head">
          <span class="wbs-week-pill" style="color: ${a.themeAccent};">${s?`✦ ${a.themeTitleEn}`:`✦ ${a.themeTitleZh} <span class="wsc-rules">· ${a.themeTitleEn}</span>`}</span>
          <span id="weekly-trophy-host">${m(w)}</span>
        </div>
        <span class="wbs-desc">${f}</span>
      </div>
    </div>
    <div class="weekly-banner-summary">
      <div class="wbs-left">
        <span class="wbs-week-pill">🏆 ${s?a.weekLabelEn:a.weekLabelZh}</span>
        <span class="wbs-desc">${u>=3?s?`All 3 stages cleared! Total time ${o(c)}.`:`本周三连战全部通关！累计用时 ${o(c)}。`:s?"Deterministic 3-stage weekly gauntlet — same seeds for every player this week.":"全服同周同种子三连挑战：热身 → 混搭 → 宗师压轴，依次通关记录本周总用时。"}</span>
      </div>
      <div class="wbs-progress">
        <strong>${u} / 3</strong>
        <span>${c>0?o(c):"--:--"}</span>
      </div>
    </div>
    <div class="weekly-stage-list">
      ${b}
    </div>
  `,E().then(e=>{const n=e.weeklyTrophies?.[a.weekKey],t=i.querySelector("#weekly-trophy-host");n&&t&&i.isConnected&&(t.innerHTML=m(n))}),i.querySelectorAll("[data-stage-idx]").forEach(e=>{e.addEventListener("click",()=>{const n=Number(e.dataset.stageIdx),t=a.stages[n];t&&(W.chime(),g?.(),d.onLaunchStage(t,r))})}),g=d.modals.openCustom({title:s?`Weekly Master Gauntlet · ${r}`:`每周宗师三连赛 · ${r}`,subtitle:s?"3 deterministic seeded stages updated every Monday (ISO week)":"每周一自动轮换的 3 关确定性种子连战，支持自由选关与战绩留痕",body:i,wide:!1})}export{F as openWeeklyGauntletModal};
