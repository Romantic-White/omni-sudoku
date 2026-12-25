import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DIFFICULTIES, VARIANTS } from '../src/core/variants.ts';
import { generatePuzzle } from '../src/core/generator.ts';
import {
  compileContext,
  countSolutions,
  getLegalMask,
  validateCompletedBoard,
} from '../src/core/solver.ts';
import { findTeachingHint } from '../src/core/hintEngine.ts';
import { getKillerCombinations } from '../src/core/killerCombos.ts';
import {
  addCompletionRecord,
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

console.log('=== 1. 12 Variants x 4 Difficulties (48 Combinations) Verification ===');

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

    // 3. Givens subset of solution
    let givenCount = 0;
    let mismatch = false;
    for (let i = 0; i < puzzle.givens.length; i++) {
      if (puzzle.givens[i] !== 0) {
        givenCount++;
        if (puzzle.givens[i] !== puzzle.solution[i]) mismatch = true;
      }
    }
    assert(!mismatch, `${tag}: given does not match solution`);
    assert(givenCount < puzzle.size * puzzle.size, `${tag}: no empty cells carved`);

    // 4. Unique solution check
    const solCount = countSolutions(puzzle.givens, puzzle.variant, puzzle.size, puzzle.constraints, 2, 200000);
    assert(solCount === 1, `${tag}: expected 1 unique solution, got ${solCount}`);

    // 5. Variant-specific structural checks
    if (v.id === 'killer') {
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
    } else if (v.id === 'thermo') {
      assert((puzzle.constraints.thermos?.length ?? 0) >= 4, `${tag}: too few thermos`);
    } else if (v.id === 'arrow') {
      assert((puzzle.constraints.arrows?.length ?? 0) >= 4, `${tag}: too few arrows`);
    } else if (v.id === 'greater') {
      assert((puzzle.constraints.greaterSigns?.length ?? 0) >= 20, `${tag}: too few greater signs`);
    }

    // 6. Auto-candidate legality check: every empty cell's legal mask MUST include solution[i]
    const ctx = compileContext(puzzle.variant, puzzle.size, puzzle.constraints);
    let candOk = true;
    for (let i = 0; i < ctx.cellCount; i++) {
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
  `\n48-combo timing summary: avg=${(totalGenMs / comboCount).toFixed(1)}ms, max=${maxGenMs.toFixed(1)}ms (limit < 150ms)\n`
);

console.log('=== 2. Killer Sum Partition Helper Check ===');
const c3_7 = getKillerCombinations(3, 7);
assert(c3_7.length === 1 && c3_7[0].join('+') === '1+2+4', `3 cells sum 7 expected [1+2+4], got ${JSON.stringify(c3_7)}`);
const c2_17 = getKillerCombinations(2, 17);
assert(c2_17.length === 1 && c2_17[0].join('+') === '8+9', `2 cells sum 17 expected [8+9], got ${JSON.stringify(c2_17)}`);
console.log('  [PASS] Killer combinations exact match (3=7 -> 1+2+4, 2=17 -> 8+9)');

console.log('\n=== 3. Save / Transfer (OMNI1: + JSON + Tamper + Cross-Game) Check ===');
const store = createEmptyStore();
store.preferences.theme = 'bamboo';
store.preferences.largeFont = true;
store.preferences.errorCheckMode = 'off';
const pClassic = generatePuzzle('classic', 'beginner', { seed: 'save-test-classic' });
const pKiller = generatePuzzle('killer', 'expert', { seed: 'save-test-killer' });
const sClassic = createFreshSession(pClassic);
const firstEmpty = sClassic.values.indexOf(0);
sClassic.values[firstEmpty] = pClassic.solution[firstEmpty];
sClassic.colors[firstEmpty] = 3;
sClassic.scratchpad.rows[3] = { digitsMask: (1 << 3) | (1 << 6) | (1 << 8), memo: 'B4+E4=11' };
sClassic.scratchpad.cols[1] = { digitsMask: (1 << 2) | (1 << 7), memo: 'colB check' };
store.sessions.classic = sClassic;
store.sessions.killer = createFreshSession(pKiller);
addCompletionRecord(store, {
  id: 'rec-1',
  variant: 'classic',
  difficulty: 'beginner',
  elapsedSeconds: 125,
  mistakes: 0,
  hintsUsed: 0,
  errorCheckMode: 'off',
  completedAt: Date.now(),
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
  assert(decoded.store.sessions.classic?.colors[firstEmpty] === 3, 'Color tint lost after roundtrip');
  assert(
    decoded.store.sessions.classic?.scratchpad.rows[3].digitsMask === ((1 << 3) | (1 << 6) | (1 << 8)),
    'Row scratchpad digitsMask lost after roundtrip'
  );
  assert(
    decoded.store.sessions.classic?.scratchpad.rows[3].memo === 'B4+E4=11',
    'Row scratchpad memo lost after roundtrip'
  );
  assert(
    decoded.store.sessions.classic?.scratchpad.cols[1].digitsMask === ((1 << 2) | (1 << 7)),
    'Col scratchpad digitsMask lost after roundtrip'
  );
  assert(Boolean(decoded.store.sessions.killer), 'Independent killer session lost after roundtrip');
  assert(getTopRecords(decoded.store, 'classic', 'beginner', 50).length === 1, 'Top record lost after roundtrip');
  assert(Boolean(decoded.store.dailyCompleted['2026-12-25']), 'Daily check-in lost after roundtrip');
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
console.log('  [PASS] OMNI1: & JSON roundtrip, tamper rejection, cross-game rejection all verified');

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
console.log(`  [PASS] Scanned ${filesToScan.length} source files: 0 native alert/confirm/prompt/title/<select>`);

console.log(`\n========================================`);
console.log(`TOTAL ASSERTIONS: ${passed} passed, ${failed} failed`);
console.log(`========================================`);

if (failed > 0) {
  process.exit(1);
}
