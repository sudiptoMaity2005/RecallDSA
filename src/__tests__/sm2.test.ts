import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EASE,
  MIN_EASE,
  createInitialScheduleState,
  getOverdueDays,
  isDue,
  previewNextIntervals,
  scheduleReview,
} from '../core/sm2';

describe('sm2 spaced-repetition scheduler', () => {
  const baseDate = new Date(2026, 11, 28, 15, 45, 0, 0); // Dec 28, 2026 15:45 local

  it('progresses Good ratings through 1d -> 3d -> 7d -> round(interval * ease)', () => {
    let state = createInitialScheduleState(baseDate);
    expect(state.status).toBe('new');
    expect(state.ease).toBe(DEFAULT_EASE);

    state = scheduleReview(state, 'good', baseDate);
    expect(state.interval).toBe(1);
    expect(state.reps).toBe(1);
    expect(state.status).toBe('learning');

    const day1 = new Date(state.nextReviewAt);
    expect(day1.getHours()).toBe(0);
    expect(day1.getMinutes()).toBe(0);
    expect(day1.getDate()).toBe(29);

    state = scheduleReview(state, 'good', day1);
    expect(state.interval).toBe(3);
    expect(state.reps).toBe(2);
    expect(state.status).toBe('learning');

    const day4 = new Date(state.nextReviewAt);
    state = scheduleReview(state, 'good', day4);
    expect(state.interval).toBe(7);
    expect(state.reps).toBe(3);
    expect(state.status).toBe('learning');

    const day11 = new Date(state.nextReviewAt);
    state = scheduleReview(state, 'good', day11);
    // round(7 * 2.5) = 18
    expect(state.interval).toBe(18);
    expect(state.reps).toBe(4);
    expect(state.status).toBe('mastered');
  });

  it('handles Hard progression (2d initial, then 1.2x interval)', () => {
    let state = createInitialScheduleState(baseDate);
    state = scheduleReview(state, 'hard', baseDate);
    expect(state.interval).toBe(2);
    expect(state.reps).toBe(1);
    expect(state.ease).toBe(2.35);

    state = scheduleReview(state, 'hard', new Date(state.nextReviewAt));
    expect(state.interval).toBe(3); // max(3, round(2 * 1.2)) = 3
    expect(state.reps).toBe(2);
    expect(state.ease).toBe(2.2);

    // On larger interval (e.g. 10 days), 1.2x -> 12
    state = scheduleReview({ ...state, interval: 10, reps: 3 }, 'hard', baseDate);
    expect(state.interval).toBe(12);
  });

  it('handles Easy progression (4d initial, then interval * ease * 1.3)', () => {
    let state = createInitialScheduleState(baseDate);
    state = scheduleReview(state, 'easy', baseDate);
    expect(state.interval).toBe(4);
    expect(state.reps).toBe(1);
    expect(state.ease).toBe(2.65);

    state = scheduleReview(state, 'easy', new Date(state.nextReviewAt));
    // round(4 * 2.65 * 1.3) = round(13.78) = 14
    expect(state.interval).toBe(14);
    expect(state.reps).toBe(2);
    expect(state.ease).toBe(2.8);
  });

  it('resets interval and increments lapses on Again, clamping ease at 1.3', () => {
    let state = createInitialScheduleState(baseDate);
    state = scheduleReview(state, 'good', baseDate);
    state = scheduleReview(state, 'good', baseDate);
    state = scheduleReview(state, 'good', baseDate);
    state = scheduleReview(state, 'good', baseDate);
    expect(state.status).toBe('mastered');

    for (let i = 0; i < 10; i++) {
      state = scheduleReview(state, 'again', baseDate);
    }

    expect(state.interval).toBe(1);
    expect(state.reps).toBe(0);
    expect(state.lapses).toBe(10);
    expect(state.ease).toBe(MIN_EASE);
    expect(state.status).toBe('learning');
  });

  it('normalizes nextReviewAt to local start-of-day and computes due/overdue days accurately', () => {
    const initial = createInitialScheduleState(baseDate);
    const next = scheduleReview(initial, 'good', baseDate); // +1 day -> Dec 29 00:00

    const dec28Night = new Date(2026, 11, 28, 23, 59, 59);
    const dec29Morning = new Date(2026, 11, 29, 0, 5, 0);
    const dec31Afternoon = new Date(2026, 11, 31, 14, 0, 0);

    expect(isDue(next.nextReviewAt, dec28Night)).toBe(false);
    expect(isDue(next.nextReviewAt, dec29Morning)).toBe(true);
    expect(getOverdueDays(next.nextReviewAt, dec29Morning)).toBe(0);
    expect(getOverdueDays(next.nextReviewAt, dec31Afternoon)).toBe(2);
  });

  it('previews intervals accurately for rating buttons', () => {
    const state = createInitialScheduleState(baseDate);
    expect(previewNextIntervals(state)).toEqual({
      again: 1,
      hard: 2,
      good: 1,
      easy: 4,
    });
  });

  it('guarantees easy interval is always strictly greater than good on every repetition', () => {
    for (const ease of [MIN_EASE, 1.8, DEFAULT_EASE, 3.2]) {
      let state = { ...createInitialScheduleState(baseDate), ease };
      for (let rep = 0; rep < 6; rep++) {
        const preview = previewNextIntervals(state);
        expect(preview.easy).toBeGreaterThan(preview.good);
        state = scheduleReview(state, 'good', baseDate);
      }
    }
  });
});
