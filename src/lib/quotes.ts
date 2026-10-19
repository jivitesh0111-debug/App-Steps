/**
 * Curated list of high-signal builder and maker motivational quotes.
 */

export interface Quote {
  id: number;
  text: string;
  author: string;
}

export const BUILDER_QUOTES: Quote[] = [
  {
    id: 1,
    text: 'Start where you are. Use what you have. Do what you can.',
    author: 'Arthur Ashe',
  },
  {
    id: 2,
    text: 'Small daily improvements over time lead to stunning results.',
    author: 'Robin Sharma',
  },
  {
    id: 3,
    text: 'Ideas are cheap. Execution is everything.',
    author: 'Chris Sacca',
  },
  {
    id: 4,
    text: 'You don’t have to be great to start, but you have to start to be great.',
    author: 'Zig Ziglar',
  },
  {
    id: 5,
    text: 'Done is better than perfect.',
    author: 'Sheryl Sandberg',
  },
  {
    id: 6,
    text: 'The secret of getting ahead is getting started.',
    author: 'Mark Twain',
  },
  {
    id: 7,
    text: 'Focus on being productive instead of busy.',
    author: 'Tim Ferriss',
  },
  {
    id: 8,
    text: 'Consistency is the DNA of mastery.',
    author: 'Robin Sharma',
  },
  {
    id: 9,
    text: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.',
    author: 'Will Durant',
  },
  {
    id: 10,
    text: 'Action is the foundational key to all success.',
    author: 'Pablo Picasso',
  },
  {
    id: 11,
    text: 'Momentum begets momentum. Build every single day.',
    author: 'Paul Graham',
  },
  {
    id: 12,
    text: 'A year from now you may wish you had started today.',
    author: 'Karen Lamb',
  },
  {
    id: 13,
    text: 'Real artists ship.',
    author: 'Steve Jobs',
  },
  {
    id: 14,
    text: 'The best way to predict the future is to create it.',
    author: 'Peter Drucker',
  },
  {
    id: 15,
    text: 'It does not matter how slowly you go as long as you do not stop.',
    author: 'Confucius',
  },
  {
    id: 16,
    text: 'Simplicity is prerequisite for reliability.',
    author: 'Edsger W. Dijkstra',
  },
  {
    id: 17,
    text: 'The way to get started is to quit talking and begin doing.',
    author: 'Walt Disney',
  },
  {
    id: 18,
    text: 'Do the hard jobs first. The easy jobs will take care of themselves.',
    author: 'Dale Carnegie',
  },
  {
    id: 19,
    text: 'Great things are done by a series of small things brought together.',
    author: 'Vincent van Gogh',
  },
  {
    id: 20,
    text: 'Discipline is choosing between what you want now and what you want most.',
    author: 'Abraham Lincoln',
  },
  {
    id: 21,
    text: 'A journey of a thousand miles begins with a single step.',
    author: 'Lao Tzu',
  },
  {
    id: 22,
    text: 'Every line of code and every design iteration compounds over time.',
    author: 'Builder Proverb',
  },
];

let lastQuoteId: number | null = null;

/**
 * Returns a random quote from the collection, ensuring it does not repeat
 * the immediately preceding quote.
 */
export function getRandomQuote(excludeId?: number | null): Quote {
  const targetExclude = excludeId !== undefined ? excludeId : lastQuoteId;
  const candidates =
    targetExclude !== null
      ? BUILDER_QUOTES.filter((q) => q.id !== targetExclude)
      : BUILDER_QUOTES;

  const list = candidates.length > 0 ? candidates : BUILDER_QUOTES;
  const randomIndex = Math.floor(Math.random() * list.length);
  const chosen = list[randomIndex] ?? BUILDER_QUOTES[0];

  lastQuoteId = chosen.id;
  return chosen;
}
