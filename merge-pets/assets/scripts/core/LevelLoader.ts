import type { LevelDef } from './Types';

let cache: LevelDef[] | null = null;

export function setLevels(levels: LevelDef[]): void {
  cache = levels;
}

export function getLevels(): LevelDef[] {
  if (!cache) throw new Error('Levels not loaded');
  return cache;
}

export function getLevel(id: number): LevelDef {
  const lvl = getLevels().find((l) => l.id === id);
  if (!lvl) throw new Error(`Level ${id} not found`);
  return lvl;
}

export function validateLevels(levels: LevelDef[]): string[] {
  const errors: string[] = [];
  if (levels.length !== 25) errors.push(`expected 25 levels, got ${levels.length}`);
  for (let i = 0; i < levels.length; i++) {
    const l = levels[i];
    if (l.id !== i + 1) errors.push(`level index ${i} id=${l.id}`);
    if (!l.board || l.board.length !== 6 || l.board.some((r) => r.length !== 6)) {
      errors.push(`level ${l.id} board not 6x6`);
    }
    if (l.maxRevives < 1 || l.maxRevives > 2) errors.push(`level ${l.id} maxRevives`);
    if (!l.goals?.length) errors.push(`level ${l.id} no goals`);
  }
  return errors;
}
