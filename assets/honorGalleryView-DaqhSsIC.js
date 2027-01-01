import{D as je,m as Se,V as re,R as Ue,j as _e,r as qe,k as dt,n as pt,P as nt,_ as ut,$ as ht}from"./catalog-data-DsE43Wcp.js";import{w as gt,x as Ve,y as $t,H as Ie,z as Ke,A as mt,B as vt,g as Ye,C as bt,D as lt,F as rt,Q as De,f as L,P as Je,G as yt,I as ft,J as kt,K as St,L as ze,M as wt,N as Qe,a as Xe,O as Et,R as Ct,S as ue,T as et,k as Mt,n as it,U as Tt}from"./honor-store-DgkIu8_e.js";import{s as f,g as At,d as Rt,a as Ge}from"./index-D34HXXyN.js";import{i as Re,n as de,L as ot,P as xt}from"./world-blueprints-CpxW3D3i.js";import"./solver-core-C8UxUOIZ.js";import"./board-renderer-uUhRIUh_.js";const Lt={"S+":"硬核模式 · 0 答案提示 · 0 标错 · 未开自动候选通关",S:"中核模式 · 0 答案提示 · 0 标错 · 未开自动候选通关","A+":"轻核模式 · 0 答案提示 · 0 标错 · 未开自动候选通关",A:"无核模式 · 0 答案提示 · 0 标错 · 未开自动候选通关",B:"0 次答案提示通关，但开启过自动候选或出现过标错",C:"使用过第 3 阶答案提示后完成破局"},Dt={"S+":"Hardcore mode · 0 answer hints · 0 mistakes · No auto-candidates",S:"Mid mode · 0 answer hints · 0 mistakes · No auto-candidates","A+":"Light mode · 0 answer hints · 0 mistakes · No auto-candidates",A:"Casual mode · 0 answer hints · 0 mistakes · No auto-candidates",B:"0 answer hints, with auto-candidates, bookmark restore, or mistakes",C:"Cleared after using at least one Stage-3 answer hint"},Bt={"S+":"Flawless S+",S:"Glaze S","A+":"Jade A+",A:"Gold A",B:"Pure B",C:"Assisted C"};function Ne(i,r){return r?Bt[i]:it(i)}function Ft(i,r){if(!r)return i;if(i==="硬核")return"Hardcore";if(i==="中核")return"Mid";if(i==="轻核")return"Light";if(i==="无核")return"Casual";if(i==="旧版")return"Legacy";if(i==="自动候选")return"Auto Notes";if(i==="快照回档")return"Bookmark";const c=/^提示 ×(\d+)$/.exec(i);if(c)return`Hints ×${c[1]}`;const e=/^标错 ×(\d+)$/.exec(i);return e?`Mistakes ×${e[1]}`:i}const Pt={worldAllPerfect:{title:"全房无瑕 · 大地图加冕",rule:"通关任意探索世界大地图时，全图每一个房间均达到 0 标错、0 答案提示，即可获得双环星徽加冕。",titleEn:"All Rooms Flawless · World Crown",ruleEn:"Clear any Exploration World Map with 0 mistakes and 0 answer hints in every room to earn the Double-Ring Star Crown."},blankZeroClue:{title:"素白无字 · 零明数加冕",rule:"在「白板奇观 · 镇馆空盘」或 0 明数白板对局中，以完美状态（0 答案提示 · 0 标错 · 无自动候选）通关。",titleEn:"Zero-Given Slate · Blank Crown",ruleEn:"Clear a Curated Blank Wonder or any 0-given board flawlessly (0 answer hints, 0 mistakes, no auto-candidates)."},duelWins:{title:"攻擂胜场 · 好友同题战书",rule:"导入好友发来的同题战书码并在同题 PK 中胜出（徽章阶位更高，或同阶用时更快）即可累计胜场。",titleEn:"Duel Victories · Friend Challenges",ruleEn:"Import a friend’s same-board duel code and win by earning a higher badge tier or a faster time on the same tier."}},Ze={global_intuition:{shortEn:"Global",categoriesEn:"Classic & Sizes · Global Steps · Composite Giants · Blank Slates",suggestEn:"Tackle Anti-Knight, Non-Consecutive, Diagonal, or Composite Giants to sharpen global vision."},line_deduction:{shortEn:"Lines",categoriesEn:"Interior Lines (Thermo · Whisper · Renban · Entropic · Palindrome, etc.)",suggestEn:"Solve Whispers, Entropic, Between, or high-tier Thermos to deepen chain deduction."},mark_inference:{shortEn:"Marks",categoriesEn:"Local Markers (Kropki · XV · Quadruple · Odd/Even · Fortress, etc.)",suggestEn:"Conquer Kropki, Quadruple, Inequality, and Fortress puzzles to hone local inference."},arithmetic_outside:{shortEn:"Math",categoriesEn:"Arithmetic Cages (Killer · Arrow · Magic Square) · Outside Clues (Sandwich · Skyscraper · X-Sum · Frame)",suggestEn:"Master Killer, Sandwich, X-Sum, and 159 Indexing to strengthen sum & difference logic."},world_exploration:{shortEn:"Explore",categoriesEn:"Fog of War · Dynamic Overlays · World Maps & Exploration",suggestEn:"Dive into Fog of War mashups and multi-room World Maps to expand exploration mastery."}},We={rule_alchemist:{nameEn:"Rule Alchemist",conditionEn:"Clear any Custom Workshop mashup combining ≥ 3 rules."},mist_traceless:{nameEn:"Mist Traceless",conditionEn:"Clear a Fog of War mashup with 0 mistakes."},one_breath:{nameEn:"In One Breath",conditionEn:"Clear a puzzle with 0 undos and 0 erases."},midnight_lamp:{nameEn:"Midnight Lamp",conditionEn:"Focus for ≥ 30 minutes on a single puzzle and clear it."},green_hills:{nameEn:"Live to Fight",conditionEn:'Use "Reveal Answer" for the first time to study a full solution.'},comeback_seal:{nameEn:"Redemption Seal",conditionEn:'Independently clear a variant you previously used "Reveal Answer" on.'}},tt={paper:"Xuan Paper",bamboo:"Bamboo",night:"Ink Gold",celadon:"Celadon",dunhuang:"Dunhuang"},jt=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];function _t(i){switch(i){case"novice_seeker":return"Granted upon entering the Omni Sudoku Honor Gallery";case"wayfarer":return"Clear ≥ 3 puzzles total, or unlock ≥ 3 distinct variants in the Atlas";case"mistbreaker":return"Earn ≥ 3 Flawless S+ medals, clear ≥ 1 Blank Wonder, or clear ≥ 1 World Map";case"grand_curator":return"Achieve all: Flawless S+ ≥ 10 · Blank Wonders ≥ 1 · World Maps ≥ 1";case"atlas_scholar":return"Clear ≥ 15 distinct variants in the Variant Atlas";case"alchemy_sage":return'Unlock the "Rule Alchemist" mark and clear ≥ 5 Mashup puzzles';case"duel_champion":return"Win ≥ 3 friend same-board challenges";default:return""}}function ct(i,r){const c=lt(r),e=r.badgeCounts["S+"],n=Object.keys(r.curatedBlanksCleared).length,v=Object.keys(r.worldPaths).length;switch(i){case"novice_seeker":return"Starter curator title";case"wayfarer":return`Cleared ${Math.min(r.totalCleared,3)}/3 · Atlas ${Math.min(c.cleared,3)}/3`;case"mistbreaker":return`S+ ${Math.min(e,3)}/3 · Wonders ${Math.min(n,1)}/1 · Worlds ${Math.min(v,1)}/1`;case"grand_curator":return`S+ ${Math.min(e,10)}/10 · Wonders ${Math.min(n,1)}/1 · Worlds ${Math.min(v,1)}/1`;case"atlas_scholar":{const b=Math.min(15,Math.max(1,c.total));return`Atlas ${Math.min(c.cleared,b)}/${b}`}case"alchemy_sage":return`Alchemist ${r.unlockedMarks.rule_alchemist?"1/1":"0/1"} · Mashups ${Math.min(r.mashupWins,5)}/5`;case"duel_champion":return`Duel Wins ${Math.min(r.duelStats.wins,3)}/3`;default:return""}}function qt(i){const r=ze.filter(c=>c.isMainLadder);for(const c of r)if(!i.unlockedTitles[c.id])return`Next "${c.titleEn}": ${ct(c.id,i)}`;return"Highest main curator rank reached · Click title to switch"}function at(i,r,c){if(!c)return r||"每周三连赛";if(r){const n=ut.find(v=>v.titleZh===r);if(n)return n.titleEn}return ht(i)?.titleEn||"Weekly Gauntlet"}function It(i,r){if(!r)return i;if(i.includes("不是有效的万象数独"))return"Not a valid Omni Sudoku Honor Backup (.json) file.";const c=/档案版本（v(\d+)）高于当前客户端支持版本（v(\d+)）/.exec(i);return c?`Archive version (v${c[1]}) is newer than supported by this client (v${c[2]}).`:i.includes("缺少核心战绩")?"Archive file is missing core records or Honor Gallery data.":i.includes("格式解析失败")?"Failed to parse JSON archive — please verify the file is complete.":i}function Be(i){const r=new Date(i);return`${r.getFullYear()}-${String(r.getMonth()+1).padStart(2,"0")}-${String(r.getDate()).padStart(2,"0")}`}function He(i){return i.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function Oe(i){const r=nt.find(c=>c.id===i);return r?ot(r):i}function Gt(i,r){const c=rt(i),e=i.totalCleared===0&&Object.values(c).every(p=>p===0),n=148,v=122,b=82,S=ue.length,ee=p=>-Math.PI/2+p*Math.PI*2/S,he=[];for(let p=1;p<=4;p++){const R=b*p/4,G=ue.map((ae,se)=>{const ve=ee(se);return`${(n+Math.cos(ve)*R).toFixed(1)},${(v+Math.sin(ve)*R).toFixed(1)}`}).join(" ");he.push(`<polygon points="${G}" class="hg-radar-ring${p===4?" is-outer":""}" />`)}const z=ue.map((p,R)=>{const G=ee(R),ae=(n+Math.cos(G)*b).toFixed(1),se=(v+Math.sin(G)*b).toFixed(1);return`<line x1="${n}" y1="${v}" x2="${ae}" y2="${se}" class="hg-radar-axis" />`}).join(""),C=ue.map((p,R)=>{const G=e?.34:et(c[p.id]),ae=ee(R);return`${(n+Math.cos(ae)*b*G).toFixed(1)},${(v+Math.sin(ae)*b*G).toFixed(1)}`}).join(" ");let te=ue[0],U=-1;for(const p of ue)c[p.id]>U&&(U=c[p.id],te=p);const J=ue.map((p,R)=>{const G=c[p.id],ae=e?.34:et(G),se=ee(R),ve=n+Math.cos(se)*b*ae,Ee=v+Math.sin(se)*b*ae,xe=n+Math.cos(se)*(b+23),F=v+Math.sin(se)*(b+19),ie=!e&&p.id===te.id&&U>0,Ce=r?Ze[p.id].shortEn:p.shortZh,o=r?`${p.labelEn} mastery ${G}`:`${p.labelZh} 掌握度 ${G}`;return`
      <g class="hg-radar-vertex" data-radar-dim="${p.id}" role="button" tabindex="0" aria-label="${o}">
        <circle cx="${xe.toFixed(1)}" cy="${F.toFixed(1)}" r="22" class="hg-radar-hit" />
        ${e?"":`<circle cx="${ve.toFixed(1)}" cy="${Ee.toFixed(1)}" r="${ie?4.4:3.5}" class="hg-radar-dot${ie?" is-best":""}" />`}
        <text x="${xe.toFixed(1)}" y="${F.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" class="hg-radar-lbl${ie?" is-best":""}">${Ce} ${G}</text>
      </g>
    `}).join("");return`
    <div class="hg-radar-wrap">
      <svg viewBox="0 0 296 248" class="hg-radar-svg" role="img" aria-label="${r?"5D Logic Mastery Radar Chart":"五维逻辑能力雷达图"}">
        <defs>
          <linearGradient id="hgRadarFill" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#A94432" stop-opacity="0.30" />
            <stop offset="100%" stop-color="#C9922E" stop-opacity="0.36" />
          </linearGradient>
        </defs>
        ${he.join("")}
        ${z}
        <polygon points="${C}" class="hg-radar-poly${e?" is-guide":""}" />
        ${J}
      </svg>
      <div class="hg-radar-foot">
        ${e?`<span class="hg-radar-guide-tip">${r?"Click any vertex to inspect · Clear your first puzzle to light up":"点击顶点查看各维说明 · 完成首局即可点亮"}</span>`:`<span class="hg-radar-best-chip">${r?`✦ Top Skill: ${te.labelEn} (${U}) · Tap vertex for tips`:`✦ 最擅长：${te.labelZh}（${U}）· 点顶点查建议`}</span>`}
      </div>
      <div class="hg-radar-popover" id="hg-radar-popover" hidden></div>
    </div>
  `}function Nt(i){const r=[];for(let c=1;c<9;c++){const e=c*10,n=c%3===0;r.push(`<line x1="${e}" y1="0" x2="${e}" y2="90" stroke="${n?"#9A8B78":"#E2D7C5"}" stroke-width="${n?.9:.45}" stroke-opacity="${i.hideBoxLines&&n?.35:.72}" />`),r.push(`<line x1="0" y1="${e}" x2="90" y2="${e}" stroke="${n?"#9A8B78":"#E2D7C5"}" stroke-width="${n?.9:.45}" stroke-opacity="${i.hideBoxLines&&n?.35:.72}" />`)}return i.rules.includes("magicsquare")&&r.push('<rect x="30" y="30" width="30" height="30" fill="#C9922E" fill-opacity="0.14" stroke="#C9922E" stroke-width="1.1" />'),i.rules.includes("diagonal")&&(r.push('<line x1="3" y1="3" x2="87" y2="87" stroke="#A94432" stroke-width="1.1" stroke-opacity="0.46" stroke-dasharray="2.5 2" />'),r.push('<line x1="87" y1="3" x2="3" y2="87" stroke="#A94432" stroke-width="1.1" stroke-opacity="0.46" stroke-dasharray="2.5 2" />')),i.rules.includes("index159")&&(r.push('<rect x="0" y="0" width="10" height="90" fill="#A94432" fill-opacity="0.11" />'),r.push('<rect x="40" y="0" width="10" height="90" fill="#C9922E" fill-opacity="0.13" />'),r.push('<rect x="80" y="0" width="10" height="90" fill="#2D5F94" fill-opacity="0.11" />')),i.rules.includes("indexrow159")&&(r.push('<rect x="0" y="0" width="90" height="10" fill="#A94432" fill-opacity="0.1" />'),r.push('<rect x="0" y="40" width="90" height="10" fill="#C9922E" fill-opacity="0.12" />'),r.push('<rect x="0" y="80" width="90" height="10" fill="#2D5F94" fill-opacity="0.1" />')),i.rules.includes("dutchflat")&&r.push('<circle cx="45" cy="45" r="22" fill="none" stroke="#2B6D54" stroke-width="1.1" stroke-opacity="0.45" stroke-dasharray="3 2" />'),(i.rules.includes("frame")||i.rules.includes("xsum")||i.rules.includes("numberedrooms"))&&r.push('<rect x="1.5" y="1.5" width="87" height="87" fill="none" stroke="#8E3C62" stroke-width="1.2" stroke-opacity="0.45" />'),`<svg viewBox="0 0 90 90" class="hg-blank-art-svg" aria-hidden="true">${r.join("")}</svg>`}function st(i,r,c){if(!r)return`<div class="hg-blank-mini is-empty"><span>✦</span><small>${c?"0-Given Slate":"零明数空盘"}</small></div>`;const e=r.solution&&r.solution.length>=81?r.solution:i.solution.join(""),n=[];for(let b=0;b<81;b++)n.push(`<span class="hbm-c">${e[b]??""}</span>`);const v=r.bestTimeSec>0?L(r.bestTimeSec):r.badgeTier;return`
    <div class="hg-blank-mini is-solved is-collectible">
      ${Nt(i)}
      <div class="hbm-digits">${n.join("")}</div>
      <div class="hg-blank-chop" aria-label="${c?`Cleared ${v}`:`已破局 ${v}`}">
        <span class="hbc-chop-lbl">${c?"OK":"已破"}</span>
        <span class="hbc-chop-time">${v}</span>
      </div>
    </div>
  `}function we(i){const{store:r,modals:c}=i,e=Re();gt();let n=Ve(r),v=i.initialTab,b=i.initialGradeFilter??"all",S="all",ee="all",he="all",z=null,C=null,te="";const U=new Date;let J=U.getFullYear(),p=U.getMonth();const R=document.createElement("div");R.className="hg-root";const G=o=>{const M=r.preferences.theme==="night",j=!!r.preferences.reduceMotion||typeof window<"u"&&window.matchMedia("(prefers-reduced-motion: reduce)").matches,w=e&&o.enTitle||o.title,k=document.createElement("div");k.className="hg-path-modal-body",k.innerHTML=`
      <div class="hg-path-modal-meta">
        <span><strong>${w}</strong> · ${o.badgeTier}</span>
        <span>${e?`Time <strong>${L(o.elapsedSec)}</strong> · Flawless Rooms <strong>${o.perfectRooms}/${o.totalRooms}</strong>`:`用时 <strong>${L(o.elapsedSec)}</strong> · 完美房 <strong>${o.perfectRooms}/${o.totalRooms}</strong>`}</span>
      </div>
      <div class="hg-path-canvas-host">
        <canvas id="hg-path-replay-canvas" width="600" height="440"></canvas>
      </div>
      <div class="hg-path-legend">
        <span class="hpl-chip"><i style="background:#7EA8BE"></i>${e?"Opening":"起手破雾"}</span>
        <span class="hpl-chip"><i style="background:#4E6E7E"></i>${e?"Midgame":"中盘推进"}</span>
        <span class="hpl-chip"><i style="background:#C9922E"></i>${e?"Finale":"收官点金"}</span>
        <span class="hpl-progress-txt" id="hg-path-pct">100%</span>
      </div>
    `;const A=document.createElement("div");A.className="omni-modal-actions",A.innerHTML=`
      <button type="button" class="omni-btn ghost sm" id="hg-path-back">${e?"Back to Gallery":"返回展墙"}</button>
      <button type="button" class="omni-btn primary sm" id="hg-path-replay-btn">${e?"▶ Replay 5s Icebreak Path":"▶ 重播 5 秒破冰轨迹"}</button>
    `;let g=null;const T=()=>{g!==null&&(cancelAnimationFrame(g),g=null)},_=c.openCustom({title:e?`Icebreak Path · ${w}`:`破冰路径赏析 · ${o.title}`,subtitle:e?`${o.rows}×${o.cols} World Map · ${o.pathSteps.length} sampled progression steps`:`${o.rows}×${o.cols} 世界地图 · 共采样 ${o.pathSteps.length} 步渐色推进路线`,wide:!0,body:k,footer:A}),E=k.querySelector("#hg-path-replay-canvas"),q=k.querySelector("#hg-path-pct"),D=E?.getContext("2d"),V=t=>{!D||!E||(D.clearRect(0,0,E.width,E.height),Qe(D,o,0,0,E.width,E.height,t,M),q&&(q.textContent=`${Math.round(t*100)}%`))},Q=()=>{if(T(),j){V(1);return}const t=performance.now(),d=5e3,h=N=>{const x=Math.min(1,(N-t)/d);V(x),x<1?g=requestAnimationFrame(h):g=null};g=requestAnimationFrame(h)};Q(),A.querySelector("#hg-path-replay-btn")?.addEventListener("click",()=>{f.tap(),Q()}),A.querySelector("#hg-path-back")?.addEventListener("click",()=>{T(),_(),we({...i,initialTab:"honor"})})},ae=o=>{mt(n);const M=vt(n),j=r.preferences.playerNickname?.trim()||(e?"Anonymous":"无名棋手"),w=Ye(n),k=bt(n),A=e?qt(n):k.progressText,g=lt(n),T=rt(n),_=n.badgeCounts["S+"]+n.badgeCounts.S+n.badgeCounts["A+"]+n.badgeCounts.A,E=n.totalCleared>0?Math.round(_/n.totalCleared*100):0,q=Object.values(n.worldPaths).sort((a,l)=>l.completedAt-a.completedAt),D=[];for(const a of De)a.hidden||D.push({def:a,unlockedAt:n.unlockedMarks[a.id]??null});const V=n.unlockedMarks.comeback_seal??null,Q=n.unlockedMarks.green_hills??null;if(V){const a=De.find(l=>l.id==="comeback_seal");D.push({def:a,unlockedAt:V,upgradedFromHelp:!0})}else if(Q){const a=De.find(l=>l.id==="green_hills");D.push({def:a,unlockedAt:Q})}const t=D.filter(a=>!!a.unlockedAt).length,d=M.filter(a=>!!a.tier).length,h=a=>a.tier?a.tier==="gold"?e?"Gold":"金印":a.tier==="silver"?e?"Silver":"银印":e?"Bronze":"铜印":e?"Unstamped":"未印";o.innerHTML=`
      <!-- 展区 1: 馆主总览 + 纯 SVG 五维逻辑雷达图 -->
      <section class="hg-section hg-hero-grid">
        <div class="hg-curator-card">
          <div class="hg-curator-head">
            <div class="hg-nick-wrap">
              <button type="button" class="hg-nick-btn" id="hg-edit-nick-btn" aria-label="${e?"Edit curator nickname":"编辑馆主昵称"}">
                <strong id="hg-nick-display">${j}</strong>
                <span class="hg-nick-pen">✎</span>
              </button>
              <input type="text" maxlength="12" class="hg-nick-inline-inp" id="hg-nick-inp" value="${j}" hidden />
            </div>
            <button type="button" class="hg-rank-pill is-interactive" id="hg-title-book-btn" aria-haspopup="dialog">
              <span>✦ ${e?w.titleEn:w.titleZh}</span>
              <span class="hg-rank-caret">▾</span>
            </button>
          </div>
          <div class="hg-title-progress-box">
            <div class="hg-rank-hint">${A}</div>
            <div class="hg-title-bar" aria-hidden="true">
              <span class="hg-title-bar-fill${k.allMainUnlocked?" is-max":""}" style="width:${k.pct}%"></span>
            </div>
          </div>
          <div class="hg-kpi-grid">
            <div class="hg-kpi"><small>${e?"Cleared":"总破局"}</small><strong>${n.totalCleared}</strong></div>
            <div class="hg-kpi"><small>${e?"Flawless Rate":"完美率"}</small><strong>${E}%</strong></div>
            <div class="hg-kpi"><small>${e?"Focus Time":"累计专注"}</small><strong>${L(n.totalFocusSec)}</strong></div>
            <div class="hg-kpi"><small>${e?"Variant Atlas":"变体图鉴"}</small><strong>${g.cleared}<span class="hg-kpi-denom"> / ${g.total}</span></strong></div>
          </div>
        </div>
        <div class="hg-radar-card">
          ${Gt(n,e)}
        </div>
      </section>

      <!-- 展区 2: 破局评级与特殊徽章 -->
      <section class="hg-section">
        <div class="hg-sec-head">
          <h3 class="hg-sec-title">${e?"Perfection Badges & Special Seals":"破局评级与特殊徽章"}</h3>
          <span class="hg-sec-sub">${e?"Tap lit badges to filter Leaderboard · Tap locked or special seals for rules":"已点亮直达排行榜筛选 · 未点亮或特殊章点击查条件"}</span>
        </div>
        <div class="hg-medals-grid">
          ${Je.map(a=>{const l=n.badgeCounts[a]??0,s=Mt(a);return`
              <button type="button" class="hg-medal-slot${l>0?" is-lit":" is-unlit"}" data-hg-grade="${a}" data-hg-lit="${l>0?"1":"0"}">
                <span class="perf-medal is-compact ${l>0?s:"is-blind-seal"}">
                  <span class="pm-grade">${a}</span>
                  <span class="pm-title">${Ne(a,e)}</span>
                </span>
                <strong class="hg-medal-cnt">×${l}</strong>
              </button>
            `}).join("")}
        </div>
        <div class="hg-badge-divider" role="separator"></div>
        <div class="hg-rare-seals">
          <button type="button" class="hg-rare-seal${n.crowns.worldAllPerfect>0?" is-lit":""}" data-special-seal="worldAllPerfect">
            <span class="hrs-ico">✦</span>
            <span class="hrs-lbl">${e?"All Rooms Flawless":"全房无瑕"}</span>
            <strong>×${n.crowns.worldAllPerfect}</strong>
          </button>
          <button type="button" class="hg-rare-seal${n.crowns.blankZeroClue>0?" is-lit":""}" data-special-seal="blankZeroClue">
            <span class="hrs-ico">✦</span>
            <span class="hrs-lbl">${e?"Zero-Given Crown":"素白无字"}</span>
            <strong>×${n.crowns.blankZeroClue}</strong>
          </button>
          <button type="button" class="hg-rare-seal${n.duelStats.wins>0?" is-lit":""}" data-special-seal="duelWins">
            <span class="hrs-ico">⚔</span>
            <span class="hrs-lbl">${e?"Duel Wins":"攻擂胜场"}</span>
            <strong>${n.duelStats.wins} / ${n.duelStats.played}</strong>
          </button>
        </div>
      </section>

      <!-- 展区 3: 「万象图鉴」分馆集邮印章（双轨扩容，印章永不回收） -->
      <section class="hg-section">
        <div class="hg-sec-head">
          <h3 class="hg-sec-title">${e?"Variant Atlas · Pavilion Stamps":"万象图鉴 · 分馆集邮印章"}</h3>
          <span class="hg-sec-sub">${e?`${d} / ${M.length} pavilion stamps earned · Earned tiers are kept forever`:`已获 ${d} / ${M.length} 枚分馆印 · 固定阶梯永久保留`}</span>
        </div>
        <div class="hg-pavilion-grid">
          ${M.map(a=>{const l=a.total>0?Math.min(100,Math.round(a.cleared/a.total*100)):0,s=a.tier?`tier-${a.tier}`:"tier-none";return`
                <button type="button" class="hg-pavilion-card ${s}${a.isGrandSlam?" is-grand-slam":""}" data-pavilion-id="${a.categoryId}" style="--pav-color:${a.themeColor}">
                  <div class="hpc-main">
                    <div class="hpc-head">
                      <span class="hpc-ico" aria-hidden="true">${a.icon}</span>
                      <strong class="hpc-title">${e?a.enTitle:a.titleZh}</strong>
                      ${a.newVariantsDelta>0?`<span class="hpc-new-tag">${e?`+${a.newVariantsDelta} new`:`+${a.newVariantsDelta} 新变体`}</span>`:""}
                    </div>
                    <div class="hpc-bar-row">
                      <div class="hpc-bar"><span class="hpc-bar-fill" style="width:${l}%"></span></div>
                      <span class="hpc-ratio">${a.cleared}/${a.total}</span>
                    </div>
                  </div>
                  <div class="hg-stamp-chop ${s}${a.isGrandSlam?" is-grand-slam":""}" aria-label="${h(a)}">
                    ${yt(a.categoryId,a.tier,a.isGrandSlam,"dom_pm")}
                  </div>
                </button>
              `}).join("")}
        </div>
      </section>

      <!-- 展区 4: 「奇趣印记」特色成就墙 -->
      <section class="hg-section">
        <div class="hg-sec-head">
          <h3 class="hg-sec-title">${e?"Quirky Marks":"奇趣印记"}</h3>
          <span class="hg-sec-sub">${e?`${t} engraved · Tap any mark to inspect unlock rules`:`已镌刻 ${t} 枚 · 点击任意印记查看解锁条件`}</span>
        </div>
        <div class="hg-marks-row">
          ${D.map(({def:a,unlockedAt:l})=>{const s=!!l,u=s&&a.isCinnabarUpgrade?" is-cinnabar-upgrade":"";return`
                <button type="button" class="hg-mark-chip${s?" is-lit":" is-locked"}${u}" data-mark-id="${a.id}">
                  <span class="hmc-seal">${ft(a.id,{locked:!s,isCinnabarUpgrade:a.isCinnabarUpgrade,uidPrefix:"dom_qm"})}</span>
                  <span class="hmc-name">${e?We[a.id]?.nameEn??a.nameZh:a.nameZh}</span>
                </button>
              `}).join("")}
        </div>
      </section>

      <!-- 展区 5: 「每日精选」朱砂打卡卷 & 「高光代表作」个人殿堂 -->
      ${(()=>{const a=je(),l=kt(n,r,a),s=new Date(J,p,1).getDay(),u=new Date(J,p+1,0).getDate(),y=J===U.getFullYear()&&p===U.getMonth(),H=Array.from({length:s},()=>'<span class="hg-cal-pad" aria-hidden="true"></span>').join(""),ce=Array.from({length:u},(O,m)=>{const me=m+1,K=`${J}-${String(p+1).padStart(2,"0")}-${String(me).padStart(2,"0")}`,B=l.history[K],pe=K===a,Te=B==="perfect"?"is-perfect":B==="clear"?"is-clear":B==="retro"?"is-retro":"is-empty",Y=B==="perfect"?e?"Featured flawless":"精选完美":B==="clear"?e?"Regular check-in":"普通打卡":B==="retro"?e?"Retro featured clear":"精选补签":e?"Missed":"未打卡";return!B&&K<a&&!!i.onStartDailyRetro?`<button type="button" class="hg-cal-cell is-empty is-missed-clickable" data-retro-date="${K}" aria-label="${e?`${K} missed, click for bronze retro clear`:`${K} 未打卡，点击补签`}">
            <i class="hg-cal-dot"></i>
            <small>${me}</small>
          </button>`:`<span class="hg-cal-cell ${Te}${pe?" is-today":""}" aria-label="${K} ${Y}">
            <i class="hg-cal-dot"></i>
            <small>${me}</small>
          </span>`}).join(""),I=St(n,r),ye=[{key:"gm",label:e?"Fastest Grandmaster":"最速宗师局",badge:e?"GM Speed":"宗师极速",item:I.fastestGrandmaster,emptyHint:e?"Clear any Grandmaster puzzle to unlock":"通关任意「宗师级」数独点亮"},{key:"mash",label:e?"Most Rules Mashup":"最高规则数混搭破局",badge:e?"Rule Fusion":"规则融合",item:I.maxRulesMashup,emptyHint:e?"Clear any multi-rule mashup to unlock":"通关任意多规则混搭局点亮"},{key:"focus",label:e?"Longest Focus Win":"最长专注攻坚胜局",badge:e?"Deep Focus":"深耕破局",item:I.longestFocusWin,emptyHint:e?"Complete any puzzle to record":"完成任意破局自动收录"}].map(O=>{if(!O.item)return`<div class="hg-hl-card is-empty">
                <span class="hhl-tag">${O.label}</span>
                <p class="hhl-empty">${O.emptyHint}</p>
              </div>`;const m=O.item,me=m.rules.slice(0,4).map(Y=>{const fe=re[Y],Ae=Ue[Y]?.themeColor??"#9E4736",Pe=fe?de(fe,!0):Y;return`<span class="rk-rule-pill" style="--pill-color:${Ae}">${Pe}</span>`}).join(""),K=m.rules.length>4?`<span class="hhl-more">+${m.rules.length-4}</span>`:"",B=m.recordId?r.records.find(Y=>Y.id===m.recordId):void 0,pe=!!B?.boardSnap,Te=(()=>{if(!e)return m.title;if(B?.worldEnTitle)return B.worldEnTitle;if(B?.mashupId){const Y=_e(B.mashupId);if(Y)return i.getRecipeDisplayTitle(Y)}return!m.isWorld&&!m.isMashup&&m.rules.length===1&&re[m.rules[0]]?de(re[m.rules[0]],!0):m.isMashup?`Mashup · ${m.rules.length} Rules`:m.title})();return`<div class="hg-hl-card is-lit${pe?" is-clickable":""}" ${pe&&B?`data-hl-replay="${B.id}"`:""}>
              <div class="hhl-top">
                <span class="hhl-tag">${O.label}</span>
                <span class="hhl-grade">${m.badgeTier}</span>
              </div>
              <strong class="hhl-title">${Te}</strong>
              <div class="hhl-pills">${me}${K}</div>
              <div class="hhl-foot">
                <span>${e?Oe(m.difficulty):`${Oe(m.difficulty)}级`}</span>
                <strong>${L(m.elapsedSeconds)}</strong>
              </div>
            </div>`}).join("");return`
      <section class="hg-section">
        <div class="hg-sec-head">
          <h3 class="hg-sec-title">${e?"Daily Calendar":"每日精选 · 朱砂打卡卷"}</h3>
          <span class="hg-sec-sub">${e?`${l.totalDays} days logged · ${l.perfectDays} flawless`:`累计打卡 ${l.totalDays} 天 · 鎏金完美 ${l.perfectDays} 天`}</span>
        </div>
        <div class="hg-daily-scroll">
          <div class="hg-cal-panel">
            <div class="hg-cal-nav">
              <button type="button" class="omni-icon-btn xs" id="hg-cal-prev" aria-label="${e?"Previous month":"上一个月"}">‹</button>
              <strong>${e?`${jt[p]} ${J}`:`${J} 年 ${p+1} 月`}</strong>
              <button type="button" class="omni-icon-btn xs" id="hg-cal-next" aria-label="${e?"Next month":"下一个月"}" ${y?"disabled":""}>›</button>
            </div>
            <div class="hg-cal-weekdays">
              ${e?"<span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span>":"<span>日</span><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span>"}
            </div>
            <div class="hg-cal-grid">${H}${ce}</div>
            <div class="hg-sec-sub">${e?"Clear any puzzle for a daily check-in; flawless Daily Featured earns gold; tap missed days for retro featured":"通关任意关卡即获当天普通打卡；无瑕通关当日精选获鎏金章，点击未打卡往日可补签往日精选"}</div>
          </div>
          <div class="hg-streak-panel">
            <div class="hg-streak-kpi">
              <small>${e?"Current Streak":"当前连破"}</small>
              <strong>${l.currentStreak}<span>${e?l.currentStreak===1?" day":" days":" 天"}</span></strong>
            </div>
            <div class="hg-streak-kpi">
              <small>${e?"Longest Streak":"最长连破"}</small>
              <strong>${l.longestStreak}<span>${e?l.longestStreak===1?" day":" days":" 天"}</span></strong>
            </div>
            <div class="hg-streak-kpi">
              <small>${e?"Standard / Mashup+":"每日标准 / 加餐"}</small>
              <strong>${Math.max(n.dailyStandardCount??0,Object.keys(r.dailyCompleted??{}).length)}<span> / ${Math.max(n.dailyMashupCount??0,Object.keys(r.dailyMashupRecords??{}).length)}${e?"":" 次"}</span></strong>
            </div>
            <div class="hg-cal-legend">
              <span><i class="hcl-dot is-perfect"></i>${e?"Featured Gold":"精选完美"}</span>
              <span><i class="hcl-dot is-clear"></i>${e?"Any Clear":"普通打卡"}</span>
              <span><i class="hcl-dot is-retro"></i>${e?"Retro Featured":"精选补签"}</span>
              <span><i class="hcl-dot is-empty"></i>${e?"Missed":"未打卡"}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="hg-section">
        <div class="hg-sec-head">
          <h3 class="hg-sec-title">${e?"Hall of Fame · Masterpieces":"高光代表作 · 个人殿堂"}</h3>
          <span class="hg-sec-sub">${e?"Auto-curated fastest Grandmaster, richest Mashup, and longest focus win":"自动提炼最速宗师、最多规则混搭与最长专注胜局"}</span>
        </div>
        <div class="hg-highlights-grid">${ye}</div>
      </section>

      ${(()=>{const O=Object.values(n.weeklyTrophies??{}).sort(($,ke)=>ke.weekKey.localeCompare($.weekKey)||ke.completedAt-$.completedAt),m=Object.values(n.rivalStats??{}).sort(($,ke)=>ke.lastPlayedAt-$.lastPlayedAt),me=$=>$>0?e?`Best lead ${L($)}`:`最佳领先 ${L($)}`:$<0?e?`Last behind ${L(Math.abs($))}`:`最近落后 ${L(Math.abs($))}`:e?"Best tied":"最佳持平",K=Math.max(n.weeklyStageClears??0,Object.values(r.weeklyGauntlet??{}).reduce(($,ke)=>$+Object.keys(ke?.stages??{}).length,0)),B=typeof n.blitzBestSec=="number"&&n.blitzBestSec>0?L(n.blitzBestSec):e?"Not yet":"未挑战",pe=n.blitzClears??0,Te=typeof n.endlessBestFloor=="number"&&n.endlessBestFloor>0?e?`F${n.endlessBestFloor} · ${n.endlessBestScore??0}pt`:`${n.endlessBestFloor} 层 · ${n.endlessBestScore??0}分`:e?"Not yet":"未挑战",Y=n.mysterySolvedCount??0,fe=n.mysteryPerfectGuesses??0,Le=n.vowStats?.ironmanWins??0,Ae=n.vowStats?.timeAttackWins??0,Pe=Le+Ae;return`
      <section class="hg-section">
        <div class="hg-sec-head">
          <h3 class="hg-sec-title">${e?"🏆 Weekly Gauntlet Trophies":"🏆 每周三连赛金杯"}</h3>
          <span class="hg-sec-sub">${e?`${O.length} ${O.length===1?"trophy":"trophies"} forged · ${K} stages cleared`:`已铸造 ${O.length} 座赛季金杯 · 累计攻克 ${K} 关`}</span>
        </div>
        ${O.length===0?`<div class="hg-empty-wall">${e?"No weekly trophies yet. Clear all 3 stages in a Weekly Master Gauntlet to forge that week’s golden trophy.":"尚未赢得每周三连赛金杯。通关当周全部 3 关即可铸造对应主题金杯。"}</div>`:`<div class="hg-trophies-grid">
                ${O.map($=>`
                  <div class="hg-trophy-card">
                    <small>${He($.weekKey)}</small>
                    <strong>🏆 ${He(at($.weekKey,$.themeTitleZh,e))}</strong>
                    <small><span class="hbc-grade">${$.badgeTier}</span> · ${L($.totalSec)}</small>
                  </div>
                `).join("")}
              </div>`}
      </section>

      <section class="hg-section">
        <div class="hg-sec-head">
          <h3 class="hg-sec-title">${e?"⚔ Friend Rivals Ledger":"⚔ 好友宿敌战绩簿"}</h3>
          <span class="hg-sec-sub">${m.length>0?e?`${m.length} ${m.length===1?"rival":"rivals"} · sorted by most recent`:`共交手 ${m.length} 位棋友 · 按最近对战排序`:e?"Auto-recorded after finishing imported friend duel codes":"导入好友同题战书并完赛后自动收录"}</span>
        </div>
        ${m.length===0?`<div class="hg-empty-wall">${e?"No rival matches yet. Import a friend’s duel share code to start tracking head-to-head stats.":"暂无好友同题交手记录，导入好友分享码开启宿敌对决即可载入战绩簿。"}</div>`:`<div class="hg-rivals-list">
                ${m.map($=>`
                  <div class="hg-rival-row">
                    <strong>${He($.name)}</strong>
                    <span>${e?`W ${$.wins} · L ${$.losses} · T ${$.ties}`:`胜 ${$.wins} · 负 ${$.losses} · 平 ${$.ties}`}</span>
                    <span class="hg-sec-sub">${me($.bestDeltaSec)}</span>
                  </div>
                `).join("")}
              </div>`}
      </section>

      <section class="hg-section">
        <div class="hg-sec-head">
          <h3 class="hg-sec-title">${e?"✦ Challenges & Vows Ledger":"✦ 挑战模式与局内誓约战绩"}</h3>
          <span class="hg-sec-sub">${e?"Blitz Relay, Endless Spire, Mystery Rule & Challenge Vow records":"三连极速、无尽试炼塔、盲盒猜规则与局内誓约破局汇总"}</span>
        </div>
        <div class="hg-kpi-grid">
          <div class="hg-kpi">
            <small>${e?"⚡ Blitz Relay":"⚡ 三连极速接力"}</small>
            <strong>${B}${pe>0?`<span class="hg-kpi-denom">${e?` · ${pe}×`:` · ${pe} 局`}</span>`:""}</strong>
          </div>
          <div class="hg-kpi">
            <small>${e?"🗼 Endless Spire":"🗼 无尽试炼塔"}</small>
            <strong>${Te}</strong>
          </div>
          <div class="hg-kpi">
            <small>${e?"🎭 Mystery Rule":"🎭 盲盒猜规则"}</small>
            <strong>${Y}<span class="hg-kpi-denom">${e?` solved · ${fe} 1st-try`:` 案 · ${fe} 一击`}</span></strong>
          </div>
          <div class="hg-kpi">
            <small>${e?"☠ Challenge Vows":"☠ 局内誓约破局"}</small>
            <strong>${Pe}<span class="hg-kpi-denom">${e?` (☠${Le} · 🕯${Ae})`:` 局（☠${Le} · 🕯${Ae}）`}</span></strong>
          </div>
        </div>
      </section>
        `})()}
        `})()}

      <!-- 展区 6: 「白板奇观 · 镇馆空盘」典藏画廊 -->
      <section class="hg-section">
        <div class="hg-sec-head">
          <h3 class="hg-sec-title">${e?"Blank Wonders · Curated Gallery":"白板奇观 · 镇馆空盘"}</h3>
          <span class="hg-sec-sub">${e?`Cleared ${Object.keys(n.curatedBlanksCleared).length} / ${Se.length} · Tap a cleared wonder to inspect or replay`:`已破 ${Object.keys(n.curatedBlanksCleared).length} / ${Se.length} 卷 · 点击已破奇观可复盘或重刷`}</span>
        </div>
        <div class="hg-blanks-grid">
          ${Se.map(a=>{const l=n.curatedBlanksCleared[a.id],s=e?a.titleEn:a.titleZh;return`
              <div class="hg-blank-card${l?" is-cleared":""}">
                ${l?`<button type="button" class="hg-blank-art-btn" data-curated-inspect="${a.id}" aria-label="${e?`Inspect or replay ${a.titleEn}`:`查看或复盘 ${a.titleZh}`}">
                        ${st(a,l,e)}
                      </button>`:st(a,void 0,e)}
                <div class="hbc-info">
                  <strong class="hbc-title">${s}</strong>
                  ${l?`<div class="hbc-meta"><span class="hbc-grade">${l.badgeTier}</span><span>${l.bestTimeSec>0?L(l.bestTimeSec):e?"Cleared":"已破局"}</span></div>
                         <div class="hbc-actions">
                           <button type="button" class="omni-btn ghost xs hbc-act-btn" data-curated-go="${a.id}">${e?"Replay":"重刷"}</button>
                           <button type="button" class="omni-btn ghost xs hbc-act-btn" data-curated-duel="${a.id}">${e?"⚔ Duel":"⚔ 战书"}</button>
                         </div>`:`<div class="hbc-meta"><span>${e?"0 Givens · Unique":"0 明数 · 唯一解"}</span></div>
                         <button type="button" class="omni-btn primary xs hbc-go-btn" data-curated-go="${a.id}">${e?"Challenge →":"前往挑战 →"}</button>`}
                </div>
              </div>
            `}).join("")}
        </div>
      </section>

      <!-- 展区 6: 大地图「渐色破冰路径」轨迹墙 -->
      <section class="hg-section">
        <div class="hg-sec-head">
          <h3 class="hg-sec-title">${e?"World Maps · Icebreak Path Wall":"大地图 · 渐色破冰轨迹墙"}</h3>
          <span class="hg-sec-sub">${e?"Your best icebreak path per world is kept forever across restarts":"每张世界永久保留最佳破冰路线，重开局不覆盖"}</span>
        </div>
        ${q.length===0?`<div class="hg-empty-wall">${e?"No World Map paths recorded yet. Clear any Exploration World to imprint your mist-blue → slate → gold solving path here.":"尚未点亮大地图破冰轨迹。通关任意一张探索世界后，此处将自动拓印你的冰雾蓝 → 黛青 → 古金解题轨迹。"}</div>`:`<div class="hg-world-wall">
                ${q.map(a=>`
                  <button type="button" class="hg-world-path-card" data-wp-id="${a.blueprintId}">
                    <canvas class="hg-wp-canvas" data-wp-canvas="${a.blueprintId}" width="260" height="176"></canvas>
                    <div class="hg-wp-foot">
                      <strong>${e&&a.enTitle||a.title}</strong>
                      <span>${a.badgeTier} · ${L(a.elapsedSec)} · ${a.perfectRooms}/${a.totalRooms}✦</span>
                    </div>
                  </button>
                `).join("")}
              </div>`}
      </section>

      <!-- 悬浮详情层（称号册 / 未点亮徽章说明 / 印章与印记说明，不破坏主弹窗布局） -->
      <div class="hg-float-sheet" id="hg-float-sheet" hidden>
        <div class="hg-float-card" id="hg-float-card" role="dialog" aria-modal="false"></div>
      </div>
    `;const N=o.querySelector("#hg-float-sheet"),x=o.querySelector("#hg-float-card"),oe=()=>{N&&(N.hidden=!0)},P=(a,l)=>{!N||!x||(x.innerHTML=`
        <div class="hg-float-head">
          <strong>${a}</strong>
          <button type="button" class="omni-icon-btn xs" id="hg-float-close" aria-label="${e?"Close details":"关闭说明"}">✕</button>
        </div>
        <div class="hg-float-body">${l}</div>
      `,N.hidden=!1,x.querySelector("#hg-float-close")?.addEventListener("click",oe))};N?.addEventListener("click",a=>{a.target===N&&oe()});const ne=o.querySelector("#hg-edit-nick-btn"),W=o.querySelector("#hg-nick-inp"),ge=o.querySelector("#hg-nick-display"),Me=()=>{if(!W||!ne||!ge)return;const a=W.value.trim().slice(0,12);r.preferences.playerNickname=a||void 0,Ge(r),ge.textContent=a||(e?"Anonymous":"无名棋手"),W.hidden=!0,ne.hidden=!1,i.onArchiveUpdated()};ne?.addEventListener("click",()=>{!W||!ne||(ne.hidden=!0,W.hidden=!1,W.focus(),W.select())}),W?.addEventListener("blur",Me),W?.addEventListener("keydown",a=>{a.key==="Enter"?(a.preventDefault(),Me()):a.key==="Escape"&&W&&ne&&(W.hidden=!0,ne.hidden=!1)}),o.querySelector("#hg-title-book-btn")?.addEventListener("click",()=>{f.tap();const a=Ye(n).id,l=ze.map(s=>{const u=n.unlockedTitles[s.id],y=!!u,H=a===s.id,ce=s.getProgressSummary(n),I=e?s.titleEn:s.titleZh,be=e?_t(s.id):s.conditionZh,ye=y&&u?e?`Unlocked on ${Be(u)}`:`已于 ${Be(u)} 解锁`:e?ct(s.id,n):ce.text,O=H?e?"Equipped":"佩戴中":y?e?"Equip":"点击佩戴":e?"Locked":"未解锁";return`
          <button type="button" class="hg-title-item${y?" is-unlocked":" is-locked"}${H?" is-equipped":""}" data-equip-title="${s.id}" ${y?"":"disabled"}>
            <div class="hti-top">
              <strong>✦ ${I}</strong>
              <span class="hti-badge">${O}</span>
            </div>
            <div class="hti-cond">${be}</div>
            <div class="hti-prog">${ye}</div>
          </button>
        `}).join("");P(e?"✦ Curator Title Book (Tap unlocked to equip)":"✦ 馆主称号册（已解锁可自由切换）",`<div class="hg-title-list">${l}</div>`),x?.querySelectorAll("[data-equip-title]").forEach(s=>{s.addEventListener("click",()=>{const u=s.dataset.equipTitle;if(!u||!wt(n,u))return;f.chime();const y=ze.find(H=>H.id===u);c.toast(e?`Equipped title "${y?.titleEn??u}"`:`已切换佩戴称号「${y?.titleZh??u}」`,"success",1800),i.onArchiveUpdated(),F()})})});const X=o.querySelector("#hg-radar-popover");let $e=null;const Z=a=>{if(!X)return;const l=ue.find(u=>u.id===a);if(!l)return;const s=T[a]??0;$e=a,X.innerHTML=`
        <div class="hrp-head">
          <strong>${e?l.labelEn:l.labelZh}</strong>
          <span class="hrp-score">${e?`Mastery ${s} / 100`:`掌握度 ${s} / 100`}</span>
        </div>
        <div class="hrp-cats">${e?`Related: ${Ze[a].categoriesEn}`:`关联分类：${l.categoriesZh}`}</div>
        <div class="hrp-tip">${s>=85?e?"✦ Mastery achieved — try tougher mashups or Abyss Worlds.":"✦ 该维度已臻化境，可尝试更高难混搭或深渊世界。":e?`Tip: ${Ze[a].suggestEn}`:`进阶建议：${l.suggestZh}`}</div>
      `,X.hidden=!1};o.querySelectorAll("[data-radar-dim]").forEach(a=>{const l=a.dataset.radarDim;a.addEventListener("click",s=>{s.stopPropagation(),$e===l&&X&&!X.hidden?(X.hidden=!0,$e=null):(f.tap(),Z(l))}),a.addEventListener("mouseenter",()=>Z(l)),a.addEventListener("keydown",s=>{(s.key==="Enter"||s.key===" ")&&(s.preventDefault(),Z(l))})}),o.querySelector(".hg-radar-card")?.addEventListener("mouseleave",()=>{X&&(X.hidden=!0),$e=null}),o.querySelectorAll("[data-hg-grade]").forEach(a=>{a.addEventListener("click",()=>{const l=a.dataset.hgGrade,s=a.dataset.hgLit==="1";f.tap(),s?(b=l,v="leaderboard",F()):P(e?`${l} · ${Ne(l,!0)} (Locked)`:`${l} · ${it(l)}（未点亮）`,`<div class="hg-info-prose">
              <p><strong>${e?"Unlock Condition:":"解锁条件："}</strong>${e?Dt[l]:Lt[l]}</p>
              <p class="hg-info-muted">${e?"Earned count: 0. Clear any puzzle at this tier to light up permanently; tap any lit badge to filter the Leaderboard.":"当前获得次数：0 次。达成任意一局对应评级后即永久点亮，点击已点亮徽章可直达排行榜对应筛选。"}</p>
            </div>`)})}),o.querySelectorAll("[data-special-seal]").forEach(a=>{a.addEventListener("click",()=>{const l=a.dataset.specialSeal,s=Pt[l];if(!s)return;f.tap();const u=l==="worldAllPerfect"?e?`Current total: ${n.crowns.worldAllPerfect} All-Rooms-Flawless crown(s)`:`当前累计：${n.crowns.worldAllPerfect} 次全房无瑕加冕`:l==="blankZeroClue"?e?`Current total: ${n.crowns.blankZeroClue} Zero-Given crown(s)`:`当前累计：${n.crowns.blankZeroClue} 次素白无字加冕`:e?`Record: W ${n.duelStats.wins} · T ${n.duelStats.draws} · L ${n.duelStats.losses} (${n.duelStats.played} played)`:`当前战绩：胜 ${n.duelStats.wins} · 平 ${n.duelStats.draws} · 负 ${n.duelStats.losses}（共 ${n.duelStats.played} 场）`;P(`✦ ${e?s.titleEn:s.title}`,`<div class="hg-info-prose"><p>${e?s.ruleEn:s.rule}</p><p class="hg-info-muted">${u}</p></div>`)})}),o.querySelectorAll("[data-pavilion-id]").forEach(a=>{a.addEventListener("click",()=>{const l=a.dataset.pavilionId,s=M.find(y=>y.categoryId===l);if(!s)return;f.tap();const u=s.newVariantsDelta>0?`<p class="hg-info-accent">${e?`✦ ${s.newVariantsDelta} new variant(s) joined this pavilion: your earned stamp tier is kept forever; clear the new entries to restore the Grand Slam gold rim.`:`✦ 本分馆新增了 ${s.newVariantsDelta} 种变体：你此前已获得的印章等级永久保留，补破新增变体后将重获「满贯」金边光效。`}</p>`:s.isGrandSlam?`<p class="hg-info-accent">${e?"✦ Grand Slam achieved for all variants in this pavilion!":"✦ 恭喜达成当前版本分馆全破「满贯」！"}</p>`:"";P(e?`${s.icon} ${s.enTitle} · Pavilion Stamp`:`${s.icon} ${s.titleZh} · 分馆印章`,`<div class="hg-info-prose">
            <p><strong>${e?"Progress:":"当前进度："}</strong>${e?`Cleared ${s.cleared} / ${s.total} (Current stamp: ${h(s)}${s.isGrandSlam?" · Grand Slam":""})`:`已破 ${s.cleared} / ${s.total} 种（当前印章：${h(s)}${s.isGrandSlam?" · 满贯":""}）`}</p>
            <p><strong>${e?"Thresholds:":"阶梯标准："}</strong>${e?`Bronze ≥ ${s.bronzeTarget} · Silver ≥ ${s.silverTarget} · Gold ≥ ${s.goldTarget} · Clear all for Grand Slam gold rim`:`铜印 ≥ ${s.bronzeTarget} · 银印 ≥ ${s.silverTarget} · 金印 ≥ ${s.goldTarget} · 全破附「满贯」金边`}</p>
            <p class="hg-info-muted">${e?"All earned pavilion stamps are stored permanently and will never downgrade when future updates add new variants.":"所有已获分馆印章永久存入本地荣誉档案，后续版本扩充新变体绝不降级或回收。"}</p>
            ${u}
          </div>`)})}),o.querySelectorAll("[data-mark-id]").forEach(a=>{a.addEventListener("click",()=>{const l=a.dataset.markId,s=De.find(I=>I.id===l);if(!s)return;f.tap();const u=n.unlockedMarks[s.id];let y="";if(s.id==="green_hills"){const I=Object.keys(n.helpedVariants).slice(0,4).map(be=>{const ye=re[be];return ye?de(ye,!0):be}).join(e?", ":"、");y=`<p class="hg-info-accent">${e?`Upgrade tip: Independently clear a variant where you used "Reveal Answer"${I?` (e.g. ${I})`:""} to upgrade this seal into the cinnabar "Redemption Seal".`:`进阶提示：对曾使用过「帮帮我」的变体${I?`（如 ${I}）`:""}不依赖求助独立破局后，本印将升格为朱砂红章「雪耻归来」。`}</p>`}else s.id==="comeback_seal"&&(y=`<p class="hg-info-accent">${e?'✦ Upgraded from the hidden "Live to Fight" seal into a Cinnabar Redemption Seal!':"✦ 已由隐藏印记「留得青山」浴火升格为朱砂红章！"}</p>`);const H=e?We[s.id]?.nameEn??s.nameZh:s.nameZh,ce=e?We[s.id]?.conditionEn??s.conditionZh:s.conditionZh;P(e?`✦ ${H}`:`【${s.stampGlyph}】${s.nameZh}`,`<div class="hg-info-prose">
            <p><strong>${e?"Unlock Condition:":"触发条件："}</strong>${ce}</p>
            <p class="hg-info-muted">${u?e?`Permanently engraved on ${Be(u)}`:`已于 ${Be(u)} 永久镌刻入馆`:e?"Locked · Permanently retained once unlocked":"尚未解锁 · 达成条件后永久保留"}</p>
            ${y}
          </div>`)})});const le=()=>{const a=R.querySelector("#hg-content-host")?.scrollTop??0;F();const l=R.querySelector("#hg-content-host");l&&(l.scrollTop=a)};o.querySelector("#hg-cal-prev")?.addEventListener("click",()=>{p-=1,p<0&&(p=11,J-=1),f.tap(),le()}),o.querySelector("#hg-cal-next")?.addEventListener("click",()=>{J===U.getFullYear()&&p===U.getMonth()||(p+=1,p>11&&(p=0,J+=1),f.tap(),le())}),o.querySelectorAll("[data-retro-date]").forEach(a=>{a.addEventListener("click",()=>{const l=a.dataset.retroDate;!l||!i.onStartDailyRetro||(f.tap(),Ce(),i.onStartDailyRetro(l))})}),o.querySelectorAll("[data-hl-replay]").forEach(a=>{a.addEventListener("click",()=>{const l=r.records.find(s=>s.id===a.dataset.hlReplay);l&&(f.tap(),i.onOpenReplay(l,()=>we({...i,initialTab:"honor"})))})}),o.querySelectorAll("[data-curated-inspect]").forEach(a=>{a.addEventListener("click",()=>{const l=Se.find(y=>y.id===a.dataset.curatedInspect);if(!l)return;const s=n.curatedBlanksCleared[l.id];if(!s)return;f.tap();const u=r.records.find(y=>y.mashupId===`curated_${l.id}`&&!!y.boardSnap);P(e?`✦ ${l.titleEn} · Inspect`:`✦ ${l.titleZh} · 藏品复盘`,`<div class="hg-info-prose">
            <p>${e?l.subtitleEn:l.subtitleZh}</p>
            <p class="hg-info-muted">${e?`Best Tier: <strong>${s.badgeTier}</strong> · Best Time: <strong>${s.bestTimeSec>0?L(s.bestTimeSec):"Cleared"}</strong>`:`最佳评级：<strong>${s.badgeTier}</strong> · 最快用时：<strong>${s.bestTimeSec>0?L(s.bestTimeSec):"已破局"}</strong>`}</p>
            <div class="hg-float-actions">
              ${u?`<button type="button" class="omni-btn ghost sm" id="hg-cb-replay">${e?"▶ Watch Replay":"▶ 观看通关回放"}</button>`:""}
              <button type="button" class="omni-btn ghost sm" id="hg-cb-duel">${e?"⚔ Issue Duel":"⚔ 发起同题战书"}</button>
              <button type="button" class="omni-btn primary sm" id="hg-cb-rerun">${e?"Replay Wonder":"重新挑战此卷"}</button>
            </div>
          </div>`),x?.querySelector("#hg-cb-replay")?.addEventListener("click",()=>{u&&(oe(),i.onOpenReplay(u,()=>we({...i,initialTab:"honor"})))}),x?.querySelector("#hg-cb-duel")?.addEventListener("click",()=>{oe(),i.onIssueCuratedDuel(l,s.bestTimeSec??0,s.badgeTier??"A")}),x?.querySelector("#hg-cb-rerun")?.addEventListener("click",()=>{oe(),Ce(),i.onLaunchCuratedBlank(l)})})}),o.querySelectorAll("[data-curated-go]").forEach(a=>{a.addEventListener("click",()=>{const l=Se.find(s=>s.id===a.dataset.curatedGo);l&&(Ce(),i.onLaunchCuratedBlank(l))})}),o.querySelectorAll("[data-curated-duel]").forEach(a=>{a.addEventListener("click",()=>{const l=Se.find(u=>u.id===a.dataset.curatedDuel);if(!l)return;const s=n.curatedBlanksCleared[l.id];i.onIssueCuratedDuel(l,s?.bestTimeSec??0,s?.badgeTier??"A")})});const Fe=r.preferences.theme==="night";o.querySelectorAll("[data-wp-canvas]").forEach(a=>{const l=n.worldPaths[a.dataset.wpCanvas??""],s=a.getContext("2d");l&&s&&Qe(s,l,0,0,a.width,a.height,1,Fe)}),o.querySelectorAll("[data-wp-id]").forEach(a=>{a.addEventListener("click",()=>{const l=n.worldPaths[a.dataset.wpId??""];l&&(f.tap(),G(l))})})},se=o=>{const M=At(r,ee,he,400),j=new Set(["all","daily_standard","daily_mashup","weekly","challenge","vow","mashup"]),w=M.filter(t=>{const h=qe(t).length>1||!!t.mashupId,N=t.dailySlot??(t.dailyDate?h?"mashup":"standard":void 0),x=t.mutator==="ironman"||t.mutator==="time_attack";if(S==="daily_standard"){if(!t.dailyDate||N!=="standard")return!1}else if(S==="daily_mashup"){if(!t.dailyDate||N!=="mashup")return!1}else if(S==="weekly"){if(!t.weeklyGauntletKey)return!1}else if(S==="challenge"){if(!t.challengeMode)return!1}else if(S==="vow"){if(!x)return!1}else if(S==="mashup"){if(!h)return!1}else if(S!=="all"&&(h||re[t.variant]?.category!==S))return!1;if(b!=="all"){const oe=!!(t.boardSnap?.givens&&/^[.0]+$/.test(t.boardSnap.givens));if(Xe({hintsUsed:t.hintsUsed,mistakes:t.mistakes,peakErrorCheckMode:t.peakErrorCheckMode,usedAutoCandidates:t.usedAutoCandidates,usedBookmarkRestore:t.usedBookmarkRestore,isCrownedEligible:oe||!!t.worldAllRoomsPerfect}).grade!==b)return!1}return!0}).slice(0,50),k=Object.keys(r.dailyCompleted??{}),A=Object.keys(r.dailyMashupRecords??{}),g=Object.keys(n.weeklyTrophies??{}).length,T=(n.vowStats?.ironmanWins??0)+(n.vowStats?.timeAttackWins??0),_=dt.filter(t=>t.id!=="featured"&&t.id!=="worlds"),E=j.has(S)?[]:pt.filter(t=>t.category===S),q=z?r.records.find(t=>t.id===z)??null:null;z&&!q&&(z=null);const D=t=>{if(t.challengeMode==="blitz")return e?"3-Board Blitz Relay":"三连极速接力";if(t.challengeMode==="endless"){const h=t.challengeMeta?.endlessFloor??1;return e?`Endless Spire · F${h}`:`无尽试炼塔 · ${h} 层`}if(t.challengeMode==="mystery"){const h=t.challengeMeta?.mysteryHiddenRule??t.variant;return e?`Mystery · ${de(re[h],!0)}`:`盲盒猜规则 · ${de(re[h],!0)}`}if(t.worldTitle)return Re()?t.worldEnTitle??t.worldTitle:t.worldTitle;const d=qe(t);if(d.length>1||t.mashupId){const h=t.mashupId?_e(t.mashupId):void 0;return h?i.getRecipeDisplayTitle(h):Re()?`Custom · ${d.length} Rules`:`自定义混搭 · ${d.length} 规则`}return de(re[t.variant],!0)},V=q?`<div class="rk-del-confirm-bar" role="alert">
          <div class="rk-del-confirm-text">
            ${e?`Delete "<strong>${D(q)}</strong> · ${L(q.elapsedSeconds)}"?
                   <span>Removes from Leaderboard only — Honor Gallery badges and stats remain intact.</span>`:`确认删除「<strong>${D(q)}</strong> · ${L(q.elapsedSeconds)}」？
                   <span>仅从排行榜移除，荣誉展墙徽章与统计不受影响。</span>`}
          </div>
          <div class="rk-del-confirm-actions">
            <button type="button" class="omni-btn ghost xs" id="rk-del-cancel-btn">${e?"Cancel":"取消"}</button>
            <button type="button" class="omni-btn danger xs" id="rk-del-confirm-btn">${e?"Delete":"确认删除"}</button>
          </div>
        </div>`:"";o.innerHTML=`
      <div class="rank-summary-bar">
        <span>${e?`Records <strong>${r.records.length}</strong>`:`排行榜 <strong>${r.records.length}</strong> 条`}</span>
        <span>${e?`Daily Std <strong>${k.length}</strong>`:`每日标准 <strong>${k.length}</strong> 天`}</span>
        <span>${e?`Daily Mashup+ <strong>${A.length}</strong>`:`每日加餐 <strong>${A.length}</strong> 天`}</span>
        <span>${e?`Weekly Trophies <strong>${g}</strong>`:`三连赛金杯 <strong>${g}</strong> 座`}</span>
        <span>${e?`Vow Clears <strong>${T}</strong>`:`誓约破局 <strong>${T}</strong> 局`}</span>
      </div>

      ${V}

      <div class="rank-filter-section">
        <div class="rf-pills" id="rk-grade-pills">
          <button type="button" class="rf-pill${b==="all"?" active":""}" data-grade="all">${e?"All Badges":"全部徽章"}</button>
          ${Je.map(t=>`<button type="button" class="rf-pill${b===t?" active":""}" data-grade="${t}">${t}</button>`).join("")}
        </div>
        <div class="rf-pills" id="rk-diff-pills">
          <button type="button" class="rf-pill${he==="all"?" active":""}" data-diff="all">${e?"All Levels":"全部难度"}</button>
          ${nt.map(t=>`<button type="button" class="rf-pill${he===t.id?" active":""}" data-diff="${t.id}">${e?ot(t):`${t.name}级`}</button>`).join("")}
        </div>
        <div class="rf-pills rf-scope-scroll" id="rk-scope-pills">
          <button type="button" class="rf-pill${S==="all"?" active":""}" data-scope="all">${e?"All Modes":"全部玩法"}</button>
          <button type="button" class="rf-pill${S==="daily_standard"?" active":""}" data-scope="daily_standard">${e?"✦ Daily Std":"✦ 每日标准"}</button>
          <button type="button" class="rf-pill${S==="daily_mashup"?" active":""}" data-scope="daily_mashup">${e?"✦ Daily Mashup+":"✦ 每日加餐"}</button>
          <button type="button" class="rf-pill${S==="weekly"?" active":""}" data-scope="weekly">${e?"🏆 Weekly":"🏆 三连赛"}</button>
          <button type="button" class="rf-pill${S==="challenge"?" active":""}" data-scope="challenge">${e?"⚡ Challenges":"⚡ 挑战模式"}</button>
          <button type="button" class="rf-pill${S==="vow"?" active":""}" data-scope="vow">${e?"☠ Vow Runs":"☠ 誓约通关"}</button>
          <button type="button" class="rf-pill${S==="mashup"?" active":""}" data-scope="mashup">${e?"◈ Mashups":"◈ 混搭"}</button>
          ${_.map(t=>`<button type="button" class="rf-pill${S===t.id?" active":""}" data-scope="${t.id}">${xt(t)}</button>`).join("")}
        </div>
        ${E.length>0?`<div class="rf-pills rf-sub-scroll" id="rk-var-pills">
                <button type="button" class="rf-pill${ee==="all"?" active":""}" data-var="all">${e?"All in Category":"本类全部"}</button>
                ${E.map(t=>`<button type="button" class="rf-pill${ee===t.id?" active":""}" data-var="${t.id}">${de(t,!0)}</button>`).join("")}
              </div>`:""}
      </div>

      <div class="rank-table-wrap">
        ${w.length===0?`<div class="rank-empty">${e?"No completion records match the current filters yet. Clear a puzzle to rank!":"当前筛选条件下暂无通关记录，完成一局即可上榜！"}</div>`:`<table class="rank-table">
                <thead>
                  <tr>
                    <th class="rk-num-col">#</th>
                    <th>${e?"Variant / Challenge":"变体 / 赛事与挑战"}</th>
                    <th class="rk-diff-col">${e?"Level":"难度"}</th>
                    <th class="rk-time-col">${e?"Time / Score":"用时 / 成绩"}</th>
                    <th>${e?"Badge / Vow":"徽章 / 誓约标记"}</th>
                    <th class="rk-date-col">${e?"Date":"日期"}</th>
                    <th class="rk-act-col">${e?"Actions":"操作"}</th>
                  </tr>
                </thead>
                <tbody>
                  ${w.map((t,d)=>{const h=new Date(t.completedAt),N=`${h.getMonth()+1}/${h.getDate()}`,x=!!t.boardSnap,oe=!!(t.boardSnap?.givens&&/^[.0]+$/.test(t.boardSnap.givens)),P=Xe({hintsUsed:t.hintsUsed,mistakes:t.mistakes,peakErrorCheckMode:t.peakErrorCheckMode,usedAutoCandidates:t.usedAutoCandidates,usedBookmarkRestore:t.usedBookmarkRestore,isCrownedEligible:oe||!!t.worldAllRoomsPerfect}),ne=t.mutator==="ironman"?`<span class="rk-vow-pill is-ironman">${e?"☠ Ironman":"☠ 一命无悔"}</span>`:t.mutator==="time_attack"?`<span class="rk-vow-pill is-timeattack">${e?"🕯 Timed":"🕯 残烛倒计时"}</span>`:"",W=P.detailBadges.map(s=>`<span class="audit-pill tone-${s.tone}">${Ft(s.label,e)}</span>`).join(""),ge=qe(t),Me=!!t.worldTitle,X=!Me&&(ge.length>1||!!t.mashupId),$e=t.dailySlot??(t.dailyDate?X?"mashup":"standard":void 0),Z=[];if(t.weeklyGauntletKey){const[s,u]=t.weeklyGauntletKey.split(":"),y=Number(u)+1,H=e?t.weeklyThemeEn||at(s,t.weeklyThemeZh??"",!0):t.weeklyThemeZh||s;Z.push(`<span class="rk-special-pill is-weekly">🏆 ${e?`Weekly S${y} · ${H}`:`三连赛 第${y}关 · ${H}`}</span>`)}else t.dailyDate&&($e==="retro"?Z.push(`<span class="rk-special-pill is-daily-retro">🕰 ${e?`Retro ${t.dailyDate}`:`往日补签 ${t.dailyDate}`}</span>`):$e==="mashup"?Z.push(`<span class="rk-special-pill is-daily-mashup">✦ ${e?`Daily Mashup+ ${t.dailyDate}`:`每日加餐 ${t.dailyDate}`}</span>`):Z.push(`<span class="rk-special-pill is-daily-std">✦ ${e?`Daily Std ${t.dailyDate}`:`每日标准 ${t.dailyDate}`}</span>`));if(t.challengeMode==="blitz"){const s=t.challengeMeta?.blitzBonusSec??0;Z.push(`<span class="rk-special-pill is-blitz">⚡ ${e?`Blitz Relay${s>0?` (-${s}s)`:""}`:`三连极速${s>0?`（减时-${s}s）`:""}`}</span>`)}else if(t.challengeMode==="mystery"){const s=t.challengeMeta?.mysteryPerfectGuess;Z.push(`<span class="rk-special-pill is-mystery">🎭 ${e?`Mystery${s?" · 1st-Try":""}`:`盲盒猜规则${s?" · 一击破案":""}`}</span>`)}else if(t.challengeMode==="endless"){const s=t.challengeMeta?.endlessFloor??1,u=t.challengeMeta?.endlessScore??0;Z.push(`<span class="rk-special-pill is-endless">🗼 ${e?`Endless · F${s} (${u}pt)`:`无尽试炼塔 · 攻克${s}层（${u}分）`}</span>`)}let le;if(t.challengeMode==="blitz")le=`<div class="rk-mashup-title">⚡ ${e?"3-Board Blitz Relay (4×4→6×6→9×9)":"三连极速接力（4×4→6×6→9×9）"}</div>`;else if(t.challengeMode==="endless"){const s=t.challengeMeta?.endlessFloor??1;le=`<div class="rk-mashup-title">🗼 ${e?`Endless Trial Spire · Floor ${s}`:`无尽试炼塔 · 攻克第 ${s} 层`}</div>`}else if(Me)le=`<div class="rk-mashup-title">♜ ${Re()?t.worldEnTitle??t.worldTitle:t.worldTitle}</div>`;else if(X){const s=t.mashupId?_e(t.mashupId):void 0,u=s?i.getRecipeDisplayTitle(s):Re()?`Custom · ${ge.length} Rules`:`自定义混搭 · ${ge.length} 规则`,y=ge.map(H=>{const ce=re[H],I=Ue[H];return ce?`<span class="rk-rule-pill" style="--pill-color:${I?.themeColor??"#9E4736"}">${I?.icon||ce.accentIcon} ${de(ce,!0)}</span>`:""}).join("");le=`
                          <div class="rk-mashup-title">◈ ${u}</div>
                          <div class="rk-mashup-pills">${y}</div>
                        `}else le=`<span class="rk-single-name">${de(re[t.variant],!0)}</span>`;Z.length>0&&(le+=`<div class="rk-special-tags">${Z.join("")}</div>`);const Fe=t.challengeMode==="endless"&&t.challengeMeta?.endlessFloor?e?`F${t.challengeMeta.endlessFloor} · ${t.challengeMeta.endlessScore??0}pt`:`${t.challengeMeta.endlessFloor}层 · ${t.challengeMeta.endlessScore??0}分`:L(t.elapsedSeconds),a=P.isPerfect?"✦":P.grade==="B"?"◈":"◇",l=z===t.id;return`<tr class="${l?"is-pending-delete":""}">
                        <td class="rk-num">${d+1}</td>
                        <td class="rk-variant-cell">${le}</td>
                        <td class="rk-diff-col"><span class="rk-diff">${Oe(t.difficulty)}</span></td>
                        <td class="rk-time">${Fe}</td>
                        <td class="rk-audit-cell">
                          <span class="perf-medal is-compact ${P.gradeClass}${P.isCrowned?" is-crowned":""}">
                            <span class="pm-spark">${a}</span>
                            <span class="pm-grade">${P.grade}</span>
                            <span class="pm-title">${e?Ne(P.grade,!0):P.badgeTitle}</span>
                          </span>
                          ${ne||W?`<div class="rk-audit-badges">${ne}${W}</div>`:""}
                        </td>
                        <td class="rk-date">${N}</td>
                        <td class="rk-act-col">
                          <div class="rk-act-btns">
                            ${x?`<button type="button" class="rk-poster-btn rk-replay-btn" data-replay-id="${t.id}">${e?"Replay":"回放"}</button>`:""}
                            <button type="button" class="rk-poster-btn" data-rec-id="${t.id}">${e?"Poster":"存图"}</button>
                            <button type="button" class="rk-poster-btn rk-del-btn${l?" is-active":""}" data-del-id="${t.id}" aria-label="${e?"Delete this leaderboard record":"删除此条排行榜记录"}">${l?e?"Cancel":"取消":e?"Delete":"删除"}</button>
                          </div>
                        </td>
                      </tr>`}).join("")}
                </tbody>
              </table>`}
      </div>
    `,o.querySelectorAll("#rk-grade-pills .rf-pill").forEach(t=>{t.addEventListener("click",()=>{b=t.dataset.grade,F()})}),o.querySelectorAll("#rk-diff-pills .rf-pill").forEach(t=>{t.addEventListener("click",()=>{he=t.dataset.diff,F()})}),o.querySelectorAll("#rk-scope-pills .rf-pill").forEach(t=>{t.addEventListener("click",()=>{S=t.dataset.scope,ee="all",F()})}),o.querySelectorAll("#rk-var-pills .rf-pill").forEach(t=>{t.addEventListener("click",()=>{ee=t.dataset.var,F()})}),o.querySelectorAll(".rk-replay-btn").forEach(t=>{t.addEventListener("click",()=>{const d=w.find(h=>h.id===t.dataset.replayId);d&&i.onOpenReplay(d,()=>we({...i,initialTab:"leaderboard",initialGradeFilter:b}))})}),o.querySelectorAll(".rk-poster-btn[data-rec-id]").forEach(t=>{t.addEventListener("click",()=>{const d=w.find(h=>h.id===t.dataset.recId);d&&i.onOpenRecordPoster(d,()=>we({...i,initialTab:"leaderboard",initialGradeFilter:b}))})});const Q=()=>{const t=o.querySelector(".rank-table-wrap")?.scrollTop??0;F();const d=R.querySelector(".rank-table-wrap");d&&(d.scrollTop=t)};o.querySelectorAll(".rk-del-btn[data-del-id]").forEach(t=>{t.addEventListener("click",()=>{const d=t.dataset.delId??null;z=z===d?null:d,f.tap(),Q()})}),o.querySelector("#rk-del-cancel-btn")?.addEventListener("click",()=>{z=null,f.tap(),Q()}),o.querySelector("#rk-del-confirm-btn")?.addEventListener("click",()=>{if(!z)return;Ve(r);const t=Rt(r,z);z=null,t&&(Ge(r),f.erase(),c.toast(e?"Removed record from Leaderboard (Honor Gallery unaffected)":"已删除该条排行榜记录（荣誉展墙不受影响）","info",2200)),Q()})},ve=o=>{const M=Object.keys(n.worldPaths).length,j=Object.keys(n.curatedBlanksCleared).length,w=te?`<div class="tr-error">✕ ${It(te,e)}</div>`:C?`<div class="tr-ok-card">
            <div class="tr-ok-title">${e?`✓ Archive verified (v${C.schemaVersion} · exported ${new Date(C.exportedAt).toLocaleString()})`:`✓ 档案校验通过（v${C.schemaVersion} · 导出于 ${new Date(C.exportedAt).toLocaleString()}）`}</div>
            <div class="tr-ok-grid">
              <div>${e?`Leaderboard: <strong>Local ${r.records.length} → Backup ${C.records.length}</strong>`:`排行榜战绩：<strong>本地 ${r.records.length} 条 → 备份 ${C.records.length} 条</strong>`}</div>
              <div>${e?`World Paths: <strong>Local ${M} → Backup ${Object.keys(C.honorArchive.worldPaths).length}</strong>`:`大地图轨迹：<strong>本地 ${M} 张 → 备份 ${Object.keys(C.honorArchive.worldPaths).length} 张</strong>`}</div>
              <div>${e?`Blank Wonders: <strong>Local ${j} → Backup ${Object.keys(C.honorArchive.curatedBlanksCleared).length}</strong>`:`镇馆空盘：<strong>本地 ${j} 卷 → 备份 ${Object.keys(C.honorArchive.curatedBlanksCleared).length} 卷</strong>`}</div>
              <div>${e?`Flawless S+: <strong>Local ${n.badgeCounts["S+"]} → Backup ${C.honorArchive.badgeCounts["S+"]}</strong>`:`S+ 至臻完美：<strong>本地 ${n.badgeCounts["S+"]} 枚 → 备份 ${C.honorArchive.badgeCounts["S+"]} 枚</strong>`}</div>
            </div>
            <div class="hg-backup-restore-actions">
              <button type="button" class="omni-btn primary sm" id="hg-restore-merge">${e?"Smart Merge (Recommended — keeps best medals & fastest times)":"智能合并（推荐，保留最高徽章与最快用时）"}</button>
              <button type="button" class="omni-btn danger sm" id="hg-restore-overwrite">${e?"Overwrite Restore":"覆盖恢复"}</button>
            </div>
          </div>`:"";o.innerHTML=`
      <div class="hg-backup-grid">
        <div class="hg-backup-card">
          <h4>${e?"Export Full Profile (.json)":"导出完整个人档案 (.json)"}</h4>
          <p>${e?"Bundles leaderboard records, Honor Gallery medals, 5D radar XP, World Map paths, Curated Blanks, preferences, and nickname for safe local backup.":"打包排行榜战绩、荣誉展墙徽章、五维逻辑经验、大地图破冰轨迹、镇馆进度、偏好设置与馆主昵称，纯本地保存防清缓存丢档。"}</p>
          <div class="hg-backup-stats">${e?`Current archive: ${r.records.length} records · ${M} world paths · ${j} wonders`:`当前存档：战绩 ${r.records.length} 条 · 大地图轨迹 ${M} 张 · 镇馆空盘 ${j} 卷`}</div>
          <button type="button" class="omni-btn primary sm" id="hg-export-json-btn">${e?"⬇ Export JSON":"⬇ 导出完整档案 (.json)"}</button>
        </div>

        <div class="hg-backup-card">
          <h4>${e?"Import & Restore (.json)":"导入恢复档案 (.json)"}</h4>
          <p>${e?"Choose a previously exported archive file. After verifying its summary, Smart Merge (lossless) or Overwrite Restore.":"选择此前导出的个人档案文件，核验摘要后可选择「智能合并」无损融合两端记录，或「覆盖恢复」。"}</p>
          <label class="omni-btn ghost sm file-upload-label">
            ${e?"Choose .json Archive":"选择 .json 档案文件"}
            <input type="file" id="hg-import-json-file" accept=".json,application/json" hidden />
          </label>
          <div class="hg-backup-preview">${w}</div>
        </div>
      </div>
    `,o.querySelector("#hg-export-json-btn")?.addEventListener("click",()=>{const A=Et(r,n),g=new Blob([A],{type:"application/json;charset=utf-8"}),T=URL.createObjectURL(g),_=document.createElement("a");_.href=T,_.download=`omni-sudoku-honor-archive-${je()}.json`,_.click(),URL.revokeObjectURL(T),f.chime(),c.toast(e?"Exported full Honor Archive (.json)":"已导出完整个人荣誉档案 (.json)","success",2200)}),o.querySelector("#hg-import-json-file")?.addEventListener("change",A=>{const g=A.target.files?.[0];if(!g)return;const T=new FileReader;T.onload=()=>{const _=Ct(String(T.result??""));_.ok?(C=_.data,te="",f.tap()):(C=null,te=_.error,f.conflict()),F()},T.readAsText(g)});const k=A=>{if(!C)return;const g=Tt(r,n,C,A);n=g.archive,Ge(r),C=null,te="",f.chime(),i.onArchiveUpdated(),c.toast(A==="merge"?e?`Smart Merge complete (+${g.addedRecords} records, ${g.restoredPaths} world paths updated)`:`智能合并完成（新增 ${g.addedRecords} 条战绩，更新 ${g.restoredPaths} 张大地图轨迹）`:e?"Archive restored via overwrite!":"已按备份档案完成覆盖恢复！","success",2600),v="honor",F()};o.querySelector("#hg-restore-merge")?.addEventListener("click",()=>k("merge")),o.querySelector("#hg-restore-overwrite")?.addEventListener("click",()=>k("overwrite"))};let Ee=!1;const xe=async()=>{if(Ee)return;Ee=!0;const o=r.preferences.playerNickname?.trim()||(e?"Anonymous":"无名棋手"),M=r.preferences.theme;let w=Ie.some(t=>t.id===M)?M:"paper",k="";try{k=await Ke({archive:n,nickname:o,theme:w,paperStock:w})}finally{Ee=!1}if(!k){c.toast(e?"Failed to generate rubbing card. Please retry.":"生成拓印名片失败，请重试","error",2e3);return}const A=Ie.map(t=>{const d=t.id===w;return`
        <button
          type="button"
          class="hg-stock-pill${d?" active":""}"
          data-rubbing-stock="${t.id}"
          role="radio"
          aria-checked="${d?"true":"false"}"
          style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"
        >
          <span
            class="hg-stock-swatch"
            aria-hidden="true"
            style="width:10px;height:10px;border-radius:50%;background:${t.swatch};border:1px solid rgba(128,120,110,0.45);flex-shrink:0;"
          ></span>
          <span>${e?tt[t.id]??t.labelZh:t.labelZh}</span>
        </button>
      `}).join(""),g=document.createElement("div");g.className="poster-preview-body",g.innerHTML=`
      <div style="display:flex;justify-content:center;margin-bottom:12px;">
        <div
          class="hg-stock-switcher"
          role="radiogroup"
          aria-label="${e?"Rubbing paper stock":"拓印纸张款式"}"
          style="flex-wrap:wrap;justify-content:center;max-width:100%;"
        >
          ${A}
        </div>
      </div>
      <img class="poster-preview-img rubbing-preview-img" id="hg-rubbing-preview-img" src="${k}" alt="${e?"Omni Sudoku Vertical Rubbing Card":"万象数独竖版拓印名片"}" />
    `;const T=document.createElement("div");T.className="omni-modal-actions",T.innerHTML=`
      <button type="button" class="omni-btn ghost sm" id="hc-back">${e?"Back":"返回展墙"}</button>
      <button type="button" class="omni-btn primary sm" id="hc-dl">${e?"Save PNG":"保存图片 PNG"}</button>
    `;const _=c.openCustom({title:e?`✦ Honor Rubbing Card · ${o}`:`✦ 馆藏拓印名片 · ${o}`,subtitle:e?"720×1080 vertical rubbing card · Switch between 5 paper stocks and save PNG":"720×1080 竖版拓印战绩卡片 · 支持五款纸质实时切换与保存",body:g,footer:T}),E=g.querySelector("#hg-rubbing-preview-img"),q=Array.from(g.querySelectorAll(".hg-stock-pill[data-rubbing-stock]"));let D=0,V=null;const Q=t=>{for(const d of q){const h=d.dataset.rubbingStock===t;d.classList.toggle("active",h),d.setAttribute("aria-checked",h?"true":"false")}};for(const t of q)t.addEventListener("click",()=>{const d=t.dataset.rubbingStock;if(!d||d===w)return;w=d,f.tap(),Q(d);const h=++D;E&&(E.style.opacity="0.72"),V=(async()=>{try{const x=await Ke({archive:n,nickname:o,theme:d,paperStock:d});if(h!==D||!g.isConnected)return;x?(k=x,E&&(E.src=x,E.style.opacity="1")):(E&&(E.style.opacity="1"),c.toast(e?"Failed to switch paper preview. Please retry.":"切换纸张预览失败，请重试","error",2e3))}catch{if(h!==D||!g.isConnected)return;E&&(E.style.opacity="1"),c.toast(e?"Failed to switch paper preview. Please retry.":"切换纸张预览失败，请重试","error",2e3)}finally{h===D&&(V=null)}})()});T.querySelector("#hc-back")?.addEventListener("click",()=>{_(),we({...i,initialTab:v,initialGradeFilter:b})}),T.querySelector("#hc-dl")?.addEventListener("click",async()=>{if(V&&await V,!k)return;const t=Ie.find(h=>h.id===w),d=document.createElement("a");d.href=k,d.download=`omni-sudoku-rubbing-card-${w}-${je()}.png`,d.click(),f.chime(),c.toast(e?`Saved "${tt[w]??"Xuan Paper"}" rubbing card PNG`:`已保存「${t?.labelZh??"宣纸"}」竖版拓印名片 PNG`,"success",2200)})},F=()=>{R.innerHTML=`
      <div class="hg-top-bar">
        <div class="hg-tabs" role="tablist">
          <button type="button" class="hg-tab-btn${v==="honor"?" active":""}" data-hg-tab="honor" role="tab">${e?"Honor Gallery":"荣誉展墙"}</button>
          <button type="button" class="hg-tab-btn${v==="leaderboard"?" active":""}" data-hg-tab="leaderboard" role="tab">${e?"Leaderboard":"排行榜"}</button>
          <button type="button" class="hg-tab-btn${v==="backup"?" active":""}" data-hg-tab="backup" role="tab">${e?"Backup & Restore":"档案备份"}</button>
        </div>
      </div>
      <div class="hg-content" id="hg-content-host"></div>
    `,R.querySelectorAll("[data-hg-tab]").forEach(M=>{M.addEventListener("click",()=>{const j=M.dataset.hgTab;j!==v&&(v=j,f.tap(),F())})});const o=R.querySelector("#hg-content-host");v==="honor"?ae(o):v==="leaderboard"?se(o):ve(o)},ie=document.createElement("button");ie.type="button",ie.className="omni-btn ghost xs hg-header-rubbing-btn",ie.textContent=e?"✦ Rubbing Card":"✦ 拓印名片",ie.addEventListener("click",()=>{f.tap(),xe()});const Ce=c.openCustom({title:e?"✦ Honor Gallery & Leaderboard":"✦ 谜题馆 · 个人荣誉与排行榜",subtitle:e?"5D Radar, Pavilion Stamps, Quirky Marks, Daily Calendar & Local Backup":"宣纸展厅 · 五维能力、分馆印章、奇趣印记、打卡卷与本地档案备份",wide:!0,headerAction:ie,body:R});F(),$t().then(o=>{(o.updatedAt>n.updatedAt||o.totalCleared>n.totalCleared)&&(n=o,R.isConnected&&F())})}export{we as openHonorGalleryModal};
