import { startOfLocalDay } from './sm2';
import type { CombinedProblem } from './types';

function localDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface HeatmapDay {
  dateKey: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface PatternStat {
  pattern: string;
  problemCount: number;
  totalLapses: number;
  totalReviews: number;
  lapseRate: number;
  avgEase: number;
  weaknessScore: number;
}

export function buildReviewDateCounts(problems: CombinedProblem[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const p of problems) {
    for (const entry of p.reviewHistory) {
      const dt = new Date(entry.reviewedAt);
      if (Number.isNaN(dt.getTime())) continue;
      const key = localDateKey(dt);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

export function computeRevisionStreak(
  problems: CombinedProblem[],
  now: Date = new Date()
): number {
  const counts = buildReviewDateCounts(problems);
  const today = startOfLocalDay(now);
  let cursor = new Date(today);

  // If user hasn't reviewed yet today, allow streak anchored at yesterday
  if (!counts.get(localDateKey(cursor))) {
    cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  }

  let streak = 0;
  while ((counts.get(localDateKey(cursor)) ?? 0) > 0) {
    streak += 1;
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1);
  }
  return streak;
}

export function build90DayHeatmap(
  problems: CombinedProblem[],
  now: Date = new Date()
): HeatmapDay[] {
  const counts = buildReviewDateCounts(problems);
  const today = startOfLocalDay(now);
  const days: HeatmapDay[] = [];

  for (let offset = 89; offset >= 0; offset--) {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const key = localDateKey(dt);
    const count = counts.get(key) ?? 0;
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (count >= 6) level = 4;
    else if (count >= 4) level = 3;
    else if (count >= 2) level = 2;
    else if (count >= 1) level = 1;
    days.push({ dateKey: key, count, level });
  }

  return days;
}

export function computeWeakestPatterns(problems: CombinedProblem[]): PatternStat[] {
  const acc = new Map<
    string,
    { count: number; totalLapses: number; totalReviews: number; easeSum: number }
  >();

  for (const p of problems) {
    const tags = p.patterns.length > 0 ? p.patterns : ['Untagged'];
    for (const tag of tags) {
      const prev = acc.get(tag) ?? {
        count: 0,
        totalLapses: 0,
        totalReviews: 0,
        easeSum: 0,
      };
      prev.count += 1;
      prev.totalLapses += p.lapses;
      prev.totalReviews += Math.max(p.reviewHistory.length, p.reps + p.lapses, 1);
      prev.easeSum += p.ease;
      acc.set(tag, prev);
    }
  }

  const stats: PatternStat[] = [];
  for (const [pattern, v] of acc.entries()) {
    const avgEase = Math.round((v.easeSum / v.count) * 100) / 100;
    const lapseRate = Math.round((v.totalLapses / v.totalReviews) * 1000) / 10;
    // Higher weakness score = lower ease + higher lapse rate
    const weaknessScore = Math.round(((2.5 - avgEase) * 40 + lapseRate) * 10) / 10;
    stats.push({
      pattern,
      problemCount: v.count,
      totalLapses: v.totalLapses,
      totalReviews: v.totalReviews,
      lapseRate,
      avgEase,
      weaknessScore,
    });
  }

  return stats.sort((a, b) => b.weaknessScore - a.weaknessScore || a.avgEase - b.avgEase);
}
