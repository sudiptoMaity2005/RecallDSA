import { useEffect, useState } from 'react';
import { Eye, EyeOff, ExternalLink, RotateCcw, Sparkles } from 'lucide-react';
import { getOverdueDays, isDue, previewNextIntervals } from '../../core/sm2';
import type { CombinedProblem, Rating } from '../../core/types';

interface ReviewQueueTabProps {
  problems: CombinedProblem[];
  onRate: (id: string, rating: Rating) => Promise<void>;
}

export function ReviewQueueTab({ problems, onRate }: ReviewQueueTabProps) {
  const [revealed, setRevealed] = useState(false);
  const [includeAhead, setIncludeAhead] = useState(false);
  const [ratingBusy, setRatingBusy] = useState(false);

  const now = new Date();
  const dueList = problems
    .filter((p) => isDue(p.nextReviewAt, now))
    .sort((a, b) => {
      const overdueDiff = getOverdueDays(b.nextReviewAt, now) - getOverdueDays(a.nextReviewAt, now);
      if (overdueDiff !== 0) return overdueDiff;
      return a.ease - b.ease;
    });

  const queue =
    dueList.length > 0
      ? dueList
      : includeAhead
        ? [...problems].sort(
            (a, b) => new Date(a.nextReviewAt).getTime() - new Date(b.nextReviewAt).getTime()
          )
        : [];

  const current = queue[0] ?? null;

  useEffect(() => {
    setRevealed(false);
  }, [current?.id]);

  const handleRate = async (rating: Rating) => {
    if (!current || ratingBusy) return;
    setRatingBusy(true);
    try {
      await onRate(current.id, rating);
      setRevealed(false);
    } finally {
      setRatingBusy(false);
    }
  };

  if (!current) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-900/40 p-10 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10">
          <Sparkles className="h-6 w-6 text-emerald-400" />
        </div>
        <h2 className="text-lg font-semibold text-zinc-50">Zero due reviews remaining</h2>
        <p className="mt-1.5 text-sm text-zinc-400">
          {problems.length === 0
            ? 'Your vault is empty. Visit LeetCode or Codeforces or add a problem in the Problem Vault tab.'
            : 'Every tracked problem is scheduled for a future day. Come back tomorrow morning!'}
        </p>
        {problems.length > 0 && (
          <button
            type="button"
            onClick={() => setIncludeAhead(true)}
            className="mt-5 inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300 transition cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Practice upcoming cards anyway
          </button>
        )}
      </div>
    );
  }

  const overdue = getOverdueDays(current.nextReviewAt, now);
  const intervals = previewNextIntervals(current);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Queue Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-zinc-200">
            {dueList.length > 0 ? `${dueList.length} due in queue` : 'Ahead-of-schedule practice'}
          </span>
          <span className="font-mono">
            Ease {current.ease.toFixed(2)} · Reps {current.reps} · Lapses {current.lapses}
          </span>
        </div>
        {includeAhead && dueList.length === 0 && (
          <button
            type="button"
            onClick={() => setIncludeAhead(false)}
            className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
          >
            Exit practice mode
          </button>
        )}
      </div>

      {/* Flashcard */}
      <article className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 shadow-xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-400">
                {current.platform === 'leetcode' ? 'LeetCode' : 'Codeforces'}
              </span>
              <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-xs text-zinc-300">
                {current.difficulty}
              </span>
              <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-xs text-zinc-400">
                {current.status}
              </span>
              {overdue > 0 && (
                <span className="rounded-md border border-rose-500/30 bg-rose-500/15 px-2 py-0.5 font-mono text-xs text-rose-300">
                  {overdue}d overdue
                </span>
              )}
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-zinc-50">
              {current.title}
            </h2>
          </div>

          <a
            href={current.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-zinc-100 px-4 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 transition"
          >
            Solve Problem
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* Spoiler-protected Patterns & Aha! Note */}
        <div className="relative rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Approach Hints &amp; Aha! Note
            </span>
            <button
              type="button"
              aria-expanded={revealed}
              onClick={() => setRevealed((r) => !r)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300 transition cursor-pointer"
            >
              {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {revealed ? 'Hide Hint / Note' : 'Reveal Hint / Note'}
            </button>
          </div>

          <div
            aria-hidden={!revealed}
            className={`space-y-4 transition duration-200 ${
              revealed ? 'blur-none opacity-100' : 'blur-md opacity-30 select-none pointer-events-none'
            }`}
          >
            <div>
              <div className="text-[11px] font-medium text-zinc-400 mb-1.5">Patterns</div>
              {current.patterns.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {current.patterns.map((pat) => (
                    <span
                      key={pat}
                      className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-xs text-emerald-300"
                    >
                      {pat}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-xs text-zinc-500 italic">No patterns tagged</span>
              )}
            </div>

            <div>
              <div className="text-[11px] font-medium text-zinc-400 mb-1">Aha! / Key Trick</div>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">
                {current.ahaNote.trim() || 'No Aha! note recorded yet.'}
              </p>
            </div>

            {(current.timeComplexity || current.spaceComplexity) && (
              <div className="flex flex-wrap gap-3 font-mono text-xs text-zinc-300">
                {current.timeComplexity && (
                  <span className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1">
                    Time: {current.timeComplexity}
                  </span>
                )}
                {current.spaceComplexity && (
                  <span className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1">
                    Space: {current.spaceComplexity}
                  </span>
                )}
              </div>
            )}

            {current.mistakeNote.trim() && (
              <div>
                <div className="text-[11px] font-medium text-zinc-400 mb-1">Mistake / Edge Cases</div>
                <p className="whitespace-pre-wrap text-xs text-amber-200/90">
                  {current.mistakeNote}
                </p>
              </div>
            )}

            {current.codeSnippet.trim() && (
              <div>
                <div className="text-[11px] font-medium text-zinc-400 mb-1">Code Snippet</div>
                <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900 p-3 font-mono text-xs text-zinc-200">
                  <code>{current.codeSnippet}</code>
                </pre>
              </div>
            )}
          </div>
        </div>

        {/* Rating Controls */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-400">
            How cleanly did you recall the approach?
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {(
              [
                {
                  rating: 'again',
                  label: 'Again',
                  sub: 'Forgot',
                  days: intervals.again,
                  cls: 'border-rose-500/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20',
                },
                {
                  rating: 'hard',
                  label: 'Hard',
                  sub: 'Struggled',
                  days: intervals.hard,
                  cls: 'border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20',
                },
                {
                  rating: 'good',
                  label: 'Good',
                  sub: 'Solved cleanly',
                  days: intervals.good,
                  cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20',
                },
                {
                  rating: 'easy',
                  label: 'Easy',
                  sub: 'Instant recall',
                  days: intervals.easy,
                  cls: 'border-sky-500/40 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20',
                },
              ] as const
            ).map((btn) => (
              <button
                key={btn.rating}
                type="button"
                disabled={ratingBusy}
                onClick={() => void handleRate(btn.rating)}
                className={`rounded-xl border px-3 py-3 text-left transition cursor-pointer disabled:opacity-50 ${btn.cls}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{btn.label}</span>
                  <span className="font-mono text-xs opacity-90">{btn.days}d</span>
                </div>
                <div className="mt-0.5 text-[11px] opacity-75">{btn.sub}</div>
              </button>
            ))}
          </div>
        </div>
      </article>
    </div>
  );
}
