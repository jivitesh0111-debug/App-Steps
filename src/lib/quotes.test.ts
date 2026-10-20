import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getAdaptiveQuote, getRandomQuote, BUILDER_QUOTES } from './quotes.ts';

describe('Quotes - Adaptive Category-Aware Selection', () => {
  it('returns a software quote when all projects are software', () => {
    const projects = [{ category: 'software' }, { category: 'software' }];
    const quote = getAdaptiveQuote(projects);
    assert.strictEqual(quote.category, 'software');
  });

  it('returns a design quote when >60% of projects are design', () => {
    const projects = [
      { category: 'design' },
      { category: 'design' },
      { category: 'design' },
      { category: 'software' },
    ]; // 3/4 = 75% > 60%
    const quote = getAdaptiveQuote(projects);
    assert.strictEqual(quote.category, 'design');
  });

  it('returns an open_source quote when >60% of projects are open_source', () => {
    const projects = [
      { category: 'open_source' },
      { category: 'open_source' },
      { category: 'learning' },
    ]; // 2/3 = 66.7% > 60%
    const quote = getAdaptiveQuote(projects);
    assert.strictEqual(quote.category, 'open_source');
  });

  it('returns a learning quote when >60% of projects are learning', () => {
    const projects = [
      { category: 'learning' },
      { category: 'learning' },
      { category: 'learning' },
      { category: 'learning' },
      { category: 'design' },
    ]; // 4/5 = 80% > 60%
    const quote = getAdaptiveQuote(projects);
    assert.strictEqual(quote.category, 'learning');
  });

  it('returns a universal quote when categories are evenly split or <=60%', () => {
    const projects = [
      { category: 'software' },
      { category: 'design' },
    ]; // 50% <= 60%
    const quote = getAdaptiveQuote(projects);
    assert.strictEqual(quote.category, 'universal');
  });

  it('returns a universal quote when dominant category is "other"', () => {
    const projects = [
      { category: 'other' },
      { category: 'other' },
      { category: 'software' },
    ];
    const quote = getAdaptiveQuote(projects);
    assert.strictEqual(quote.category, 'universal');
  });

  it('returns a universal quote when projects list is empty', () => {
    const quote = getAdaptiveQuote([]);
    assert.strictEqual(quote.category, 'universal');
  });

  it('avoids immediately repeating previousQuoteText when alternatives exist', () => {
    const softwareQuotes = BUILDER_QUOTES.filter((q) => q.category === 'software');
    assert.ok(softwareQuotes.length > 1);

    const prev = softwareQuotes[0].text;
    const next = getAdaptiveQuote([{ category: 'software' }], prev);
    assert.strictEqual(next.category, 'software');
    assert.notStrictEqual(next.text, prev);
  });

  it('getRandomQuote returns a valid quote', () => {
    const q1 = getRandomQuote();
    assert.ok(q1.text.length > 0);
    assert.ok(q1.author.length > 0);
  });
});
