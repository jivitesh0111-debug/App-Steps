import type { ProjectCategory } from '../types/database.types.ts';

export interface ProjectSuggestion {
  id: string;
  category: ProjectCategory;
  problem: string;
  solution: string;
  actionableStep: string;
}

export const CATEGORY_SUGGESTIONS: Record<ProjectCategory, ProjectSuggestion[]> = {
  software: [
    {
      id: 'sw-1',
      category: 'software',
      problem: 'Stuck on architecture or scope creep',
      solution: "Slice today's goal into one vertical function you can test in 30 minutes before expanding scope.",
      actionableStep: 'Write a failing unit test or build a minimal UI mock with hardcoded data first.',
    },
    {
      id: 'sw-2',
      category: 'software',
      problem: 'Down a rabbit hole debugging a cryptic error',
      solution: 'Timebox the bug to 20 minutes, isolate it in a minimal test script or scratch file, or stash and build around it.',
      actionableStep: 'Log the exact inputs, outputs, and stack trace right before the failing line.',
    },
    {
      id: 'sw-3',
      category: 'software',
      problem: 'Over-optimizing or premature refactoring',
      solution: 'Make it work, make it right, make it fast — in that order. Commit working code before refining.',
      actionableStep: 'Commit your working prototype to git before touching a single line for cleanup.',
    },
    {
      id: 'sw-4',
      category: 'software',
      problem: 'Fear of shipping incomplete features',
      solution: 'Hide partial features behind a feature flag or local toggle and merge your progress today.',
      actionableStep: 'Commit your code with an unlinked route or disabled button to preserve daily momentum.',
    },
  ],

  open_source: [
    {
      id: 'os-1',
      category: 'open_source',
      problem: 'Intimidated by a huge codebase or strict contribution guidelines',
      solution: "Start with an issue labeled 'good first issue', reproduce it locally, and trace only the execution path for that single issue.",
      actionableStep: 'Set a breakpoint or console log in the entry point and trigger the bug once.',
    },
    {
      id: 'os-2',
      category: 'open_source',
      problem: 'Waiting days for maintainer reviews or PR feedback',
      solution: "Don't pause your streak! Spin off an independent branch or document edge cases and test coverage while you wait.",
      actionableStep: 'Add one extra integration test or improve markdown documentation in a new branch.',
    },
    {
      id: 'os-3',
      category: 'open_source',
      problem: 'Struggling with local environment or container setup',
      solution: "Check the project's Docker or devcontainer config, or search closed GitHub issues for your exact error message.",
      actionableStep: 'Search repository issues and discussions for the exact CLI error output.',
    },
    {
      id: 'os-4',
      category: 'open_source',
      problem: 'PR rejected or heavy requested changes',
      solution: 'Treat review comments as free mentorship; break the requested edits into 2-3 targeted atomic commits.',
      actionableStep: "Acknowledge the maintainer's note and tackle the simplest formatting or naming comment first.",
    },
  ],

  learning: [
    {
      id: 'learn-1',
      category: 'learning',
      problem: 'Trapped in tutorial hell without retaining concepts',
      solution: 'Close the video or documentation and build one tiny variation from memory with zero copy-pasting.',
      actionableStep: 'Open an empty file and reproduce the core logic from scratch.',
    },
    {
      id: 'learn-2',
      category: 'learning',
      problem: 'Cognitive overload from complex theory or syntax',
      solution: 'Apply the Feynman technique: write a 3-sentence summary in plain English explaining the concept as if to a beginner.',
      actionableStep: 'Write down the concept analogy in your daily log next step.',
    },
    {
      id: 'learn-3',
      category: 'learning',
      problem: 'Feeling behind or lack of visible progress',
      solution: 'Track concepts mastered instead of hours spent. Write a 5-line cheatsheet or code snippet of what clicked today.',
      actionableStep: "Save a mini-snippet of today's breakthrough to your personal notes.",
    },
    {
      id: 'learn-4',
      category: 'learning',
      problem: 'Passive reading without hands-on practice',
      solution: 'Immediately write 10 lines of code or solve 1 micro-exercise testing what you just read.',
      actionableStep: 'Test one edge case in a REPL or scratchpad.',
    },
  ],

  design: [
    {
      id: 'des-1',
      category: 'design',
      problem: "Staring at a blank canvas or designer's block",
      solution: 'Assemble a 4-item moodboard from top apps, and remix their layout structures with your palette.',
      actionableStep: 'Pick two reference screenshots and sketch their wireframe skeletons on paper.',
    },
    {
      id: 'des-2',
      category: 'design',
      problem: 'Fiddling endlessly with minor pixels and alignment',
      solution: "Enforce an 8pt grid system and stick to standard design tokens; don't customize spacing on the fly.",
      actionableStep: 'Snap all padding and margins to 8, 16, or 24 increments.',
    },
    {
      id: 'des-3',
      category: 'design',
      problem: 'Inconsistent typography or color palettes',
      solution: 'Limit your palette to 1 primary brand color, 1 neutral slate scale, and 2 font weights max before detailing.',
      actionableStep: 'Audit your screen and replace rogue shades with token values.',
    },
    {
      id: 'des-4',
      category: 'design',
      problem: 'Designing without realistic copy or real user constraints',
      solution: 'Replace all placeholder text with real product copy and actual extreme data strings.',
      actionableStep: 'Stress test your cards with 3-line titles and missing thumbnail states.',
    },
  ],

  other: [
    {
      id: 'oth-1',
      category: 'other',
      problem: 'Vague daily goals causing procrastination',
      solution: "Define today's milestone as a tangible verb-noun outcome (e.g. 'Draft chapter 1 outline', 'Record 2-minute demo').",
      actionableStep: 'State your deliverable in 5 words before starting your timer.',
    },
    {
      id: 'oth-2',
      category: 'other',
      problem: 'All-or-nothing mindset leading to missed days',
      solution: "A 10-minute micro-session maintains your streak and identity far better than waiting for the 'perfect 2 hours'.",
      actionableStep: 'Set a 10-minute timer and complete the first micro-step right now.',
    },
    {
      id: 'oth-3',
      category: 'other',
      problem: 'Lack of external feedback or feeling isolated',
      solution: 'Share today’s raw progress or screenshot with one peer or accountability group for immediate momentum.',
      actionableStep: 'Post a quick 1-sentence update of what you created today.',
    },
    {
      id: 'oth-4',
      category: 'other',
      problem: 'Energy slump or high startup friction',
      solution: 'Prepare tomorrow’s starting file or workspace tonight so starting takes zero mental friction.',
      actionableStep: 'Leave your tools or notes positioned right where you will resume tomorrow.',
    },
  ],
};

/**
 * Returns a list of tailored roadblock solutions and suggestions for the given project category.
 * If category is 'other' and a custom category label is provided, contextualizes tips accordingly.
 */
export function getSuggestionsForCategory(
  category: ProjectCategory,
  customCategoryLabel?: string | null
): ProjectSuggestion[] {
  const list = CATEGORY_SUGGESTIONS[category] ?? CATEGORY_SUGGESTIONS.other;

  if (category === 'other' && customCategoryLabel?.trim()) {
    const label = customCategoryLabel.trim();
    return list.map((s) => ({
      ...s,
      problem: s.problem.replace(/daily goals/i, `${label} daily goals`),
    }));
  }

  return list;
}

/**
 * Returns a single suggestion for the category by index, wrapping around cleanly.
 */
export function getSuggestionByIndex(
  category: ProjectCategory,
  index: number,
  customCategoryLabel?: string | null
): ProjectSuggestion {
  const suggestions = getSuggestionsForCategory(category, customCategoryLabel);
  const safeIndex = Math.abs(index) % suggestions.length;
  return suggestions[safeIndex] ?? suggestions[0];
}
