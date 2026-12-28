import {
  build90DayHeatmap,
  computeRevisionStreak,
  computeWeakestPatterns,
} from '../../core/analytics';
import { isDue } from '../../core/sm2';
import type { CombinedProblem } from '../../core/types';

interface AnalyticsTabProps {
  problems: CombinedProblem[];
}

const HEATMAP_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-zinc-900 border-zinc-800',
  1: 'bg-emerald-950 border-emerald-800/70',
  2: 'bg-emerald-800/70 border-emerald-700',
  3: 'bg-emerald-600 border-emerald-500',
  4: 'bg-emerald-400 border-emerald-300',
};

export function AnalyticsTab({ problems }: AnalyticsTabProps) {
  const now = new Date();
  const heatmap = build90DayHeatmap(problems, now);
  const weakest = computeWeakestPatterns(problems);
  const streak = computeRevisionStreak(problems, now);

  const dueCount = problems.filter((p) => isDue(p.nextReviewAt, now)).length;
  const masteredCount = problems.filter((p) => p.status === 'mastered').length;
  const totalReviews = problems.reduce((sum, p) => sum + p.reviewHistory.length, 0);
  const avgEase =
    problems.length > 0
      ? (problems.reduce((sum, p) => sum + p.ease, 0) / problems.length).toFixed(2)
      : '2.50';

  const maxWeakness = Math.max(10, ...weakest.map((w) => w.weaknessScore));

  return (
    <div className="space-y-6">
      {/* Top KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: 'Total Tracked', value: String(problems.length), accent: 'text-zinc-50' },
          { label: 'Due Today', value: String(dueCount), accent: 'text-amber-300' },
          { label: 'Mastered', value: String(masteredCount), accent: 'text-emerald-400' },
          { label: 'Revision Streak', value: `${streak}d`, accent: 'text-amber-400' },
          { label: 'Avg Ease / Reviews', value: `${avgEase} · ${totalReviews}`, accent: 'text-sky-300' },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4"
          >
            <div className="text-[11px] font-medium text-zinc-400">{card.label}</div>
            <div className={`mt-1 font-mono text-2xl font-bold ${card.accent}`}>
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* 90-Day Revision Consistency Heatmap */}
      <section
        aria-labelledby="heatmap-heading"
        className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="heatmap-heading" className="text-sm font-semibold text-zinc-100">
              90-Day Revision Consistency Heatmap
            </h2>
            <p className="text-xs text-zinc-400">
              Daily spaced-repetition reviews completed over the past 90 days
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <span>Less</span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span
                key={lvl}
                aria-hidden="true"
                className={`h-3 w-3 rounded-[3px] border ${HEATMAP_COLORS[lvl]}`}
              />
            ))}
            <span>More</span>
          </div>
        </div>

        <div className="grid grid-cols-15 sm:grid-cols-18 md:grid-cols-[repeat(30,minmax(0,1fr))] gap-1.5">
          {heatmap.map((day) => (
            <div
              key={day.dateKey}
              title={`${day.dateKey}: ${day.count} review${day.count === 1 ? '' : 's'}`}
              aria-label={`${day.dateKey}: ${day.count} reviews`}
              className={`aspect-square rounded-[4px] border transition ${HEATMAP_COLORS[day.level]}`}
            />
          ))}
        </div>
      </section>

      {/* Weakest Patterns Bar Chart */}
      <section
        aria-labelledby="weakest-heading"
        className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4"
      >
        <div>
          <h2 id="weakest-heading" className="text-sm font-semibold text-zinc-100">
            Weakest Patterns
          </h2>
          <p className="text-xs text-zinc-400">
            Ranked by lapse rate and lowest average SM-2 ease factor
          </p>
        </div>

        {weakest.length === 0 ? (
          <p className="text-xs text-zinc-500 py-6 text-center">
            Tag problems with patterns to reveal your weakest areas.
          </p>
        ) : (
          <div className="space-y-3">
            {weakest.slice(0, 10).map((stat) => {
              const barPct = Math.max(6, Math.min(100, Math.round((stat.weaknessScore / maxWeakness) * 100)));
              const isHighRisk = stat.lapseRate >= 20 || stat.avgEase < 2.2;

              return (
                <div key={stat.pattern} className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-medium text-zinc-200">{stat.pattern}</span>
                    <span className="font-mono text-[11px] text-zinc-400">
                      Lapse {stat.lapseRate}% · Avg Ease {stat.avgEase.toFixed(2)} · {stat.problemCount} probs
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-950 border border-zinc-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isHighRisk ? 'bg-rose-500' : 'bg-amber-400'
                      }`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
