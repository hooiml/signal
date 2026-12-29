import packs from './packs.json';
import cases from './news-cases.json';
import challenges from './news-challenges.json';

export type GameProgress = {
    index: number;
    solved: boolean;
    missed: number[];
    pick?: number;
    hint?: boolean;
    checked?: boolean;
    best?: number;
    turn?: number;
    pitch?: number;
    decisions?: number[];
};

export const progressKey = 'signal-learn-games-v1';
export const emptyRound = (): GameProgress => ({ index: 0, solved: false, missed: [], turn: 0 });
export const deskIds = ['morning', 'score', 'research'] as const;
export const gameSizes = new Map<string, number>([
    ['bakery', 6], ...deskIds.map(id => [id, 6] as const), ['committee', 6],
    ...packs.map(({ id }) => [id, 4] as const),
    ...cases.map(item => [item.id, item.questions.length] as const),
    ...challenges.map(item => [item.id, item.sources.length] as const),
]);
export type GameBook = { last?: string; rounds: Record<string, GameProgress> };

function between(value: unknown, max: number): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
}

function decodeRound(id: string, raw: unknown): GameProgress | undefined {
    const length = gameSizes.get(id);
    if (!length || !raw || typeof raw !== 'object') return;
    const { index, solved, missed, pick, best, turn, hint, checked, pitch } = raw as Partial<GameProgress>;
    if (!between(index, length) || typeof solved !== 'boolean' || (solved && index === length)) return;
    const lastMiss = id === 'bakery' ? length - 1 : Math.min(index, length - 1);
    if (!Array.isArray(missed) || missed.length > length || missed.some(i => !between(i, lastMiss))) return;
    if (pick !== undefined && !between(pick, id === 'bakery' && index < 4 ? 63 : 2)) return;
    const challenge = challenges.some(item => item.id === id);
    if (solved && !challenge && (pick === undefined || (id === 'bakery' && index < 4
        && [1, 4, 16].some(unit => Math.floor(pick / unit) % 4 === 0)))) return;
    if (index === length && best === undefined) return;
    if (best !== undefined && !between(best, length)) return;
    const { decisions } = raw as Partial<GameProgress>;
    const replay = cases.find(item => item.id === id);
    if (replay && (index || solved)) {
        if (!Array.isArray(decisions) || decisions.length !== index + Number(solved)
            || !decisions.every(value => between(value, 2)) || (solved && decisions[index] !== pick)) return;
        const errors = decisions.flatMap((value, i) => value === replay.questions[i].answer ? [] : [i]);
        if (errors.length !== missed.length || errors.some((error, i) => missed[i] !== error)) return;
    }
    if (id === 'news-question' && solved && pick === undefined) return;
    if (id === 'committee' && (pitch !== undefined || index > 0 || solved) && (!between(pitch, 2) || !Array.isArray(decisions)
        || decisions.length !== 3 || !decisions.every(value => between(value, 2)))) return;
    return { index, solved, missed: [...new Set(missed)], pick, best, turn: between(turn, 2) ? turn : 0,
        decisions: (id === 'committee' && pitch !== undefined) || (replay && (index || solved)) ? decisions : undefined,
        checked: checked === true, hint: hint === true, pitch: between(pitch, 2) ? pitch : undefined };
}

export function parseGameBook(raw: string | null): GameBook {
    const book: GameBook = { rounds: {} };
    if (!raw || raw.length > 64000) return book;
    try {
        const data = JSON.parse(raw);
        if (data?.version !== 1 || !data.rounds || typeof data.rounds !== 'object') return book;
        for (const id of gameSizes.keys()) {
            const entry = decodeRound(id, data.rounds[id]);
            if (entry) book.rounds[id] = entry;
        }
        if (gameSizes.has(data.last) && book.rounds[data.last]) book.last = data.last;
    } catch { /* Ignore unreadable local data. */ }
    return book;
}

export function updateGame(book: GameBook, id: string, next: GameProgress, restart = false): GameBook {
    const old = book.rounds[id];
    const length = gameSizes.get(id);
    if (!length) return book;
    const best = next.index === length ? Math.max(old?.best ?? 0, length - next.missed.length) : old?.best;
    const turn = ((old?.turn ?? 0) + (restart ? 1 : 0)) % 3;
    return { last: id, rounds: { ...book.rounds, [id]: { ...next, best, turn } } };
}
