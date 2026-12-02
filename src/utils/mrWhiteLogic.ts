import { MR_WHITE_WORD_PAIRS, WordCategory, WordPair } from '../data/mrWhiteWords';

export type PlayerRole = 'civilian' | 'undercover' | 'mr_white';

export type RoleConfigMode = 'one_white' | 'white_and_undercover' | 'two_whites';

export interface Player {
  id: string;
  name: string;
  isBot: boolean;
  role: PlayerRole;
  word: string | null; // null for Mr. White
  wordIcon: string | null; // null for Mr. White
  isAlive: boolean;
}

export type WinnerFaction = 'civilians' | 'mr_white' | 'undercover' | 'infiltrators';

export const BOT_NAMES = [
  'ALPHA',
  'NOVA',
  'VEX',
  'ECHO',
  'CIPHER',
  'ORION',
  'LYRA',
  'KAI',
  'ZED',
  'FLUX',
  'APEX',
];

function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    let val = 0;
    do {
      crypto.getRandomValues(buf);
      val = buf[0];
    } while (val >= limit);
    return val % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const STORAGE_KEY_USED_PAIRS = 'mr_white_used_pairs_v2';

function loadUsedPairIds(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(STORAGE_KEY_USED_PAIRS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((id): id is string => typeof id === 'string');
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function saveUsedPairIds(ids: string[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY_USED_PAIRS, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

export function pickWordPair(category: WordCategory, externalUsedIds: string[] = []): WordPair {
  const pool =
    category === 'ALL'
      ? MR_WHITE_WORD_PAIRS
      : MR_WHITE_WORD_PAIRS.filter((p) => p.category === category);

  const storedUsed = loadUsedPairIds();
  const combinedSet = new Set<string>([...storedUsed, ...externalUsedIds]);

  let unused = pool.filter((p) => !combinedSet.has(p.id));
  let updatedStored = [...storedUsed];

  if (unused.length === 0) {
    // All words in this category/pool have been played — reset this pool's history
    // while keeping the very last played word excluded so it never repeats back-to-back.
    const poolIds = new Set(pool.map((p) => p.id));
    const lastPlayedInPool =
      [...storedUsed].reverse().find((id) => poolIds.has(id)) ??
      [...externalUsedIds].reverse().find((id) => poolIds.has(id)) ??
      null;

    updatedStored = storedUsed.filter((id) => !poolIds.has(id));
    if (lastPlayedInPool && pool.length > 1) {
      updatedStored.push(lastPlayedInPool);
      unused = pool.filter((p) => p.id !== lastPlayedInPool);
    } else {
      unused = [...pool];
    }
  }

  // Shuffle unused candidates with crypto RNG and pick a random entry
  const shuffledCandidates = shuffleArray(unused);
  const chosen = shuffledCandidates[randomInt(shuffledCandidates.length)];

  // Persist chosen pair ID so future games/reloads/rooms always draw a fresh random word
  const nextStored = [...updatedStored.filter((id) => id !== chosen.id), chosen.id];
  saveUsedPairIds(nextStored);

  // Randomly swap civilian/undercover 50% of the time so returning players can't memorize which word is which
  if (randomInt(2) === 1) {
    return {
      ...chosen,
      civilian: chosen.undercover,
      undercover: chosen.civilian,
      civilianIcon: chosen.undercoverIcon,
      undercoverIcon: chosen.civilianIcon,
      civilianClues: chosen.undercoverClues,
      undercoverClues: chosen.civilianClues,
    };
  }
  return chosen;
}

export function getRoleCounts(totalPlayers: number, roleMode: RoleConfigMode) {
  let mrWhiteCount = 1;
  let undercoverCount = 0;

  if (roleMode === 'two_whites' && totalPlayers > 6) {
    mrWhiteCount = 2;
    undercoverCount = 0;
  } else if (roleMode === 'white_and_undercover' && totalPlayers >= 4) {
    mrWhiteCount = 1;
    undercoverCount = 1;
  }

  const civilianCount = Math.max(0, totalPlayers - mrWhiteCount - undercoverCount);
  return { civilianCount, mrWhiteCount, undercoverCount };
}

export function assignRoles(
  humanNames: string[],
  botCount: number,
  roleMode: RoleConfigMode,
  pair: WordPair
): Player[] {
  const timestamp = Date.now();
  const basePlayers: Omit<Player, 'role' | 'word' | 'wordIcon'>[] = [
    ...humanNames.map((name, idx) => ({
      id: `human_${idx}_${timestamp}`,
      name: name.trim().toUpperCase() || `PLAYER ${idx + 1}`,
      isBot: false,
      isAlive: true,
    })),
    ...Array.from({ length: botCount }, (_, idx) => ({
      id: `bot_${idx}_${timestamp}`,
      name: BOT_NAMES[idx % BOT_NAMES.length],
      isBot: true,
      isAlive: true,
    })),
  ];

  const { mrWhiteCount, undercoverCount } = getRoleCounts(basePlayers.length, roleMode);

  // Build role deck and randomly assign Mr. White & Undercover across all players
  const roles: PlayerRole[] = [];
  for (let i = 0; i < mrWhiteCount; i++) roles.push('mr_white');
  for (let i = 0; i < undercoverCount; i++) roles.push('undercover');
  while (roles.length < basePlayers.length) {
    roles.push('civilian');
  }

  const shuffledRoles = shuffleArray(roles);

  return basePlayers.map((p, idx) => {
    const role = shuffledRoles[idx];
    const word =
      role === 'mr_white'
        ? null
        : role === 'undercover'
          ? pair.undercover
          : pair.civilian;
    const wordIcon =
      role === 'mr_white'
        ? null
        : role === 'undercover'
          ? pair.undercoverIcon
          : pair.civilianIcon;
    return { ...p, role, word, wordIcon };
  });
}

export function pickFirstSpeaker(players: Player[], round: number): string | null {
  const alive = players.filter((p) => p.isAlive);
  if (alive.length === 0) return null;

  // In Round 1, Mr. White never speaks first so they can hear at least one clue
  const eligible =
    round === 1 ? alive.filter((p) => p.role !== 'mr_white') : alive;
  const pool = eligible.length > 0 ? eligible : alive;
  return pool[randomInt(pool.length)].id;
}

const FALLBACK_BLUFFS = [
  'Familiar',
  'Classic',
  'Everyday',
  'Distinct',
  'Popular',
  'Memorable',
  'Subtle',
  'Common',
];

export function pickBotClue(
  bot: Player,
  pair: WordPair,
  usedClues: string[]
): string {
  const normalizedUsed = new Set(usedClues.map((c) => c.toLowerCase()));
  let sourcePool: string[];

  if (bot.role === 'civilian') {
    sourcePool = pair.civilianClues;
  } else if (bot.role === 'undercover') {
    sourcePool = pair.undercoverClues;
  } else {
    // Mr. White bluffs using category-broad bridge clues
    sourcePool = [...pair.bluffClues, ...FALLBACK_BLUFFS];
  }

  const available = sourcePool.filter((c) => !normalizedUsed.has(c.toLowerCase()));
  const pool = available.length > 0 ? available : FALLBACK_BLUFFS;
  return pool[randomInt(pool.length)];
}

export function generateCpuRoundClues(
  players: Player[],
  pair: WordPair,
  existingUsedClues: string[]
): { clueMap: Record<string, string>; allUsed: string[] } {
  const used = [...existingUsedClues];
  const clueMap: Record<string, string> = {};

  for (const player of players) {
    if (player.isBot && player.isAlive) {
      const clue = pickBotClue(player, pair, used);
      clueMap[player.id] = clue;
      used.push(clue);
    }
  }

  return { clueMap, allUsed: used };
}

export function normalizeWord(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]/g, '');
}

export function isMrWhiteGuessCorrect(guess: string, secretWord: string): boolean {
  const normGuess = normalizeWord(guess);
  const normSecret = normalizeWord(secretWord);
  if (!normGuess || !normSecret) return false;
  if (normGuess === normSecret) return true;
  // Forgive simple plural 's' difference (e.g. "apples" vs "apple")
  if (normGuess + 's' === normSecret || normSecret + 's' === normGuess) return true;
  return false;
}

export function pickBotMrWhiteGuess(pair: WordPair, round: number): string {
  const accuracy = Math.min(0.6, 0.18 + (round - 1) * 0.2);
  if (Math.random() < accuracy) {
    return pair.civilian;
  }

  const sameCategoryWords = MR_WHITE_WORD_PAIRS.filter(
    (p) =>
      p.category === pair.category &&
      p.civilian.toLowerCase() !== pair.civilian.toLowerCase()
  ).flatMap((p) => [p.civilian, p.undercover]);

  const decoys = [pair.undercover, ...sameCategoryWords].filter(
    (w) => normalizeWord(w) !== normalizeWord(pair.civilian)
  );

  if (decoys.length === 0) return pair.undercover;
  if (Math.random() < 0.45) return pair.undercover;
  return decoys[randomInt(decoys.length)];
}

export function checkWinCondition(players: Player[]): {
  winner: WinnerFaction;
  reason: string;
} | null {
  const alive = players.filter((p) => p.isAlive);
  const mrWhiteAliveCount = alive.filter((p) => p.role === 'mr_white').length;
  const undercoverAliveCount = alive.filter((p) => p.role === 'undercover').length;
  const civilianAliveCount = alive.filter((p) => p.role === 'civilian').length;

  if (mrWhiteAliveCount === 0 && undercoverAliveCount === 0) {
    return {
      winner: 'civilians',
      reason: 'All infiltrators have been eliminated.',
    };
  }

  if (civilianAliveCount === 0 || alive.length <= 2) {
    if (mrWhiteAliveCount > 0 && undercoverAliveCount > 0) {
      return {
        winner: 'infiltrators',
        reason: 'Mr. White and Undercover outlasted the Civilians.',
      };
    }
    if (mrWhiteAliveCount > 0) {
      return {
        winner: 'mr_white',
        reason:
          mrWhiteAliveCount > 1
            ? 'Both Mr. Whites outlasted the Civilians.'
            : 'Mr. White survived to the final two.',
      };
    }
    if (undercoverAliveCount > 0) {
      return {
        winner: 'undercover',
        reason: 'Undercover survived to the final two.',
      };
    }
  }

  return null;
}
