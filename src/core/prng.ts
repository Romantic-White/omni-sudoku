export interface Rng {
  next(): number;
  int(min: number, maxExclusive: number): number;
  shuffle<T>(arr: T[]): T[];
  pick<T>(arr: readonly T[]): T;
}

export function hashStringFNV1a(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function createRng(seedInput?: number | string): Rng {
  let state: number;
  if (typeof seedInput === 'string') {
    state = hashStringFNV1a(seedInput) || 0x9e3779b9;
  } else if (typeof seedInput === 'number') {
    state = (seedInput >>> 0) || 0x9e3779b9;
  } else {
    state = ((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0) || 0x9e3779b9;
  }

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (min: number, maxExclusive: number): number => {
    return min + Math.floor(next() * (maxExclusive - min));
  };

  const shuffle = <T>(arr: T[]): T[] => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = int(0, i + 1);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  };

  const pick = <T>(arr: readonly T[]): T => {
    return arr[int(0, arr.length)];
  };

  return { next, int, shuffle, pick };
}
