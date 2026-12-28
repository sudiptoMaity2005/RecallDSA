import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Flame, LayoutDashboard, Plus, Sparkles } from 'lucide-react';
import { computeRevisionStreak } from '../core/analytics';
import { browserApi } from '../core/browserApi';
import { parseProblemUrl } from '../core/parsers';
import { getOverdueDays, isDue, previewNextIntervals } from '../core/sm2';
import { storageRepo } from '../core/storage';
import type { CombinedProblem, ParsedProblem, Rating } from '../core/types';

export function PopupApp() {
  const [problems, setProblems] = useState<CombinedProblem[]>([]);
  const [activeParsed, setActiveParsed] = useState<ParsedProblem | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [all, tabs] = await Promise.all([
      storageRepo.getAllProblems(),
      browserApi.tabs.query({ active: true, currentWindow: true }),
    ]);
    setProblems(all);

    const activeUrl = tabs[0]?.url;
    if (activeUrl) {
      setActiveParsed(parseProblemUrl(activeUrl));
    } else {
      setActiveParsed(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
    const listener = () => {
      void loadData();
    };
    browserApi.storage.onChanged.addListener(listener);
    return () => browserApi.storage.onChanged.removeListener(listener);
  }, [loadData]);

  const now = new Date();
  const dueProblems = problems
    .filter((p) => isDue(p.nextReviewAt, now))
    .sort((a, b) => {
      const diffOverdue = getOverdueDays(b.nextReviewAt, now) - getOverdueDays(a.nextReviewAt, now);
      if (diffOverdue !== 0) return diffOverdue;
      return a.ease - b.ease;
    });

  const topFiveDue = dueProblems.slice(0, 5);
  const streak = computeRevisionStreak(problems, now);

  const activeAlreadySaved = activeParsed
    ? problems.some((p) => p.id === activeParsed.id)
    : false;

  const handleQuickRate = async (id: string, rating: Rating) => {
    setBusyId(id);
    try {
      await storageRepo.rateProblem(id, rating);
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const handleAddActiveTab = async () => {
    if (!activeParsed) return;
    setBusyId(activeParsed.id);
    try {
      await storageRepo.upsertProblem({
        id: activeParsed.id,
        platform: activeParsed.platform,
        title: activeParsed.title,
        url: activeParsed.url,
        difficulty: activeParsed.difficulty,
        patterns: [],
      });
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const openDashboard = async () => {
    await browserApi.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
    window.close();
  };

  const openUrl = async (url: string) => {
    await browserApi.tabs.create({ url, active: true });
  };

  return (
    <div className="w-[380px] bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Top Bar */}
      <header className="flex items-center justify-between border-b border-zinc-800/90 px-4 py-3 bg-zinc-900/40">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10">
            <Sparkles className="h-4 w-4 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-zinc-50 leading-none">
              RecallDSA
            </h1>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              {problems.length} tracked · 100% local
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-amber-300"
            title="Daily revision streak"
          >
            <Flame className="h-3.5 w-3.5 text-amber-400" />
            <span>{streak}d</span>
          </div>
          <div
            className={`rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              dueProblems.length > 0
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400'
            }`}
          >
            {dueProblems.length} due
          </div>
        </div>
      </header>

      {/* Active Tab Quick-Capture Banner */}
      {activeParsed && !activeAlreadySaved && (
        <div className="mx-3 mt-3 flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2">
          <div className="min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
              Detected on active tab
            </div>
            <div className="truncate text-xs font-medium text-zinc-100">
              {activeParsed.title}
            </div>
          </div>
          <button
            type="button"
            disabled={busyId === activeParsed.id}
            onClick={() => void handleAddActiveTab()}
            className="shrink-0 flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 transition cursor-pointer disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>
      )}

      {/* Due List */}
      <main className="px-3 py-3 space-y-2 max-h-[380px] overflow-y-auto">
        {loading ? (
          <div className="py-10 text-center text-xs text-zinc-400">Loading queue…</div>
        ) : topFiveDue.length === 0 ? (
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 px-4 py-7 text-center">
            <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-400 mb-2" />
            <p className="text-sm font-medium text-zinc-100">All caught up for today</p>
            <p className="mt-1 text-xs text-zinc-400">
              Solve problems on LeetCode or Codeforces and log your Aha! notes.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-1">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Top Due Problems ({Math.min(5, dueProblems.length)} of {dueProblems.length})
              </h2>
            </div>

            {topFiveDue.map((problem) => {
              const overdue = getOverdueDays(problem.nextReviewAt, now);
              const intervals = previewNextIntervals(problem);
              const isBusy = busyId === problem.id;

              return (
                <article
                  key={problem.id}
                  className="rounded-xl border border-zinc-800/90 bg-zinc-900/50 p-2.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-400">
                          {problem.platform === 'leetcode' ? 'LC' : 'CF'}
                        </span>
                        <span className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                          {problem.difficulty}
                        </span>
                        {overdue > 0 && (
                          <span className="rounded bg-rose-500/15 border border-rose-500/30 px-1.5 py-0.5 font-mono text-[10px] text-rose-300">
                            +{overdue}d late
                          </span>
                        )}
                      </div>
                      <h3 className="truncate text-xs font-semibold text-zinc-100">
                        {problem.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => void openUrl(problem.url)}
                      className="shrink-0 flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:border-emerald-500/60 hover:text-emerald-300 transition cursor-pointer"
                    >
                      Solve
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { rating: 'again', label: 'Again', days: intervals.again, cls: 'hover:border-rose-500/50 hover:text-rose-300' },
                        { rating: 'hard', label: 'Hard', days: intervals.hard, cls: 'hover:border-amber-500/50 hover:text-amber-300' },
                        { rating: 'good', label: 'Good', days: intervals.good, cls: 'hover:border-emerald-500/50 hover:text-emerald-300' },
                        { rating: 'easy', label: 'Easy', days: intervals.easy, cls: 'hover:border-sky-500/50 hover:text-sky-300' },
                      ] as const
                    ).map((btn) => (
                      <button
                        key={btn.rating}
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleQuickRate(problem.id, btn.rating)}
                        className={`rounded-lg border border-zinc-800 bg-zinc-950/90 py-1 text-center text-[10px] font-medium text-zinc-300 transition cursor-pointer disabled:opacity-50 ${btn.cls}`}
                      >
                        {btn.label} <span className="font-mono opacity-75">{btn.days}d</span>
                      </button>
                    ))}
                  </div>
                </article>
              );
            })}
          </>
        )}
      </main>

      {/* Footer CTA */}
      <footer className="border-t border-zinc-800/90 px-3 py-2.5 bg-zinc-900/30">
        <button
          type="button"
          onClick={() => void openDashboard()}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 transition cursor-pointer"
        >
          <LayoutDashboard className="h-4 w-4" />
          Open Full Dashboard
        </button>
      </footer>
    </div>
  );
}
