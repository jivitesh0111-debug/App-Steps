import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getSuggestionsForCategory,
  getSuggestionByIndex,
  CATEGORY_SUGGESTIONS,
} from './project-suggestions.ts';
import type { ProjectCategory } from '../types/database.types.ts';

describe('Project Suggestions - Category Mapping', () => {
  const allCategories: ProjectCategory[] = [
    'software',
    'open_source',
    'learning',
    'design',
    'other',
  ];

  it('provides 3-4 actionable suggestions for every supported category', () => {
    for (const cat of allCategories) {
      const suggestions = getSuggestionsForCategory(cat);
      assert.ok(
        suggestions.length >= 3 && suggestions.length <= 5,
        `Category ${cat} should have between 3 and 5 suggestions, got ${suggestions.length}`
      );

      for (const s of suggestions) {
        assert.ok(s.id, `Suggestion in ${cat} must have an id`);
        assert.ok(s.problem.length >= 10, `Problem in ${cat} must be descriptive`);
        assert.ok(s.solution.length >= 20, `Solution in ${cat} must be actionable`);
        assert.ok(s.actionableStep.length >= 10, `Actionable step in ${cat} must be non-empty`);
      }
    }
  });

  it('safely falls back to "other" category suggestions for unknown categories', () => {
    // @ts-expect-error testing fallback for invalid runtime category
    const fallback = getSuggestionsForCategory('unknown_xyz');
    assert.deepStrictEqual(fallback, CATEGORY_SUGGESTIONS.other);
  });

  it('contextualizes "other" category suggestions with custom label', () => {
    const custom = getSuggestionsForCategory('other', 'Game Development');
    const first = custom[0];
    assert.ok(
      first.problem.includes('Game Development'),
      'Should contextualize the problem with custom category label'
    );
  });

  it('safely cycles suggestions using getSuggestionByIndex with wrap-around', () => {
    const suggestions = getSuggestionsForCategory('software');
    const count = suggestions.length;

    assert.strictEqual(getSuggestionByIndex('software', 0).id, suggestions[0].id);
    assert.strictEqual(getSuggestionByIndex('software', count).id, suggestions[0].id);
    assert.strictEqual(getSuggestionByIndex('software', count + 1).id, suggestions[1].id);
  });
});
