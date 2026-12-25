export interface KillerComboItem {
  digits: number[];
  key: string;
  /** Whether this combo is compatible with digits already placed in the cage */
  compatible: boolean;
}

const comboCache = new Map<string, number[][]>();

/**
 * Compute all strictly increasing combinations of `count` distinct digits from 1..maxDigit summing to `targetSum`.
 */
export function getKillerCombinations(
  count: number,
  targetSum: number,
  maxDigit: number = 9
): number[][] {
  const cacheKey = `${count}:${targetSum}:${maxDigit}`;
  const cached = comboCache.get(cacheKey);
  if (cached) return cached;

  const result: number[][] = [];
  const current: number[] = [];

  function dfs(start: number, leftCount: number, leftSum: number): void {
    if (leftCount === 0) {
      if (leftSum === 0) {
        result.push([...current]);
      }
      return;
    }
    if (start > maxDigit) return;
    // Lower bound: sum of smallest `leftCount` digits starting at `start`
    const minPossible = (leftCount * (2 * start + leftCount - 1)) / 2;
    if (leftSum < minPossible) return;
    // Upper bound: sum of largest `leftCount` digits ending at `maxDigit`
    const maxPossible = (leftCount * (2 * maxDigit - leftCount + 1)) / 2;
    if (leftSum > maxPossible) return;

    for (let d = start; d <= maxDigit - leftCount + 1; d++) {
      if (d > leftSum) break;
      current.push(d);
      dfs(d + 1, leftCount - 1, leftSum - d);
      current.pop();
    }
  }

  dfs(1, count, targetSum);
  comboCache.set(cacheKey, result);
  return result;
}

export function getKillerComboListForCage(
  cageSize: number,
  targetSum: number,
  filledDigits: number[],
  maxDigit: number = 9
): KillerComboItem[] {
  const all = getKillerCombinations(cageSize, targetSum, maxDigit);
  // Check duplicates in filledDigits
  const filledSet = new Set<number>();
  let hasDup = false;
  for (const d of filledDigits) {
    if (d > 0) {
      if (filledSet.has(d)) hasDup = true;
      filledSet.add(d);
    }
  }

  return all.map((digits) => {
    let compatible = !hasDup;
    if (compatible) {
      for (const fd of filledSet) {
        if (!digits.includes(fd)) {
          compatible = false;
          break;
        }
      }
    }
    return {
      digits,
      key: digits.join('+'),
      compatible,
    };
  });
}
