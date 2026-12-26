import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DIFFICULTIES, VARIANTS } from '../src/core/variants.ts';
import { generatePuzzle } from '../src/core/generator.ts';
import {
  compileContext,
  computeFogRevealed,
  countSolutions,
  getLegalMask,
  validateCompletedBoard,
} from '../src/core/solver.ts';
import { findTeachingHint } from '../src/core/hintEngine.ts';
import { getKillerCombinations } from '../src/core/killerCombos.ts';
import {
  addCompletionRecord,
  applyLayeredErase,
  applyMultiColorToCells,
  createEmptyStore,
  createFreshSession,
  getTopRecords,
} from '../src/data/storage.ts';
import {
  exportSaveCode,
  exportSaveJson,
  parseSaveCode,
  parseSaveJson,
} from '../src/data/transfer.ts';
import { evaluateMarginMath } from '../src/ui/boardRenderer.ts';

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error(`  [FAIL] ${msg}`);
    failed++;
  } else {
    passed++;
  }
}

console.log(`=== 1. ${VARIANTS.length} Variants x 4 Difficulties (${VARIANTS.length * 4} Combinations) Verification ===`);
assert(VARIANTS.length === 31, `Expected 31 total variants, got ${VARIANTS.length}`);

let maxGenMs = 0;
let totalGenMs = 0;
let comboCount = 0;

for (const v of VARIANTS) {
  for (const d of DIFFICULTIES) {
    comboCount++;
    const t0 = performance.now();
    const puzzle = generatePuzzle(v.id, d.id, { seed: `verify-${v.id}-${d.id}-2026` });
    const dt = performance.now() - t0;
    totalGenMs += dt;
    if (dt > maxGenMs) maxGenMs = dt;

    const tag = `${v.id.padEnd(10)} | ${d.id.padEnd(12)}`;

    // 1. Speed check (< 150ms)
    assert(dt < 150, `${tag}: generation took ${dt.toFixed(1)}ms (>= 150ms)`);

    // 2. Solution validity
    const validSol = validateCompletedBoard(puzzle.solution, puzzle.variant, puzzle.size, puzzle.constraints);
    assert(validSol.valid, `${tag}: solution invalid (${validSol.reason ?? ''})`);

    // 3. Givens subset of solution (skipping void cells)
    let givenCount = 0;
    let activeCount = 0;
    let mismatch = false;
    for (let i = 0; i < puzzle.givens.length; i++) {
      if (puzzle.activeCells && !puzzle.activeCells[i]) {
        if (puzzle.givens[i] !== 0 || puzzle.solution[i] !== 0) mismatch = true;
        continue;
      }
      activeCount++;
      if (puzzle.givens[i] !== 0) {
        givenCount++;
        if (puzzle.givens[i] !== puzzle.solution[i]) mismatch = true;
      }
    }
    assert(!mismatch, `${tag}: given does not match solution`);
    assert(givenCount < activeCount, `${tag}: no empty cells carved`);

    // 4. Unique solution check
    const solCount = countSolutions(puzzle.givens, puzzle.variant, puzzle.size, puzzle.constraints, 2, 200000);
    assert(solCount === 1, `${tag}: expected 1 unique solution, got ${solCount}`);

    // 5. Variant-specific structural checks
    if (v.id === 'mini4') {
      assert(puzzle.size === 4 && puzzle.maxDigit === 4 && activeCount === 16, `${tag}: mini4 structure invalid`);
    } else if (v.id === 'mega12') {
      assert(puzzle.size === 12 && puzzle.maxDigit === 12 && activeCount === 144, `${tag}: mega12 structure invalid`);
    } else if (v.id === 'twin') {
      assert(puzzle.size === 15 && activeCount === 153 && (puzzle.subgrids?.length ?? 0) === 2, `${tag}: twin expected 153 active cells, got ${activeCount}`);
    } else if (v.id === 'staircase') {
      assert(puzzle.size === 21 && activeCount === 225 && (puzzle.subgrids?.length ?? 0) === 3, `${tag}: staircase expected 225 active cells, got ${activeCount}`);
    } else if (v.id === 'flower') {
      assert(puzzle.size === 15 && activeCount === 189 && (puzzle.subgrids?.length ?? 0) === 5, `${tag}: flower expected 189 active cells, got ${activeCount}`);
    } else if (v.id === 'sohei') {
      assert(puzzle.size === 21 && activeCount === 288 && (puzzle.subgrids?.length ?? 0) === 4, `${tag}: sohei expected 288 active cells, got ${activeCount}`);
    } else if (v.id === 'samurai') {
      assert(puzzle.size === 21 && activeCount === 369 && (puzzle.subgrids?.length ?? 0) === 5, `${tag}: samurai expected 369 active cells, got ${activeCount}`);
    } else if (v.id === 'whisper') {
      assert((puzzle.constraints.whispers?.length ?? 0) >= 3, `${tag}: too few whisper lines`);
    } else if (v.id === 'renban') {
      assert((puzzle.constraints.renbans?.length ?? 0) >= 4, `${tag}: too few renban lines`);
    } else if (v.id === 'palindrome') {
      assert((puzzle.constraints.palindromes?.length ?? 0) >= 3, `${tag}: too few palindrome lines`);
    } else if (v.id === 'xv') {
      assert((puzzle.constraints.xvMarks?.length ?? 0) >= 12, `${tag}: too few XV marks`);
    } else if (v.id === 'quadruple') {
      assert((puzzle.constraints.quadruples?.length ?? 0) >= 8, `${tag}: too few quadruple clues`);
    } else if (v.id === 'littlekiller') {
      assert((puzzle.constraints.littleKillers?.length ?? 0) >= 8, `${tag}: too few little killer clues`);
    } else if (v.id === 'killer') {
      const cages = puzzle.constraints.killerCages ?? [];
      const covered = new Set<number>();
      for (const c of cages) for (const idx of c.cells) covered.add(idx);
      assert(covered.size === 81, `${tag}: killer cages cover ${covered.size}/81 cells`);
    } else if (v.id === 'jigsaw') {
      assert((puzzle.constraints.jigsawRegions?.length ?? 0) === 81, `${tag}: missing jigsaw regions`);
    } else if (v.id === 'oddeven') {
      const cnt = (puzzle.constraints.oddEven ?? []).filter((x) => x !== 0).length;
      assert(cnt >= 30, `${tag}: too few odd/even marks (${cnt})`);
    } else if (v.id === 'kropki') {
      assert((puzzle.constraints.kropkiDots?.length ?? 0) >= 12, `${tag}: too few kropki dots`);
    } else if (v.id === 'fog') {
      assert((puzzle.constraints.kropkiDots?.length ?? 0) >= 12, `${tag}: too few hidden kropki dots in fog`);
      const revInit = computeFogRevealed(puzzle, puzzle.givens);
      let foggedCount = 0;
      for (let k = 0; k < revInit.length; k++) if (revInit[k] === 0) foggedCount++;
      assert(foggedCount >= 5 && foggedCount < 81, `${tag}: fog initial fogged cells out of range (${foggedCount})`);
      const borderIdx = puzzle.givens.findIndex((g, idx) => {
        if (g !== 0) return false;
        const r = Math.floor(idx / 9);
        const c = idx % 9;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && revInit[nr * 9 + nc] === 0) return true;
          }
        }
        return false;
      });
      if (borderIdx >= 0) {
        const wrongVals = puzzle.givens.slice();
        wrongVals[borderIdx] = (puzzle.solution[borderIdx] % 9) + 1;
        const revWrong = computeFogRevealed(puzzle, wrongVals);
        let wrongFogged = 0;
        for (let k = 0; k < revWrong.length; k++) if (revWrong[k] === 0) wrongFogged++;
        assert(wrongFogged === foggedCount, `${tag}: wrong digit MUST NOT lift fog`);

        const rightVals = puzzle.givens.slice();
        rightVals[borderIdx] = puzzle.solution[borderIdx];
        const revRight = computeFogRevealed(puzzle, rightVals);
        let rightFogged = 0;
        for (let k = 0; k < revRight.length; k++) if (revRight[k] === 0) rightFogged++;
        assert(rightFogged < foggedCount, `${tag}: right digit MUST lift adjacent 3x3 fog`);
      }
    } else if (v.id === 'thermo') {
      assert((puzzle.constraints.thermos?.length ?? 0) >= 4, `${tag}: too few thermos`);
    } else if (v.id === 'arrow') {
      assert((puzzle.constraints.arrows?.length ?? 0) >= 4, `${tag}: too few arrows`);
    } else if (v.id === 'greater') {
      assert((puzzle.constraints.greaterSigns?.length ?? 0) >= 20, `${tag}: too few greater signs`);
    } else if (v.id === 'skyscraper') {
      const sky = puzzle.constraints.skyscraper;
      const clueTotal = sky
        ? [...sky.top, ...sky.bottom, ...sky.left, ...sky.right].filter((x) => x > 0).length
        : 0;
      assert(clueTotal >= 20, `${tag}: too few skyscraper clues (${clueTotal})`);
    } else if (v.id === 'sandwich') {
      const sand = puzzle.constraints.sandwich;
      const clueTotal = sand
        ? [...sand.top, ...sand.left].filter((x) => x >= 0).length
        : 0;
      assert(clueTotal >= 14, `${tag}: too few sandwich clues (${clueTotal})`);
    }

    // 6. Auto-candidate legality check: every active empty cell's legal mask MUST include solution[i]
    const ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
    let candOk = true;
    for (const i of ctx.activeIndices) {
      if (puzzle.givens[i] === 0) {
        const m = getLegalMask(ctx, puzzle.givens, i);
        if ((m & (1 << puzzle.solution[i])) === 0) {
          candOk = false;
          break;
        }
      }
    }
    assert(candOk, `${tag}: auto-candidate legal mask excluded true solution digit!`);

    // 7. Teaching hint check
    const hint = findTeachingHint(puzzle, puzzle.givens);
    assert(
      hint !== null && hint.digit === puzzle.solution[hint.cell] && hint.explanation.length > 8,
      `${tag}: teaching hint invalid`
    );

    console.log(
      `  [PASS] ${tag} | givens=${String(givenCount).padStart(2)} | unique=1 | ${dt.toFixed(1).padStart(5)}ms | hint=${hint?.title ?? '-'}`
    );
  }
}

console.log(
  `\n${comboCount}-combo timing summary: avg=${(totalGenMs / comboCount).toFixed(1)}ms, max=${maxGenMs.toFixed(1)}ms (limit < 150ms)\n`
);

console.log('=== 2. Killer Sum Partition & Margin Math Auto-Eval Check ===');
const c3_7 = getKillerCombinations(3, 7);
assert(c3_7.length === 1 && c3_7[0].join('+') === '1+2+4', `3 cells sum 7 expected [1+2+4], got ${JSON.stringify(c3_7)}`);
const c2_17 = getKillerCombinations(2, 17);
assert(c2_17.length === 1 && c2_17[0].join('+') === '8+9', `2 cells sum 17 expected [8+9], got ${JSON.stringify(c2_17)}`);
assert(evaluateMarginMath('45-17-14') === 14, 'Margin math 45-17-14 must equal 14');
assert(evaluateMarginMath('13 + 11') === 24, 'Margin math 13 + 11 must equal 24');
assert(evaluateMarginMath('17') === null, 'Plain number should not trigger eval badge');
console.log('  [PASS] Killer combinations & Margin quick math auto-eval verified');

console.log('\n=== 3. Save / Transfer (OMNI1: + JSON + 4-Side Notes + Legacy Migration) Check ===');
const store = createEmptyStore();
assert(store.preferences.showRulers === false, 'Default showRulers must be false');
assert(store.preferences.showMarginNotes === true, 'Default showMarginNotes must be true');
assert(store.preferences.allowRightDragPan === false, 'Default allowRightDragPan must be false');
assert(
  store.preferences.toolPanels.input === true &&
    store.preferences.toolPanels.candidates === true &&
    store.preferences.toolPanels.highlight === false &&
    store.preferences.toolPanels.cellColor === false &&
    store.preferences.toolPanels.calc45 === false,
  'Default toolPanels should open only input & candidates'
);

store.preferences.theme = 'bamboo';
store.preferences.largeFont = true;
store.preferences.errorCheckMode = 'off';
store.preferences.showRulers = true;
store.preferences.allowRightDragPan = true;
const pClassic = generatePuzzle('classic', 'beginner', { seed: 'save-test-classic' });
const pKiller = generatePuzzle('killer', 'expert', { seed: 'save-test-killer' });
const sClassic = createFreshSession(pClassic);
const firstEmpty = sClassic.values.indexOf(0);
sClassic.values[firstEmpty] = pClassic.solution[firstEmpty];
applyMultiColorToCells(sClassic, [firstEmpty], 7, true);
applyMultiColorToCells(sClassic, [firstEmpty], 2, true); // Multi-color stack: color 2 + color 7!
assert(sClassic.colorMasks[firstEmpty] === ((1 << 1) | (1 << 6)), 'Multi-color bitmask stacking failed');
sClassic.moveLog.push({ t: 3, c: firstEmpty, v: pClassic.solution[firstEmpty] });
sClassic.candidateColors[`${firstEmpty}:5`] = 3;
sClassic.links.push({ kind: 'solid-arrow', from: 0, to: 10, color: 'blue' });
sClassic.edgeWalls.push({ a: 4, b: 5, color: 'red' });
sClassic.jointNotes['0,1'] = { text: '11', color: 'amber' };
sClassic.jointNotes['2,2'] = { text: '47', color: 'blue' };
sClassic.jointNotes['18,17'] = { text: '3', color: 'red' };
sClassic.cellMarks[12] = { symbol: 'star', color: 'amber' };
sClassic.topNotes[2] = '13+11';
sClassic.bottomNotes[1] = '4+7';
sClassic.leftNotes[5] = '9';
sClassic.rightNotes[3] = '45-17-14';
sClassic.rightNotes[7] = '258';
store.preferences.toolPanels.cellColor = true;
store.preferences.toolPanels.drawing = true;
store.preferences.toolPanels.calc45 = true;
store.preferences.toolPreset = 'recommended';
store.sessions.classic = sClassic;
store.sessions.killer = createFreshSession(pKiller);
const pMega12 = generatePuzzle('mega12', 'beginner', { seed: 'save-test-mega12' });
const pSamurai = generatePuzzle('samurai', 'beginner', { seed: 'save-test-samurai' });
const sMega12 = createFreshSession(pMega12);
sMega12.candidateColors['0:12'] = 4;
store.sessions.mega12 = sMega12;
const sSamurai = createFreshSession(pSamurai);
sSamurai.edgeScratchNotes['9,3'] = '14+9';
sSamurai.edgeScratchNotes['-1,0'] = '27';
sSamurai.jointNotes['12,12'] = { text: '9', color: 'green' };
store.sessions.samurai = sSamurai;
const pWhisper = generatePuzzle('whisper', 'intermediate', { seed: 'save-test-whisper' });
const pSohei = generatePuzzle('sohei', 'beginner', { seed: 'save-test-sohei' });
store.sessions.whisper = createFreshSession(pWhisper);
store.sessions.sohei = createFreshSession(pSohei);
addCompletionRecord(store, {
  id: 'rec-1',
  variant: 'classic',
  difficulty: 'beginner',
  elapsedSeconds: 125,
  mistakes: 0,
  hintsUsed: 0,
  errorCheckMode: 'off',
  completedAt: Date.now(),
  boardSnap: {
    size: 9,
    maxDigit: 9,
    givens: pClassic.givens.join(''),
    solution: pClassic.solution.join(''),
  },
  moveLog: [{ t: 3, c: firstEmpty, v: pClassic.solution[firstEmpty] }],
});
store.dailyCompleted['2026-12-25'] = {
  date: '2026-12-25',
  variant: 'antiknight',
  difficulty: 'expert',
  elapsedSeconds: 240,
  mistakes: 0,
  hintsUsed: 1,
  completedAt: Date.now(),
};

const code = exportSaveCode(store);
assert(code.startsWith('OMNI1:'), 'Save code must start with OMNI1:');
const decoded = parseSaveCode(code);
assert(decoded.ok, `Save code decode failed: ${decoded.ok ? '' : decoded.error}`);
if (decoded.ok) {
  assert(decoded.store.preferences.theme === 'bamboo', 'Theme mismatch after roundtrip');
  assert(decoded.store.preferences.largeFont === true, 'largeFont mismatch after roundtrip');
  assert(decoded.store.preferences.showRulers === true, 'showRulers mismatch after roundtrip');
  assert(decoded.store.preferences.showMarginNotes === true, 'showMarginNotes mismatch after roundtrip');
  assert(decoded.store.preferences.allowRightDragPan === true, 'allowRightDragPan mismatch after roundtrip');
  assert(decoded.store.preferences.toolPanels.cellColor === true, 'toolPanels.cellColor lost after roundtrip');
  assert(decoded.store.preferences.toolPanels.drawing === true, 'toolPanels.drawing lost after roundtrip');
  assert(decoded.store.preferences.toolPanels.calc45 === true, 'toolPanels.calc45 lost after roundtrip');
  assert(decoded.store.preferences.toolPreset === 'recommended', 'toolPreset lost after roundtrip');
  assert(
    decoded.store.sessions.classic?.colorMasks[firstEmpty] === ((1 << 1) | (1 << 6)),
    'Multi-color cell mask lost after roundtrip'
  );
  assert(
    decoded.store.sessions.classic?.moveLog.length === 1 &&
      decoded.store.records[0]?.moveLog?.length === 1,
    'Solve replay moveLog lost after roundtrip'
  );
  assert(decoded.store.sessions.classic?.candidateColors[`${firstEmpty}:5`] === 3, 'candidateColors lost after roundtrip');
  assert(decoded.store.sessions.classic?.links.length === 1 && decoded.store.sessions.classic.links[0].kind === 'solid-arrow', 'links lost after roundtrip');
  assert(decoded.store.sessions.classic?.edgeWalls.length === 1 && decoded.store.sessions.classic.edgeWalls[0].a === 4, 'edgeWalls lost after roundtrip');
  assert(
    decoded.store.sessions.classic?.jointNotes['0,1']?.text === '11' &&
      decoded.store.sessions.classic?.jointNotes['0,1']?.color === 'amber' &&
      decoded.store.sessions.classic?.jointNotes['2,2']?.text === '47' &&
      decoded.store.sessions.classic?.jointNotes['18,17']?.text === '3',
    'jointNotes lost after roundtrip'
  );
  assert(decoded.store.sessions.classic?.cellMarks[12]?.symbol === 'star', 'cellMarks lost after roundtrip');
  assert(
    decoded.store.sessions.classic?.topNotes[2] === '13+11' &&
      decoded.store.sessions.classic?.bottomNotes[1] === '4+7' &&
      decoded.store.sessions.classic?.leftNotes[5] === '9' &&
      decoded.store.sessions.classic?.rightNotes[3] === '45-17-14' &&
      decoded.store.sessions.classic?.rightNotes[7] === '258',
    '4-side margin notes lost after roundtrip'
  );
  assert(Boolean(decoded.store.sessions.killer), 'Independent killer session lost after roundtrip');
  assert(
    Boolean(decoded.store.sessions.mega12) && decoded.store.sessions.mega12?.candidateColors['0:12'] === 4,
    'Mega12 session or 12-symbol candidateColor lost after roundtrip'
  );
  assert(
    Boolean(decoded.store.sessions.samurai) &&
      decoded.store.sessions.samurai?.puzzle.size === 21 &&
      decoded.store.sessions.samurai?.edgeScratchNotes['9,3'] === '14+9' &&
      decoded.store.sessions.samurai?.edgeScratchNotes['-1,0'] === '27' &&
      decoded.store.sessions.samurai?.jointNotes['12,12']?.text === '9' &&
      decoded.store.sessions.samurai?.jointNotes['12,12']?.color === 'green',
    'Samurai 21x21 session, edgeScratchNotes or jointNotes lost after roundtrip'
  );
  assert(
    Boolean(decoded.store.sessions.whisper?.puzzle.constraints.whispers?.length) &&
      decoded.store.sessions.sohei?.puzzle.size === 21,
    'New variant (whisper / sohei) session lost after roundtrip'
  );
  assert(getTopRecords(decoded.store, 'classic', 'beginner', 50).length === 1, 'Top record lost after roundtrip');
  assert(Boolean(decoded.store.dailyCompleted['2026-12-25']), 'Daily check-in lost after roundtrip');
}

// Legacy save migration check (rowNotes -> rightNotes, colNotes -> bottomNotes, coloring -> cellColor + candColor)
const legacySession = {
  ...createFreshSession(pClassic),
  rowNotes: ['17', '', '', '45-12', '', '', '', '', ''],
  colNotes: ['', '4+7', '', '', '', '', '', '', ''],
} as Record<string, unknown>;
delete legacySession.topNotes;
delete legacySession.bottomNotes;
delete legacySession.leftNotes;
delete legacySession.rightNotes;
delete legacySession.jointNotes;
const legacyRawPayload = {
  app: 'omni-sudoku',
  schemaVersion: 1,
  appVersion: 'v0.1.0',
  preferences: {
    theme: 'paper',
    toolPanels: { input: true, coloring: true, scratchpad: true },
  },
  sessions: { classic: legacySession },
  dailySession: null,
  records: [],
  dailyCompleted: {},
};
const legacyRes = parseSaveJson(JSON.stringify(legacyRawPayload));
assert(legacyRes.ok, `Legacy migration parse failed: ${legacyRes.ok ? '' : legacyRes.error}`);
if (legacyRes.ok) {
  const migSess = legacyRes.store.sessions.classic;
  assert(legacyRes.store.preferences.showRulers === false, 'Migrated legacy save showRulers should default false');
  assert(
    legacyRes.store.preferences.toolPanels.cellColor === true,
    'Legacy coloring panel should migrate to cellColor'
  );
  assert(
    migSess?.rightNotes[0] === '17' &&
      migSess?.rightNotes[3] === '45-12' &&
      migSess?.bottomNotes[1] === '4+7' &&
      migSess?.topNotes.length === 9 &&
      migSess?.leftNotes.length === 9 &&
      migSess?.topNotes[0] === '' &&
      migSess?.leftNotes[0] === '' &&
      Object.keys(migSess?.jointNotes ?? {}).length === 0,
    'Legacy rowNotes/colNotes migration to 4-side notes & empty jointNotes failed'
  );
}

// Tamper check on OMNI1:
const tamperedCode = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');
const tamperedRes = parseSaveCode(tamperedCode);
assert(!tamperedRes.ok, 'Tampered OMNI1: code MUST be rejected');

// Cross-game check on OMNI1:
const crossRes = parseSaveCode('CHESS1:12345678:eyJhcHAiOiJjaGVzcyJ9');
assert(!crossRes.ok, 'Cross-game code MUST be rejected');

// JSON export/import + tamper check
const jsonText = exportSaveJson(store);
const jsonOk = parseSaveJson(jsonText);
assert(jsonOk.ok, `JSON save import failed: ${jsonOk.ok ? '' : jsonOk.error}`);
const tamperedJson = jsonText.replace('"bamboo"', '"night"');
const jsonTamperRes = parseSaveJson(tamperedJson);
assert(!jsonTamperRes.ok, 'Tampered JSON save MUST be rejected');
const foreignJsonRes = parseSaveJson(JSON.stringify({ app: 'other-game', schemaVersion: 1 }));
assert(!foreignJsonRes.ok, 'Foreign game JSON MUST be rejected');

// Verify 4-layer non-destructive erase (values -> active mode -> notes -> colors/marks)
const eraseTestSess = createFreshSession(pClassic);
const eCell = eraseTestSess.values.indexOf(0);
eraseTestSess.values[eCell] = 5;
eraseTestSess.centerNotes[eCell] = (1 << 2) | (1 << 5);
eraseTestSess.cornerNotes[eCell] = 1 << 9;
applyMultiColorToCells(eraseTestSess, [eCell], 3, true);
applyMultiColorToCells(eraseTestSess, [eCell], 6, true);
eraseTestSess.cellMarks[eCell] = { symbol: 'star', color: 'amber' };

const er1 = applyLayeredErase(eraseTestSess, [eCell], 'center');
assert(
  er1.layer === 'value' && eraseTestSess.values[eCell] === 0 && eraseTestSess.colorMasks[eCell] === ((1 << 2) | (1 << 5)),
  'Layer 1 erase must clear ONLY value and keep multi-color intact'
);
const er2 = applyLayeredErase(eraseTestSess, [eCell], 'center');
assert(
  er2.layer === 'mode' && eraseTestSess.centerNotes[eCell] === 0 && eraseTestSess.cornerNotes[eCell] === (1 << 9) && eraseTestSess.colorMasks[eCell] !== 0,
  'Layer 2 erase in center mode must clear ONLY centerNotes and keep cornerNotes & color intact'
);
const er3 = applyLayeredErase(eraseTestSess, [eCell], 'center');
assert(
  er3.layer === 'notes' && eraseTestSess.cornerNotes[eCell] === 0 && eraseTestSess.colorMasks[eCell] !== 0,
  'Layer 3 erase must clear remaining pencil notes while STILL keeping color intact'
);
const er4 = applyLayeredErase(eraseTestSess, [eCell], 'center');
assert(
  er4.layer === 'visual' && eraseTestSess.colorMasks[eCell] === 0 && !eraseTestSess.cellMarks[eCell],
  'Layer 4 erase must clear colors and quick marks'
);
console.log('  [PASS] OMNI1: & JSON roundtrip, multi-color split, 4-layer erase, tamper & cross-game rejection all verified');

console.log('\n=== 4. Zero Native Dialog / HTML title Attribute Audit ===');
function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walkFiles(full));
    else if (/\.(ts|html|css)$/.test(name)) out.push(full);
  }
  return out;
}
const rootDir = process.cwd();
const filesToScan = [join(rootDir, 'index.html'), ...walkFiles(join(rootDir, 'src'))];
for (const file of filesToScan) {
  const content = readFileSync(file, 'utf8');
  assert(!/\b(alert|confirm|prompt)\s*\(/.test(content), `Forbidden native dialog call in ${file}`);
  assert(!/\btitle\s*=\s*["']/.test(content), `Forbidden HTML title attribute in ${file}`);
  assert(!/<select\b/i.test(content), `Forbidden native <select> element in ${file}`);
}
const appSource = readFileSync(join(rootDir, 'src/ui/app.ts'), 'utf8');
assert(
  !/centerNotes\[p\]\s*&=/.test(appSource) && !/cornerNotes\[p\]\s*&=/.test(appSource),
  'app.ts MUST NEVER auto-delete peer candidates when placing a digit'
);
const forbiddenRuleUiWords = /(悬浮|画布缩放|物理键盘|工作台|拆分速查|自动高亮|坐标标尺|四边手记)/;
for (const v of VARIANTS) {
  assert(
    v.recommendedTools.length >= 2 && v.recommendedNoteTip.length >= 6,
    `${v.id}: missing recommendedTools or recommendedNoteTip`
  );
  assert(
    !forbiddenRuleUiWords.test(v.ruleSummary) && !forbiddenRuleUiWords.test(v.ruleDetail),
    `${v.id}: variant rule text must NOT contain UI/system jargon`
  );
}
const ruleSheetSource = readFileSync(join(rootDir, 'src/ui/ruleSheet.ts'), 'utf8');
assert(
  !forbiddenRuleUiWords.test(ruleSheetSource),
  'ruleSheet.ts must contain 100% pure gameplay rules with ZERO UI/system talk'
);
console.log(`  [PASS] Scanned ${filesToScan.length} source files: 0 native dialogs/title/select, pure gameplay rules & ${VARIANTS.length} recommendedTools verified`);

console.log(`\n========================================`);
console.log(`TOTAL ASSERTIONS: ${passed} passed, ${failed} failed`);
console.log(`========================================`);

if (failed > 0) {
  process.exit(1);
}
