/**
 * Curated list of high-signal builder and maker motivational quotes,
 * tagged by category for adaptive context-aware inspiration.
 */

export type QuoteCategory = 'software' | 'open_source' | 'learning' | 'design' | 'universal';

export interface Quote {
  id: number;
  text: string;
  author: string;
  category: QuoteCategory;
}

export const BUILDER_QUOTES: Quote[] = [
  // Universal Builder Quotes
  {
    id: 1,
    text: 'Start where you are. Use what you have. Do what you can.',
    author: 'Arthur Ashe',
    category: 'universal',
  },
  {
    id: 2,
    text: 'Small daily improvements over time lead to stunning results.',
    author: 'Robin Sharma',
    category: 'universal',
  },
  {
    id: 3,
    text: 'Ideas are cheap. Execution is everything.',
    author: 'Chris Sacca',
    category: 'universal',
  },
  {
    id: 4,
    text: 'You don’t have to be great to start, but you have to start to be great.',
    author: 'Zig Ziglar',
    category: 'universal',
  },
  {
    id: 5,
    text: 'Done is better than perfect.',
    author: 'Sheryl Sandberg',
    category: 'universal',
  },
  {
    id: 6,
    text: 'The secret of getting ahead is getting started.',
    author: 'Mark Twain',
    category: 'universal',
  },
  {
    id: 7,
    text: 'Focus on being productive instead of busy.',
    author: 'Tim Ferriss',
    category: 'universal',
  },
  {
    id: 8,
    text: 'Consistency is the DNA of mastery.',
    author: 'Robin Sharma',
    category: 'universal',
  },
  {
    id: 9,
    text: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.',
    author: 'Will Durant',
    category: 'universal',
  },
  {
    id: 10,
    text: 'Action is the foundational key to all success.',
    author: 'Pablo Picasso',
    category: 'universal',
  },
  {
    id: 11,
    text: 'Momentum begets momentum. Build every single day.',
    author: 'Paul Graham',
    category: 'universal',
  },
  {
    id: 12,
    text: 'A year from now you may wish you had started today.',
    author: 'Karen Lamb',
    category: 'universal',
  },
  {
    id: 13,
    text: 'Real artists ship.',
    author: 'Steve Jobs',
    category: 'universal',
  },
  {
    id: 14,
    text: 'The best way to predict the future is to create it.',
    author: 'Peter Drucker',
    category: 'universal',
  },
  {
    id: 15,
    text: 'It does not matter how slowly you go as long as you do not stop.',
    author: 'Confucius',
    category: 'universal',
  },
  {
    id: 16,
    text: 'Discipline is choosing between what you want now and what you want most.',
    author: 'Abraham Lincoln',
    category: 'universal',
  },
  {
    id: 17,
    text: 'A journey of a thousand miles begins with a single step.',
    author: 'Lao Tzu',
    category: 'universal',
  },

  // Software Engineering Quotes
  {
    id: 18,
    text: 'Simplicity is prerequisite for reliability.',
    author: 'Edsger W. Dijkstra',
    category: 'software',
  },
  {
    id: 19,
    text: 'Make it work, make it right, make it fast.',
    author: 'Kent Beck',
    category: 'software',
  },
  {
    id: 20,
    text: 'First, solve the problem. Then, write the code.',
    author: 'John Johnson',
    category: 'software',
  },
  {
    id: 21,
    text: 'The function of good software is to make the complex appear to be simple.',
    author: 'Grady Booch',
    category: 'software',
  },
  {
    id: 22,
    text: 'Every line of code and every commit compounds over time.',
    author: 'Builder Proverb',
    category: 'software',
  },

  // Open Source Quotes
  {
    id: 23,
    text: 'Given enough eyeballs, all bugs are shallow.',
    author: "Linus's Law",
    category: 'open_source',
  },
  {
    id: 24,
    text: 'In open source, we feel strongly that to really do something well, you have to get a lot of people involved.',
    author: 'Linus Torvalds',
    category: 'open_source',
  },
  {
    id: 25,
    text: 'The best way to be truly successful is to contribute to something bigger than yourself.',
    author: 'Open Source Builder',
    category: 'open_source',
  },
  {
    id: 26,
    text: 'Share your knowledge. It is a way to achieve immortality.',
    author: 'Dalai Lama',
    category: 'open_source',
  },

  // Learning Quotes
  {
    id: 27,
    text: 'Live as if you were to die tomorrow. Learn as if you were to live forever.',
    author: 'Mahatma Gandhi',
    category: 'learning',
  },
  {
    id: 28,
    text: 'An investment in knowledge pays the best interest.',
    author: 'Benjamin Franklin',
    category: 'learning',
  },
  {
    id: 29,
    text: 'Anyone who stops learning is old, whether at twenty or eighty.',
    author: 'Henry Ford',
    category: 'learning',
  },
  {
    id: 30,
    text: 'Tell me and I forget. Teach me and I remember. Involve me and I learn.',
    author: 'Benjamin Franklin',
    category: 'learning',
  },

  // Design / Creative Quotes
  {
    id: 31,
    text: 'Design is not just what it looks like and feels like. Design is how it works.',
    author: 'Steve Jobs',
    category: 'design',
  },
  {
    id: 32,
    text: 'Simplicity is about subtracting the obvious and adding the meaningful.',
    author: 'John Maeda',
    category: 'design',
  },
  {
    id: 33,
    text: 'Good design is as little design as possible.',
    author: 'Dieter Rams',
    category: 'design',
  },
  {
    id: 34,
    text: 'Whitespace is like air: it is necessary for design to breathe.',
    author: 'Wojciech Zieliński',
    category: 'design',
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

/**
 * Selects an adaptive quote based on the user's projects.
 * - If user predominantly works on a single category (all or >60% in software, open_source, learning, or design),
 *   selects a quote tailored to that category.
 * - If projects are spread across multiple categories, uses 'other', or has no projects yet,
 *   selects a universal quote.
 * - Prevents immediately repeating previousQuoteText.
 */
export function getAdaptiveQuote(
  projects: { category: string }[],
  previousQuoteText?: string | null
): Quote {
  let targetCategory: QuoteCategory = 'universal';

  if (projects && projects.length > 0) {
    const counts: Record<string, number> = {};
    for (const p of projects) {
      counts[p.category] = (counts[p.category] || 0) + 1;
    }

    const total = projects.length;
    const recognizedCategories: QuoteCategory[] = ['software', 'open_source', 'learning', 'design'];

    for (const cat of recognizedCategories) {
      const count = counts[cat] || 0;
      if (count / total > 0.6) {
        targetCategory = cat;
        break;
      }
    }
  }

  const categoryQuotes = BUILDER_QUOTES.filter((q) => q.category === targetCategory);
  const candidates = previousQuoteText
    ? categoryQuotes.filter((q) => q.text !== previousQuoteText)
    : categoryQuotes;

  const list = candidates.length > 0 ? candidates : categoryQuotes;
  const randomIndex = Math.floor(Math.random() * list.length);
  const chosen = list[randomIndex] ?? categoryQuotes[0] ?? BUILDER_QUOTES[0];

  lastQuoteId = chosen.id;
  return chosen;
}
