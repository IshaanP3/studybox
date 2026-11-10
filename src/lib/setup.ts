import type { PlannerSettings } from '@/lib/schedule';

export type SetupStepKey = 'home' | 'classes' | 'canvas' | 'reminders';

export type SetupStep = {
  key: SetupStepKey;
  title: string;
  /** What it's for, shown under the title until it's done. */
  detail: string;
  done: boolean;
  /** Canvas is optional, so it can be skipped instead of done. */
  skipped: boolean;
};

/**
 * The four steps to set up your own planner, each ticked off by what's really there: a
 * confirmed home, at least one class, a Canvas feed link (or skipped), and notifications allowed.
 */
export function setupSteps({
  settings,
  classCount,
  notificationsAllowed,
}: {
  settings: PlannerSettings;
  classCount: number;
  notificationsAllowed: boolean;
}): SetupStep[] {
  return [
    {
      key: 'home',
      title: 'Confirm your home address',
      detail: 'Your mornings are planned from here.',
      done: settings.homePlace !== null,
      skipped: false,
    },
    {
      key: 'classes',
      title: 'Add your classes',
      detail: 'Import your schedule or add them by hand.',
      done: classCount > 0,
      skipped: false,
    },
    {
      key: 'canvas',
      title: 'Connect Canvas (optional)',
      detail: 'Your assignments and due dates, in To-Do.',
      done: settings.canvasFeedUrl !== '',
      skipped: settings.canvasSkipped && settings.canvasFeedUrl === '',
    },
    {
      key: 'reminders',
      title: 'Turn on reminders',
      detail: 'A nudge when it’s time to leave.',
      done: notificationsAllowed,
      skipped: false,
    },
  ];
}

/** How many steps are finished (done or skipped), and whether the checklist can go away. */
export function setupProgress(steps: SetupStep[]): {
  finished: number;
  total: number;
  complete: boolean;
} {
  const finished = steps.filter((step) => step.done || step.skipped).length;
  return { finished, total: steps.length, complete: finished === steps.length };
}
