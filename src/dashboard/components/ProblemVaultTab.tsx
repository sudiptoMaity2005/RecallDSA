import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { PATTERN_CHIPS } from '../../core/constants';
import { parseProblemUrl } from '../../core/parsers';
import { isDue } from '../../core/sm2';
import type { CombinedProblem, Platform } from '../../core/types';

interface ProblemVaultTabProps {
  problems: CombinedProblem[];
  onSaveProblem: (
    input: Partial<CombinedProblem> & {
      id: string;
      platform: Platform;
      title: string;
      url: string;
    }
  ) => Promise<void>;
  onDeleteProblem: (id: string) => Promise<void>;
}

export function ProblemVaultTab({
  problems,
  onSaveProblem,
  onDeleteProblem,
}: ProblemVaultTabProps) {
  const [query, setQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'all' | Platform>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('all');
  const [patternFilter, setPatternFilter] = useState<string>('all');
  const [dueFilter, setDueFilter] = useState<'all' | 'due' | 'learning' | 'mastered'>('all');

  const [editing, setEditing] = useState<CombinedProblem | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const [formUrl, setFormUrl] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formDifficulty, setFormDifficulty] = useState('');
  const [formPatterns, setFormPatterns] = useState<string[]>([]);
  const [formAha, setFormAha] = useState('');
  const [formMistake, setFormMistake] = useState('');
  const [formTime, setFormTime] = useState('');
  const [formSpace, setFormSpace] = useState('');
  const [formSnippet, setFormSnippet] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (editing || isAdding) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [editing, isAdding]);

  const openEdit = (p: CombinedProblem) => {
    setIsAdding(false);
    setEditing(p);
    setFormUrl(p.url);
    setFormTitle(p.title);
    setFormDifficulty(p.difficulty);
    setFormPatterns(p.patterns);
    setFormAha(p.ahaNote);
    setFormMistake(p.mistakeNote);
    setFormTime(p.timeComplexity);
    setFormSpace(p.spaceComplexity);
    setFormSnippet(p.codeSnippet);
    setFormError(null);
  };

  const openAdd = () => {
    setEditing(null);
    setIsAdding(true);
    setFormUrl('');
    setFormTitle('');
    setFormDifficulty('Medium');
    setFormPatterns([]);
    setFormAha('');
    setFormMistake('');
    setFormTime('');
    setFormSpace('');
    setFormSnippet('');
    setFormError(null);
  };

  const closeModal = () => {
    setEditing(null);
    setIsAdding(false);
    setFormError(null);
  };

  const toggleFormPattern = (tag: string) => {
    setFormPatterns((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (editing) {
      setSaving(true);
      try {
        await onSaveProblem({
          ...editing,
          title: formTitle.trim() || editing.title,
          difficulty: formDifficulty.trim() || editing.difficulty,
          patterns: formPatterns,
          ahaNote: formAha,
          mistakeNote: formMistake,
          timeComplexity: formTime.trim(),
          spaceComplexity: formSpace.trim(),
          codeSnippet: formSnippet,
        });
        closeModal();
      } finally {
        setSaving(false);
      }
      return;
    }

    const parsed = parseProblemUrl(formUrl.trim());
    if (!parsed) {
      setFormError('Enter a valid LeetCode (/problems/...) or Codeforces problem URL.');
      return;
    }

    setSaving(true);
    try {
      await onSaveProblem({
        id: parsed.id,
        platform: parsed.platform,
        title: formTitle.trim() || parsed.title,
        url: parsed.url,
        difficulty: formDifficulty.trim() || parsed.difficulty,
        patterns: formPatterns,
        ahaNote: formAha,
        mistakeNote: formMistake,
        timeComplexity: formTime.trim(),
        spaceComplexity: formSpace.trim(),
        codeSnippet: formSnippet,
      });
      closeModal();
    } finally {
      setSaving(false);
    }
  };

  const difficulties = useMemo(() => {
    const set = new Set<string>();
    for (const p of problems) {
      if (p.difficulty) set.add(p.difficulty);
    }
    return Array.from(set).sort();
  }, [problems]);

  const now = new Date();
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return problems.filter((p) => {
      if (platformFilter !== 'all' && p.platform !== platformFilter) return false;
      if (difficultyFilter !== 'all' && p.difficulty !== difficultyFilter) return false;
      if (patternFilter !== 'all' && !p.patterns.includes(patternFilter)) return false;

      if (dueFilter === 'due' && !isDue(p.nextReviewAt, now)) return false;
      if (dueFilter === 'learning' && p.status !== 'learning') return false;
      if (dueFilter === 'mastered' && p.status !== 'mastered') return false;

      if (q) {
        const hay = `${p.title} ${p.id} ${p.ahaNote} ${p.patterns.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [problems, query, platformFilter, difficultyFilter, patternFilter, dueFilter]);

  return (
    <div className="space-y-4">
      {/* Search & Filter Controls */}
      <search>
        <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
          <div className="flex-1 min-w-[220px]">
            <label htmlFor="vault-search" className="block text-[11px] font-medium text-zinc-400 mb-1">
              Search Problems or Aha! Notes
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
              <input
                id="vault-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Two Sum, monotonic stack, 1950C..."
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 pl-9 pr-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="vault-platform" className="block text-[11px] font-medium text-zinc-400 mb-1">
              Platform
            </label>
            <select
              id="vault-platform"
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value as 'all' | Platform)}
              className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
            >
              <option value="all">All Platforms</option>
              <option value="leetcode">LeetCode</option>
              <option value="codeforces">Codeforces</option>
            </select>
          </div>

          <div>
            <label htmlFor="vault-diff" className="block text-[11px] font-medium text-zinc-400 mb-1">
              Difficulty
            </label>
            <select
              id="vault-diff"
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value)}
              className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
            >
              <option value="all">All</option>
              {difficulties.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="vault-pattern" className="block text-[11px] font-medium text-zinc-400 mb-1">
              Pattern
            </label>
            <select
              id="vault-pattern"
              value={patternFilter}
              onChange={(e) => setPatternFilter(e.target.value)}
              className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
            >
              <option value="all">All Patterns</option>
              {PATTERN_CHIPS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="vault-due" className="block text-[11px] font-medium text-zinc-400 mb-1">
              Status
            </label>
            <select
              id="vault-due"
              value={dueFilter}
              onChange={(e) =>
                setDueFilter(e.target.value as 'all' | 'due' | 'learning' | 'mastered')
              }
              className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
            >
              <option value="all">All Status</option>
              <option value="due">Due Now</option>
              <option value="learning">Learning</option>
              <option value="mastered">Mastered</option>
            </select>
          </div>

          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add Problem
          </button>
        </div>
      </search>

      {/* Semantic Scrollable Data Table */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="vault-table-caption"
        className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900/40"
      >
        <table className="w-full border-collapse text-left text-xs">
          <caption id="vault-table-caption" className="sr-only">
            Saved DSA problems and spaced repetition schedules
          </caption>
          <thead className="bg-zinc-900/90 text-[11px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">Problem</th>
              <th scope="col" className="px-3 py-3 font-semibold">Platform</th>
              <th scope="col" className="px-3 py-3 font-semibold">Difficulty</th>
              <th scope="col" className="px-3 py-3 font-semibold">Patterns</th>
              <th scope="col" className="px-3 py-3 font-semibold">Next Review</th>
              <th scope="col" className="px-3 py-3 font-semibold">SM-2</th>
              <th scope="col" className="px-4 py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-sm text-zinc-400">
                  No matching problems found.
                </td>
              </tr>
            ) : (
              filtered.map((p) => {
                const due = isDue(p.nextReviewAt, now);
                return (
                  <tr key={p.id} className="hover:bg-zinc-900/60 transition">
                    <td className="px-4 py-3 max-w-[280px]">
                      <div className="flex items-center gap-2">
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate font-semibold text-zinc-100 hover:text-emerald-400 transition inline-flex items-center gap-1"
                        >
                          <span className="truncate">{p.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                        </a>
                      </div>
                      {p.ahaNote && (
                        <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                          {p.ahaNote}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px]">
                      <span className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-emerald-400">
                        {p.platform === 'leetcode' ? 'LC' : 'CF'}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-zinc-300">
                      {p.difficulty}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1 max-w-[220px]">
                        {p.patterns.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                          >
                            {tag}
                          </span>
                        ))}
                        {p.patterns.length > 3 && (
                          <span className="font-mono text-[10px] text-zinc-500">
                            +{p.patterns.length - 3}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px]">
                      {due ? (
                        <span className="rounded border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                          Due now
                        </span>
                      ) : (
                        <span className="text-zinc-300">
                          {new Date(p.nextReviewAt).toLocaleDateString()}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-zinc-400">
                      {p.interval}d · {p.ease.toFixed(2)} · {p.status}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Edit ${p.title}`}
                          onClick={() => openEdit(p)}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${p.title}`}
                          onClick={() => {
                            if (window.confirm(`Delete "${p.title}" from RecallDSA?`)) {
                              void onDeleteProblem(p.id);
                            }
                          }}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Native <dialog> Modal for Add / Edit */}
      <dialog
        ref={dialogRef}
        onCancel={closeModal}
        aria-labelledby="vault-modal-title"
        className="m-auto w-full max-w-xl rounded-2xl border border-zinc-800 bg-zinc-950 p-0 text-zinc-100 shadow-2xl backdrop:bg-black/75"
      >
        <form onSubmit={(e) => void handleSubmitModal(e)} className="p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
            <h2 id="vault-modal-title" className="text-base font-semibold text-zinc-50">
              {editing ? `Edit: ${editing.title}` : 'Add Problem Manually'}
            </h2>
            <button
              type="button"
              aria-label="Close modal"
              onClick={closeModal}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {!editing && (
            <div>
              <label htmlFor="modal-url" className="block font-medium text-zinc-300 mb-1">
                Problem URL <span aria-hidden="true">*</span>
              </label>
              <input
                id="modal-url"
                type="url"
                required
                value={formUrl}
                onChange={(e) => setFormUrl(e.target.value)}
                placeholder="https://leetcode.com/problems/two-sum/"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
              />
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label htmlFor="modal-title" className="block font-medium text-zinc-300 mb-1">
                Title
              </label>
              <input
                id="modal-title"
                type="text"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="Auto-derived from URL if blank"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
              />
            </div>
            <div>
              <label htmlFor="modal-diff" className="block font-medium text-zinc-300 mb-1">
                Difficulty / Rating
              </label>
              <input
                id="modal-diff"
                type="text"
                value={formDifficulty}
                onChange={(e) => setFormDifficulty(e.target.value)}
                placeholder="Medium or 1400"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
              />
            </div>
          </div>

          <div>
            <span className="block font-medium text-zinc-300 mb-1.5">Patterns</span>
            <div className="flex flex-wrap gap-1.5">
              {PATTERN_CHIPS.map((chip) => {
                const active = formPatterns.includes(chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleFormPattern(chip)}
                    className={`rounded-md border px-2 py-1 font-mono text-[11px] transition cursor-pointer ${
                      active
                        ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="modal-aha" className="block font-medium text-zinc-300 mb-1">
              Aha! / Key Trick Note
            </label>
            <textarea
              id="modal-aha"
              rows={2}
              value={formAha}
              onChange={(e) => setFormAha(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
            />
          </div>

          <div>
            <label htmlFor="modal-mistake" className="block font-medium text-zinc-300 mb-1">
              Mistake / Edge Cases
            </label>
            <textarea
              id="modal-mistake"
              rows={2}
              value={formMistake}
              onChange={(e) => setFormMistake(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="modal-time" className="block font-medium text-zinc-300 mb-1">
                Time Complexity
              </label>
              <input
                id="modal-time"
                type="text"
                value={formTime}
                onChange={(e) => setFormTime(e.target.value)}
                placeholder="O(n)"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
              />
            </div>
            <div>
              <label htmlFor="modal-space" className="block font-medium text-zinc-300 mb-1">
                Space Complexity
              </label>
              <input
                id="modal-space"
                type="text"
                value={formSpace}
                onChange={(e) => setFormSpace(e.target.value)}
                placeholder="O(1)"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="modal-snippet" className="block font-medium text-zinc-300 mb-1">
              Code Snippet (Optional)
            </label>
            <textarea
              id="modal-snippet"
              rows={3}
              value={formSnippet}
              onChange={(e) => setFormSnippet(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-zinc-100"
            />
          </div>

          {formError && (
            <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-300">
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-zinc-800">
            <button
              type="button"
              onClick={closeModal}
              className="rounded-xl border border-zinc-700 px-4 py-2 text-zinc-300 hover:bg-zinc-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-emerald-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-emerald-400 cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Problem'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
