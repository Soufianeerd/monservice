import { describe, expect, it } from 'vitest';
import { groupLinesBySection, linesOutsideSections } from '@/lib/billing/section-lines';

const sections = [{ id: 's1' }, { id: 's2' }];
const line = (description: string, sectionId?: string | null) => ({ description, sectionId });

describe('lignes de devis par lot', () => {
  it('range chaque ligne dans son lot sans groupe superflu', () => {
    const groups = groupLinesBySection(sections, [line('a', 's1'), line('b', 's2'), line('c', 's1')]);
    expect(groups.map((g) => [g.key, g.lines.map((l) => l.description)])).toEqual([['s1', ['a', 'c']], ['s2', ['b']]]);
  });

  it('ne fait jamais disparaître une ligne sans lot ou au lot inconnu', () => {
    const lines = [line('a', 's1'), line('sans lot', null), line('indéfini'), line('orpheline', 'supprimé')];
    const groups = groupLinesBySection(sections, lines);
    expect(groups.at(-1)?.section).toBeNull();
    expect(groups.at(-1)?.lines).toHaveLength(3);
    expect(groups.flatMap((g) => g.lines)).toHaveLength(lines.length);
    expect(linesOutsideSections(sections, lines)).toHaveLength(3);
  });
});
