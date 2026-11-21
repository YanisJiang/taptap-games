import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets/resources');

describe('Kenney assets on disk', () => {
  it('has 8 pet pngs and key audio', () => {
    for (let i = 1; i <= 8; i++) {
      assert.ok(fs.existsSync(path.join(root, `textures/pets/lv${i}.png`)), `lv${i}.png`);
    }
    for (const f of ['audio/ui/click1.ogg', 'audio/sfx/merge.ogg', 'audio/sfx/win.ogg']) {
      assert.ok(fs.existsSync(path.join(root, f)), f);
    }
  });
});
