import { buildCampaignLevel } from './CampaignLevel';
import type { LevelDef } from './Types';

let cache: LevelDef[] | null = null;

export function setLevels(levels: LevelDef[]): void {
  cache = levels;
}

export function getLevels(): LevelDef[] {
  if (!cache) throw new Error('Levels not loaded');
  return cache;
}

/** 精调静态关数量（程序关从 curated+1 起） */
export function getCuratedCount(): number {
  return getLevels().length;
}

export function getLevel(id: number): LevelDef {
  if (!Number.isInteger(id) || id < 1) throw new Error(`Level ${id} not found`);
  const curated = getLevels();
  if (id <= curated.length) {
    const lvl = curated.find((l) => l.id === id);
    if (!lvl) throw new Error(`Level ${id} not found`);
    return lvl;
  }
  return buildCampaignLevel(id);
}

export function validateLevels(levels: LevelDef[]): string[] {
  const errors: string[] = [];
  if (levels.length < 25) errors.push(`expected at least 25 curated levels, got ${levels.length}`);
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
