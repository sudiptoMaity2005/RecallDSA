import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  DatabaseBackup,
  Flame,
  Layers,
  Sparkles,
} from 'lucide-react';
import { computeRevisionStreak } from '../core/analytics';
import { browserApi } from '../core/browserApi';
import { pushProblemToGitHub } from '../core/githubSync';
import { isDue } from '../core/sm2';
import { storageRepo } from '../core/storage';
import type {
  CombinedProblem,
  GitHubConfig,
  ImportMode,
  Platform,
  Rating,
  StorageQuotaInfo,
} from '../core/types';
import { AnalyticsTab } from './components/AnalyticsTab';
import { BackupSyncTab } from './components/BackupSyncTab';
import { ProblemVaultTab } from './components/ProblemVaultTab';
import { ReviewQueueTab } from './components/ReviewQueueTab';

type DashboardTabId = 'queue' | 'vault' | 'analytics' | 'backup';

const TABS: Array<{ id: DashboardTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'queue', label: 'Review Queue', icon: Layers },
  { id: 'vault', label: 'Problem Vault', icon: BookOpen },
  { id: 'analytics', label: 'Analytics & Heatmap', icon: BarChart3 },
  { id: 'backup', label: 'Backup & Sync', icon: DatabaseBackup },
];

export function DashboardApp() {
  const [activeTab, setActiveTab] = useState<DashboardTabId>('queue');
  const [problems, setProblems] = useState<CombinedProblem[]>([]);
  const [quota, setQuota] = useState<StorageQuotaInfo | null>(null);
  const [githubConfig, setGithubConfig] = useState<GitHubConfig>({
    enabled: false,
    token: '',
    repo: '',
    branch: 'main',
  });
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const [all, q, gh] = await Promise.all([
      storageRepo.getAllProblems(),
      storageRepo.getStorageQuotaUsage(),
      storageRepo.getGitHubConfig(),
    ]);
    setProblems(all);
    setQuota(q);
    setGithubConfig(gh);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    const listener = () => {
      void refresh();
    };
    browserApi.storage.onChanged.addListener(listener);
    return () => browserApi.storage.onChanged.removeListener(listener);
  }, [refresh]);

  const handleRate = async (id: string, rating: Rating) => {
    const updated = await storageRepo.rateProblem(id, rating);
    if (githubConfig.enabled && githubConfig.token && githubConfig.repo) {
      await pushProblemToGitHub(githubConfig, updated).catch(() => undefined);
    }
    await refresh();
  };

  const handleSaveProblem = async (
    input: Partial<CombinedProblem> & {
      id: string;
      platform: Platform;
      title: string;
      url: string;
    }
  ) => {
    const saved = await storageRepo.upsertProblem(input);
    if (githubConfig.enabled && githubConfig.token && githubConfig.repo) {
      await pushProblemToGitHub(githubConfig, saved).catch(() => undefined);
    }
    await refresh();
  };

  const handleDeleteProblem = async (id: string) => {
    await storageRepo.deleteProblem(id);
    await refresh();
  };

  const handleImportJson = async (json: string, mode: ImportMode) => {
    const res = await storageRepo.importBackupJson(json, mode);
    await refresh();
    return res;
  };

  const handleSaveGitHubConfig = async (config: GitHubConfig) => {
    await storageRepo.saveGitHubConfig(config);
    await refresh();
  };

  const now = new Date();
  const dueCount = problems.filter((p) => isDue(p.nextReviewAt, now)).length;
  const streak = computeRevisionStreak(problems, now);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.findIndex((t) => t.id === activeTab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveTab(TABS[(idx + 1) % TABS.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTab(TABS[(idx - 1 + TABS.length) % TABS.length].id);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveTab(TABS[0].id);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveTab(TABS[TABS.length - 1].id);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <header className="border-b border-zinc-800/90 bg-zinc-900/40 backdrop-blur">
        <div className="mx-auto max-w-6xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/10">
              <Sparkles className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-zinc-50 leading-none">
                RecallDSA
              </h1>
              <p className="mt-1 text-xs text-zinc-400">
                Local-first DSA retention · ₹0 backend · LeetCode &amp; Codeforces
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 font-mono text-xs font-semibold text-amber-300">
              <Flame className="h-3.5 w-3.5 text-amber-400" />
              {streak}d streak
            </div>
            <div className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 font-mono text-xs font-semibold text-emerald-300">
              {dueCount} due today
            </div>
          </div>
        </div>

        {/* Accessible Single-Row Tablist */}
        <nav aria-label="Dashboard sections" className="mx-auto max-w-6xl px-6">
          <div
            role="tablist"
            aria-label="RecallDSA Views"
            onKeyDown={handleTabKeyDown}
            className="flex overflow-x-auto gap-1"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative shrink-0 inline-flex items-center gap-2 px-4 py-3 text-xs font-semibold transition cursor-pointer ${
                    selected
                      ? 'text-emerald-400 after:content-[""] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-emerald-400'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                  {tab.id === 'queue' && dueCount > 0 && (
                    <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                      {dueCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-6 py-6">
        {loading ? (
          <div className="py-20 text-center text-sm text-zinc-400">Loading RecallDSA vault…</div>
        ) : (
          <>
            <div role="tabpanel" aria-labelledby="tab-queue" hidden={activeTab !== 'queue'}>
              {activeTab === 'queue' && (
                <ReviewQueueTab problems={problems} onRate={handleRate} />
              )}
            </div>

            <div role="tabpanel" aria-labelledby="tab-vault" hidden={activeTab !== 'vault'}>
              {activeTab === 'vault' && (
                <ProblemVaultTab
                  problems={problems}
                  onSaveProblem={handleSaveProblem}
                  onDeleteProblem={handleDeleteProblem}
                />
              )}
            </div>

            <div role="tabpanel" aria-labelledby="tab-analytics" hidden={activeTab !== 'analytics'}>
              {activeTab === 'analytics' && <AnalyticsTab problems={problems} />}
            </div>

            <div role="tabpanel" aria-labelledby="tab-backup" hidden={activeTab !== 'backup'}>
              {activeTab === 'backup' && (
                <BackupSyncTab
                  problems={problems}
                  quota={quota}
                  githubConfig={githubConfig}
                  onExportJson={() => storageRepo.exportBackupJson()}
                  onImportJson={handleImportJson}
                  onSaveGitHubConfig={handleSaveGitHubConfig}
                />
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
