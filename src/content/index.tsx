import React, { useEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GripVertical,
  Sparkles,
  X,
} from 'lucide-react';
import { browserApi } from '../core/browserApi';
import { PATTERN_CHIPS } from '../core/constants';
import { pushProblemToGitHub } from '../core/githubSync';
import { parseProblemFromDocument } from '../core/parsers';
import { createInitialScheduleState, isDue, previewNextIntervals } from '../core/sm2';
import { storageRepo } from '../core/storage';
import type { CombinedProblem, ParsedProblem, Rating } from '../core/types';
import contentCss from './content.css?inline';

const HOST_ID = 'recalldsa-shadow-host';
const FAB_POS_KEY = 'rdsa_fab_pos_v1';

interface FabPosition {
  right: number;
  bottom: number;
}

function detectAcceptedSubmission(platform: 'leetcode' | 'codeforces'): boolean {
  if (platform === 'leetcode') {
    const resultEl = document.querySelector('[data-e2e-locator="submission-result"]');
    if (resultEl && /accepted/i.test(resultEl.textContent ?? '')) {
      return true;
    }
    const statusHeaders = document.querySelectorAll('span[data-e2e-locator="submission-result"], h3, span');
    const limit = Math.min(statusHeaders.length, 150);
    for (let i = 0; i < limit; i++) {
      const el = statusHeaders[i];
      const txt = el.textContent?.trim();
      if (txt === 'Accepted' && el.closest('[class*="result"], [data-e2e-locator]')) {
        return true;
      }
    }
    return false;
  }

  const cfAccepted = document.querySelector('.verdict-accepted');
  if (cfAccepted && /accepted/i.test(cfAccepted.textContent ?? '')) {
    return true;
  }
  return false;
}

function QuickLogWidget() {
  const [url, setUrl] = useState(() => window.location.href);
  const [parsed, setParsed] = useState<ParsedProblem | null>(() =>
    parseProblemFromDocument(window.location.href, document)
  );
  const [existing, setExisting] = useState<CombinedProblem | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showOverride, setShowOverride] = useState(false);
  const [acceptedToast, setAcceptedToast] = useState(false);
  const [toastDismissedForUrl, setToastDismissedForUrl] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [patterns, setPatterns] = useState<string[]>([]);
  const [ahaNote, setAhaNote] = useState('');
  const [timeComplexity, setTimeComplexity] = useState('');
  const [spaceComplexity, setSpaceComplexity] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [fabPos, setFabPos] = useState<FabPosition>({ right: 24, bottom: 24 });
  const dragStateRef = useRef<{
    dragging: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startRight: number;
    startBottom: number;
  }>({
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    startRight: 24,
    startBottom: 24,
  });

  // Restore persisted FAB dock coordinates
  useEffect(() => {
    if (!browserApi.isAvailable) return;
    void (async () => {
      try {
        const data = await browserApi.storage.local.get(FAB_POS_KEY);
        const saved = data[FAB_POS_KEY] as Partial<FabPosition> | undefined;
        if (typeof saved?.right === 'number' && typeof saved?.bottom === 'number') {
          setFabPos({
            right: Math.max(12, Math.min(window.innerWidth - 80, saved.right)),
            bottom: Math.max(12, Math.min(window.innerHeight - 60, saved.bottom)),
          });
        }
      } catch {
        // Ignore invalidated context on extension reload
      }
    })();
  }, []);

  // Watch SPA route changes (LeetCode Next.js router)
  useEffect(() => {
    let timer = 0;
    const syncRoute = () => {
      if (!browserApi.isAvailable) {
        if (timer) window.clearInterval(timer);
        window.removeEventListener('popstate', syncRoute);
        window.removeEventListener('hashchange', syncRoute);
        return;
      }
      const href = window.location.href;
      setUrl((prev) => (prev === href ? prev : href));
    };

    timer = window.setInterval(syncRoute, 900);
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  const currentProblemIdRef = useRef<string | null>(null);
  const autoSaveTimerRef = useRef<number | undefined>(undefined);
  const latestDraftRef = useRef<{
    id: string | null;
    isLogged: boolean;
    ahaNote: string;
    timeComplexity: string;
    spaceComplexity: string;
  }>({
    id: null,
    isLogged: false,
    ahaNote: '',
    timeComplexity: '',
    spaceComplexity: '',
  });

  latestDraftRef.current = {
    id: parsed?.id ?? null,
    isLogged: Boolean(existing),
    ahaNote,
    timeComplexity,
    spaceComplexity,
  };

  const flushLocalNotesAutoSave = async () => {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = undefined;
    }
    if (!browserApi.isAvailable) return;
    const draft = latestDraftRef.current;
    if (!draft.id || !draft.isLogged) return;

    try {
      const updatedNotes = await storageRepo.updateLocalNotes(draft.id, {
        ahaNote: draft.ahaNote,
        timeComplexity: draft.timeComplexity.trim(),
        spaceComplexity: draft.spaceComplexity.trim(),
      });
      setExisting((prev) => (prev && prev.id === draft.id ? { ...prev, ...updatedNotes } : prev));
      setStatusMessage('Auto-saved locally');
    } catch {
      // Ignore invalidated extension context until tab reloads
    }
  };

  const scheduleLocalNotesAutoSave = (nextPatch?: {
    ahaNote?: string;
    timeComplexity?: string;
    spaceComplexity?: string;
  }) => {
    if (nextPatch) {
      latestDraftRef.current = {
        ...latestDraftRef.current,
        ...nextPatch,
      };
    }
    if (!latestDraftRef.current.id || !latestDraftRef.current.isLogged) return;
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = undefined;
      void flushLocalNotesAutoSave();
    }, 500);
  };

  // Parse problem & load stored entry whenever URL changes
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        if (!browserApi.isAvailable) return;
        const nextParsed = parseProblemFromDocument(url, document);
        if (!active) return;

        const prevId = currentProblemIdRef.current;
        const nextId = nextParsed?.id ?? null;

        // Same canonical problem across SPA tab/subroute changes (e.g. /description/ -> /submissions/):
        // preserve stored title and in-memory notes, complexity, patterns, and toast state.
        if (nextParsed && prevId === nextParsed.id) {
          const currentParsed = nextParsed;
          const stored = await storageRepo.getProblem(currentParsed.id);
          if (!active) return;
          setParsed((prev) =>
            prev
              ? {
                  ...currentParsed,
                  title: stored?.title ?? prev.title,
                  difficulty: stored?.difficulty ?? prev.difficulty,
                }
              : currentParsed
          );
          if (stored) {
            setTitle((prev) => prev || stored.title);
          }
          setExisting((prev) =>
            stored
              ? {
                  ...stored,
                  ahaNote: prev ? latestDraftRef.current.ahaNote : stored.ahaNote,
                  timeComplexity: prev ? latestDraftRef.current.timeComplexity : stored.timeComplexity,
                  spaceComplexity: prev ? latestDraftRef.current.spaceComplexity : stored.spaceComplexity,
                }
              : null
          );
          return;
        }

        // Leaving previous problem: flush any pending debounced local note edits first
        if (prevId && prevId !== nextId && autoSaveTimerRef.current) {
          await flushLocalNotesAutoSave();
        }

        currentProblemIdRef.current = nextId;
        setParsed(nextParsed);
        setAcceptedToast(false);

        if (!nextParsed) {
          setExisting(null);
          setDrawerOpen(false);
          return;
        }

        const stored = await storageRepo.getProblem(nextParsed.id);
        if (!active) return;
        setExisting(stored);
        setTitle(stored?.title ?? nextParsed.title);
        setDifficulty(stored?.difficulty ?? nextParsed.difficulty);
        setPatterns(stored?.patterns ?? []);
        setAhaNote(stored?.ahaNote ?? '');
        setTimeComplexity(stored?.timeComplexity ?? '');
        setSpaceComplexity(stored?.spaceComplexity ?? '');
        setStatusMessage(null);

        // Re-enrich unlogged problems shortly after SPA transitions finish painting DOM title/difficulty
        if (!stored) {
          window.setTimeout(() => {
            if (!active || latestDraftRef.current.isLogged) return;
            const reEnriched = parseProblemFromDocument(window.location.href, document);
            if (reEnriched && reEnriched.id === nextParsed.id) {
              setParsed(reEnriched);
              setTitle((prev) => (prev === nextParsed.title ? reEnriched.title : prev));
              setDifficulty((prev) =>
                prev === nextParsed.difficulty ? reEnriched.difficulty : prev
              );
            }
          }, 1200);
        }
      } catch {
        // Ignore invalidated extension context errors until tab reloads
      }
    };

    void refresh();
    return () => {
      active = false;
    };
  }, [url]);

  // Lightweight debounced MutationObserver for "Accepted" verdict toast
  useEffect(() => {
    if (!parsed) return;
    let debounceTimer: number | undefined;

    const checkVerdict = () => {
      if (toastDismissedForUrl === url) return;
      if (detectAcceptedSubmission(parsed.platform)) {
        setAcceptedToast(true);
      }
    };

    const observer = new MutationObserver(() => {
      if (!browserApi.isAvailable) {
        observer.disconnect();
        return;
      }
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        if (!browserApi.isAvailable) return;
        requestAnimationFrame(checkVerdict);
      }, 500);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    return () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      observer.disconnect();
    };
  }, [parsed, url, toastDismissedForUrl]);

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, []);

  if (!parsed) {
    return null;
  }

  const scheduleForPreview = existing
    ? {
        interval: existing.interval,
        ease: existing.ease,
        reps: existing.reps,
        lapses: existing.lapses,
      }
    : createInitialScheduleState();

  const intervals = previewNextIntervals(scheduleForPreview);
  const dueNow = existing ? isDue(existing.nextReviewAt) : false;

  const togglePattern = (tag: string) => {
    setPatterns((prev) =>
      prev.includes(tag) ? prev.filter((p) => p !== tag) : [...prev, tag]
    );
  };

  const handleSaveAndRate = async (rating?: Rating) => {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = undefined;
    }
    if (!browserApi.isAvailable) {
      setStatusMessage('Extension reloaded — refresh this page once to save.');
      return;
    }
    setSaving(true);
    setStatusMessage(null);
    try {
      const saved = await storageRepo.upsertProblem({
        id: parsed.id,
        platform: parsed.platform,
        title: title.trim() || parsed.title,
        url: parsed.url,
        difficulty: difficulty.trim() || parsed.difficulty,
        patterns,
        ahaNote,
        timeComplexity: timeComplexity.trim(),
        spaceComplexity: spaceComplexity.trim(),
      });

      const finalProblem = rating
        ? await storageRepo.rateProblem(saved.id, rating)
        : saved;

      setExisting(finalProblem);

      const ghConfig = await storageRepo.getGitHubConfig();
      if (ghConfig.enabled && ghConfig.token && ghConfig.repo) {
        try {
          await pushProblemToGitHub(ghConfig, finalProblem);
          setStatusMessage(
            rating
              ? `Saved & scheduled (+${finalProblem.interval}d) · synced to GitHub`
              : 'Notes updated & synced to GitHub'
          );
        } catch (ghErr) {
          setStatusMessage(
            `Saved locally, GitHub sync failed: ${(ghErr as Error).message}`
          );
        }
      } else {
        setStatusMessage(
          rating
            ? `Scheduled next review in ${finalProblem.interval}d (${finalProblem.status})`
            : 'Saved to RecallDSA'
        );
      }

      setAcceptedToast(false);
    } catch (err) {
      setStatusMessage(`Error: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const onFabPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      dragging: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startRight: fabPos.right,
      startBottom: fabPos.bottom,
    };
  };

  const onFabPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragStateRef.current;
    if (!st.dragging) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      st.moved = true;
    }
    const nextRight = Math.max(12, Math.min(window.innerWidth - 130, st.startRight - dx));
    const nextBottom = Math.max(12, Math.min(window.innerHeight - 56, st.startBottom - dy));
    setFabPos({ right: nextRight, bottom: nextBottom });
  };

  const onFabPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragStateRef.current;
    if (!st.dragging) return;
    st.dragging = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (st.moved) {
      void browserApi.storage.local.set({ [FAB_POS_KEY]: fabPos });
    } else {
      setDrawerOpen((open) => !open);
    }
  };

  return (
    <div
      className="fixed z-[2147483647] pointer-events-none select-none"
      style={{ right: `${fabPos.right}px`, bottom: `${fabPos.bottom}px` }}
    >
      {/* Non-intrusive Accepted Pill */}
      {acceptedToast && !drawerOpen && (
        <div
          role="status"
          className="pointer-events-auto mb-2.5 flex items-center gap-2 rounded-full border border-emerald-500/40 bg-zinc-950/95 px-3 py-1.5 text-xs text-zinc-100 shadow-2xl backdrop-blur"
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span className="font-medium">Accepted!</span>
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(true);
              setAcceptedToast(false);
            }}
            className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/30 transition cursor-pointer"
          >
            Log to RecallDSA
          </button>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => {
              setAcceptedToast(false);
              setToastDismissedForUrl(url);
            }}
            className="ml-0.5 rounded-full p-0.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Quick-Log Drawer */}
      {drawerOpen && (
        <section
          aria-label="RecallDSA Quick Log"
          className="pointer-events-auto mb-3 w-[370px] max-w-[calc(100vw-24px)] rounded-2xl border border-zinc-800 bg-zinc-950/95 text-zinc-100 shadow-2xl backdrop-blur-xl"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-2 border-b border-zinc-800/80 px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                  {parsed.platform === 'leetcode' ? 'LC' : 'CF'}
                </span>
                <span className="rounded border border-zinc-800 bg-zinc-900/80 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                  {difficulty || parsed.difficulty}
                </span>
                {existing && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                      dueNow
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    }`}
                  >
                    {dueNow ? 'DUE' : `${existing.interval}d · ${existing.status}`}
                  </span>
                )}
              </div>
              <h2 className="mt-1.5 truncate text-sm font-semibold text-zinc-50">
                {title || parsed.title}
              </h2>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Edit title / difficulty"
                aria-label="Toggle metadata override"
                onClick={() => setShowOverride((v) => !v)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
              >
                {showOverride ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              <button
                type="button"
                title="Open Full Dashboard"
                aria-label="Open Full Dashboard"
                onClick={() => void browserApi.runtime.sendMessage({ type: 'OPEN_DASHBOARD' })}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
              >
                <ExternalLink className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Close RecallDSA drawer"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="rdsa-scroll max-h-[70vh] overflow-y-auto px-4 py-3 space-y-3.5 text-xs">
            {showOverride && (
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-2.5">
                <div className="col-span-2">
                  <label htmlFor="rdsa-title" className="block text-[10px] font-medium text-zinc-400 mb-1">
                    Problem Title
                  </label>
                  <input
                    id="rdsa-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label htmlFor="rdsa-diff" className="block text-[10px] font-medium text-zinc-400 mb-1">
                    Difficulty
                  </label>
                  <input
                    id="rdsa-diff"
                    type="text"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-100"
                  />
                </div>
              </div>
            )}

            {/* Pattern Multi-Select Chips */}
            <div>
              <span className="block text-[11px] font-medium text-zinc-400 mb-1.5">
                Patterns ({patterns.length} selected)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {PATTERN_CHIPS.map((chip) => {
                  const active = patterns.includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      aria-pressed={active}
                      onClick={() => togglePattern(chip)}
                      className={`rounded-md border px-2 py-1 font-mono text-[10px] transition cursor-pointer ${
                        active
                          ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-800 bg-zinc-900/80 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                      }`}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2-line Aha! Note */}
            <div>
              <label htmlFor="rdsa-aha" className="block text-[11px] font-medium text-zinc-400 mb-1">
                Aha! / Key Trick
              </label>
              <textarea
                id="rdsa-aha"
                rows={2}
                value={ahaNote}
                onChange={(e) => {
                  const val = e.target.value;
                  setAhaNote(val);
                  scheduleLocalNotesAutoSave({ ahaNote: val });
                }}
                onBlur={() => void flushLocalNotesAutoSave()}
                placeholder="e.g. Maintain monotonic decreasing deque of indices..."
                className="w-full resize-y rounded-xl border border-zinc-800 bg-zinc-900/80 px-2.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
              />
            </div>

            {/* Time & Space Complexity */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="rdsa-time" className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Time Complexity
                </label>
                <input
                  id="rdsa-time"
                  type="text"
                  value={timeComplexity}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTimeComplexity(val);
                    scheduleLocalNotesAutoSave({ timeComplexity: val });
                  }}
                  onBlur={() => void flushLocalNotesAutoSave()}
                  placeholder="O(n log n)"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-600"
                />
              </div>
              <div>
                <label htmlFor="rdsa-space" className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Space Complexity
                </label>
                <input
                  id="rdsa-space"
                  type="text"
                  value={spaceComplexity}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSpaceComplexity(val);
                    scheduleLocalNotesAutoSave({ spaceComplexity: val });
                  }}
                  onBlur={() => void flushLocalNotesAutoSave()}
                  placeholder="O(n)"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-600"
                />
              </div>
            </div>

            {/* SM-2 Confidence Rating Buttons */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium text-zinc-400">
                  Confidence Rating (SM-2)
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveAndRate()}
                  className="text-[11px] font-medium text-zinc-400 hover:text-emerald-400 cursor-pointer disabled:opacity-50"
                >
                  Save notes only
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { rating: 'again', label: 'Again', days: intervals.again, cls: 'border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20' },
                    { rating: 'hard', label: 'Hard', days: intervals.hard, cls: 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20' },
                    { rating: 'good', label: 'Good', days: intervals.good, cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20' },
                    { rating: 'easy', label: 'Easy', days: intervals.easy, cls: 'border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20' },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.rating}
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveAndRate(btn.rating)}
                    className={`rounded-xl border px-2 py-2 text-center transition cursor-pointer disabled:opacity-50 ${btn.cls}`}
                  >
                    <div className="text-[11px] font-semibold">{btn.label}</div>
                    <div className="font-mono text-[10px] opacity-80">{btn.days}d</div>
                  </button>
                ))}
              </div>
            </div>

            {statusMessage && (
              <div
                role="status"
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-emerald-300"
              >
                {statusMessage}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Draggable / Docked Floating Button */}
      <div className="flex justify-end">
        <button
          type="button"
          onPointerDown={onFabPointerDown}
          onPointerMove={onFabPointerMove}
          onPointerUp={onFabPointerUp}
          aria-expanded={drawerOpen}
          aria-label="Toggle RecallDSA quick log"
          className="pointer-events-auto flex items-center gap-2 rounded-full border border-zinc-700/80 bg-zinc-950/95 px-3.5 py-2 text-xs font-medium text-zinc-100 shadow-2xl backdrop-blur hover:border-emerald-500/60 transition cursor-grab active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5 text-zinc-500" />
          <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
          <span className="font-semibold tracking-tight">RecallDSA</span>
          <span
            className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
              existing
                ? dueNow
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-emerald-500/20 text-emerald-300'
                : 'bg-zinc-800 text-zinc-300'
            }`}
          >
            {existing ? (dueNow ? 'DUE' : `${existing.interval}d`) : '+ Log'}
          </span>
        </button>
      </div>
    </div>
  );
}

let mountedRoot: Root | null = null;

function mountWidget() {
  if (document.getElementById(HOST_ID)) return;
  const host = document.createElement('div');
  host.id = HOST_ID;
  document.documentElement.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });
  const styleEl = document.createElement('style');
  styleEl.textContent = contentCss;
  shadow.appendChild(styleEl);

  const appContainer = document.createElement('div');
  shadow.appendChild(appContainer);

  mountedRoot = createRoot(appContainer);
  mountedRoot.render(
    <React.StrictMode>
      <QuickLogWidget />
    </React.StrictMode>
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountWidget, { once: true });
} else {
  mountWidget();
}
