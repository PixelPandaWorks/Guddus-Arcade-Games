export const MIN_SANTA_PLAYERS = 3;
export const MAX_SANTA_PLAYERS = 20;

export interface ExclusionPair {
  a: string;
  b: string;
}

export interface FeasibilityResult {
  possible: boolean;
  reason?: string;
}

function cryptoRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = cryptoRandomInt(i + 1);
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

export function hasExclusion(exclusions: ExclusionPair[], idA: string, idB: string): boolean {
  return exclusions.some(
    (pair) => (pair.a === idA && pair.b === idB) || (pair.a === idB && pair.b === idA)
  );
}

export function addExclusionPair(
  exclusions: ExclusionPair[],
  idA: string,
  idB: string
): ExclusionPair[] {
  if (!idA || !idB || idA === idB) return exclusions;
  if (hasExclusion(exclusions, idA, idB)) return exclusions;
  return [...exclusions, { a: idA, b: idB }];
}

export function removeExclusionPair(
  exclusions: ExclusionPair[],
  idA: string,
  idB: string
): ExclusionPair[] {
  return exclusions.filter(
    (pair) => !((pair.a === idA && pair.b === idB) || (pair.a === idB && pair.b === idA))
  );
}

export function pruneExclusions(
  exclusions: ExclusionPair[],
  validIds: string[]
): ExclusionPair[] {
  const validSet = new Set(validIds);
  return exclusions.filter(
    (pair) => pair.a !== pair.b && validSet.has(pair.a) && validSet.has(pair.b)
  );
}

/**
 * Randomized backtracking solver with Most-Constrained-Variable (MCV) ordering.
 * Produces a valid bijection where no participant draws themselves and no
 * bidirectional exclusion pair is violated, or returns null if impossible.
 */
export function solveSecretSantaDraw(
  playerIds: string[],
  exclusions: ExclusionPair[]
): Record<string, string> | null {
  const uniqueIds = Array.from(new Set(playerIds));
  if (uniqueIds.length < MIN_SANTA_PLAYERS) return null;

  const allowedByGiver = new Map<string, string[]>();
  for (const giver of uniqueIds) {
    const candidates = uniqueIds.filter(
      (recipient) => recipient !== giver && !hasExclusion(exclusions, giver, recipient)
    );
    if (candidates.length === 0) return null;
    allowedByGiver.set(giver, shuffleInPlace(candidates));
  }

  // Sort givers by fewest available recipients first (with random tie-break)
  const givers = shuffleInPlace([...uniqueIds]).sort(
    (a, b) => (allowedByGiver.get(a)?.length ?? 0) - (allowedByGiver.get(b)?.length ?? 0)
  );

  const usedRecipients = new Set<string>();
  const assignment: Record<string, string> = {};
  let visitedNodes = 0;
  const maxNodes = 25000;

  const backtrack = (depth: number): boolean => {
    if (depth === givers.length) return true;
    visitedNodes++;
    if (visitedNodes > maxNodes) return false;

    // Pick remaining unassigned giver with minimum available unused recipients (dynamic MCV)
    let bestIdx = depth;
    let minAvail = Infinity;
    for (let i = depth; i < givers.length; i++) {
      const candidates = allowedByGiver.get(givers[i])!;
      let avail = 0;
      for (const c of candidates) {
        if (!usedRecipients.has(c)) avail++;
      }
      if (avail === 0) return false;
      if (avail < minAvail) {
        minAvail = avail;
        bestIdx = i;
        if (avail === 1) break;
      }
    }

    // Swap chosen giver into current depth slot
    if (bestIdx !== depth) {
      const tmp = givers[depth];
      givers[depth] = givers[bestIdx];
      givers[bestIdx] = tmp;
    }

    const giver = givers[depth];
    const candidates = allowedByGiver.get(giver)!;

    for (const recipient of candidates) {
      if (usedRecipients.has(recipient)) continue;
      usedRecipients.add(recipient);
      assignment[giver] = recipient;
      if (backtrack(depth + 1)) return true;
      usedRecipients.delete(recipient);
      delete assignment[giver];
    }

    // Restore swap on unwind
    if (bestIdx !== depth) {
      const tmp = givers[depth];
      givers[depth] = givers[bestIdx];
      givers[bestIdx] = tmp;
    }

    return false;
  };

  return backtrack(0) ? assignment : null;
}

export function checkSecretSantaFeasibility(
  playerIds: string[],
  exclusions: ExclusionPair[],
  nameLookup?: (id: string) => string
): FeasibilityResult {
  if (playerIds.length < MIN_SANTA_PLAYERS) {
    return {
      possible: false,
      reason: `Add at least ${MIN_SANTA_PLAYERS} participants to draw names.`,
    };
  }

  for (const id of playerIds) {
    const allowedCount = playerIds.filter(
      (other) => other !== id && !hasExclusion(exclusions, id, other)
    ).length;
    if (allowedCount === 0) {
      const label = nameLookup ? nameLookup(id) : 'A participant';
      return {
        possible: false,
        reason: `${label} is excluded from everyone else — remove an exclusion.`,
      };
    }
  }

  const solved = solveSecretSantaDraw(playerIds, exclusions);
  if (!solved) {
    return {
      possible: false,
      reason: 'No valid draw is possible with these exclusions — remove at least one pair.',
    };
  }

  return { possible: true };
}
