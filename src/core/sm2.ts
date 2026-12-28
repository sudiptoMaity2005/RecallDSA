import type { ProblemStatus, Rating, ScheduleState } from './types';

export const MIN_EASE = 1.3;
export const DEFAULT_EASE = 2.5;
export const MAX_EASE = 3.5;

const MS_PER_DAY = 86_400_000;

export function clampEase(ease: number): number {
  const clamped = Math.min(MAX_EASE, Math.max(MIN_EASE, ease));
  return Math.round(clamped * 100) / 100;
}

/**
 * Returns a Date normalized to local midnight (00:00:00.000) for the given instant.
 */
export function startOfLocalDay(date: Date = new Date()): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

/**
 * Adds whole calendar days in local time and normalizes to local start-of-day ISO string.
 */
export function addDaysToLocalStartOfDayIso(baseDate: Date, days: number): string {
  const target = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + Math.max(0, Math.round(days)),
    0,
    0,
    0,
    0
  );
  return target.toISOString();
}

export function createInitialScheduleState(now: Date = new Date()): ScheduleState {
  return {
    nextReviewAt: startOfLocalDay(now).toISOString(),
    interval: 0,
    ease: DEFAULT_EASE,
    reps: 0,
    lapses: 0,
    status: 'new',
  };
}

function computeGoodInterval(
  currentReps: number,
  currentInterval: number,
  currentEase: number
): number {
  if (currentReps === 0) return 1;
  if (currentReps === 1) return 3;
  if (currentReps === 2) return 7;
  return Math.max(currentInterval + 1, Math.round(currentInterval * currentEase));
}

function computeNextIntervalAndEase(
  state: Pick<ScheduleState, 'interval' | 'ease' | 'reps' | 'lapses'>,
  rating: Rating
): { interval: number; ease: number; reps: number; lapses: number; status: ProblemStatus } {
  const currentEase = clampEase(state.ease || DEFAULT_EASE);
  const currentInterval = Math.max(0, state.interval || 0);
  const currentReps = Math.max(0, state.reps || 0);
  const currentLapses = Math.max(0, state.lapses || 0);

  switch (rating) {
    case 'again': {
      return {
        interval: 1,
        ease: clampEase(currentEase - 0.2),
        reps: 0,
        lapses: currentLapses + 1,
        status: 'learning',
      };
    }
    case 'hard': {
      const interval =
        currentReps === 0 || currentInterval <= 1
          ? 2
          : Math.max(currentInterval + 1, Math.round(currentInterval * 1.2));
      const reps = currentReps + 1;
      const status: ProblemStatus = reps >= 3 && interval >= 14 ? 'mastered' : 'learning';
      return {
        interval,
        ease: clampEase(currentEase - 0.15),
        reps,
        lapses: currentLapses,
        status,
      };
    }
    case 'good': {
      const interval = computeGoodInterval(currentReps, currentInterval, currentEase);
      const reps = currentReps + 1;
      const status: ProblemStatus = reps >= 3 && interval >= 14 ? 'mastered' : 'learning';
      return {
        interval,
        ease: currentEase,
        reps,
        lapses: currentLapses,
        status,
      };
    }
    case 'easy': {
      const goodInterval = computeGoodInterval(currentReps, currentInterval, currentEase);
      const interval =
        currentReps === 0
          ? 4
          : Math.max(
              goodInterval + 1,
              Math.round(Math.max(1, currentInterval) * currentEase * 1.3)
            );
      const reps = currentReps + 1;
      const ease = clampEase(currentEase + 0.15);
      const status: ProblemStatus = reps >= 3 && interval >= 14 ? 'mastered' : 'learning';
      return {
        interval,
        ease,
        reps,
        lapses: currentLapses,
        status,
      };
    }
  }
}

export function scheduleReview(
  state: ScheduleState,
  rating: Rating,
  now: Date = new Date()
): ScheduleState {
  const next = computeNextIntervalAndEase(state, rating);
  return {
    ...next,
    nextReviewAt: addDaysToLocalStartOfDayIso(now, next.interval),
    lastReviewedAt: now.toISOString(),
  };
}

export function previewNextIntervals(
  state: Pick<ScheduleState, 'interval' | 'ease' | 'reps' | 'lapses'>
): Record<Rating, number> {
  return {
    again: computeNextIntervalAndEase(state, 'again').interval,
    hard: computeNextIntervalAndEase(state, 'hard').interval,
    good: computeNextIntervalAndEase(state, 'good').interval,
    easy: computeNextIntervalAndEase(state, 'easy').interval,
  };
}

export function isDue(nextReviewAt: string, now: Date = new Date()): boolean {
  const dueTime = new Date(nextReviewAt).getTime();
  if (Number.isNaN(dueTime)) return false;
  return dueTime <= now.getTime();
}

/**
 * Returns whole days overdue relative to today's local start-of-day.
 * Returns 0 if due today or not yet due.
 */
export function getOverdueDays(nextReviewAt: string, now: Date = new Date()): number {
  const dueDate = new Date(nextReviewAt);
  if (Number.isNaN(dueDate.getTime())) return 0;
  const dueDay = startOfLocalDay(dueDate).getTime();
  const today = startOfLocalDay(now).getTime();
  if (today <= dueDay) return 0;
  return Math.round((today - dueDay) / MS_PER_DAY);
}
