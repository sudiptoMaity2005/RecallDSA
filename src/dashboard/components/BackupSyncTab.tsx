import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Github,
  HardDrive,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { pushProblemToGitHub, testGitHubConnection } from '../../core/githubSync';
import type {
  CombinedProblem,
  GitHubConfig,
  ImportMode,
  StorageQuotaInfo,
} from '../../core/types';

interface BackupSyncTabProps {
  problems: CombinedProblem[];
  quota: StorageQuotaInfo | null;
  githubConfig: GitHubConfig;
  onExportJson: () => Promise<string>;
  onImportJson: (json: string, mode: ImportMode) => Promise<{ importedCount: number; totalCount: number }>;
  onSaveGitHubConfig: (config: GitHubConfig) => Promise<void>;
}

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function BackupSyncTab({
  problems,
  quota,
  githubConfig,
  onExportJson,
  onImportJson,
  onSaveGitHubConfig,
}: BackupSyncTabProps) {
  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [importStatus, setImportStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [ghEnabled, setGhEnabled] = useState(githubConfig.enabled);
  const [ghToken, setGhToken] = useState(githubConfig.token);
  const [ghRepo, setGhRepo] = useState(githubConfig.repo);
  const [ghBranch, setGhBranch] = useState(githubConfig.branch || 'main');
  const [showToken, setShowToken] = useState(false);
  const [ghStatus, setGhStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testingGh, setTestingGh] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);

  const handleDownloadBackup = async () => {
    const json = await onExportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `RecallDSA-backup-${dateStamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await onImportJson(text, importMode);
      setImportStatus({
        ok: true,
        msg: `Imported ${res.importedCount} problems (${importMode}). Vault now has ${res.totalCount} problems.`,
      });
    } catch (err) {
      setImportStatus({
        ok: false,
        msg: `Import failed: ${(err as Error).message}`,
      });
    } finally {
      e.target.value = '';
    }
  };

  const currentGhConfig = (): GitHubConfig => ({
    enabled: ghEnabled,
    token: ghToken.trim(),
    repo: ghRepo.trim(),
    branch: ghBranch.trim() || 'main',
    lastSyncedAt: githubConfig.lastSyncedAt,
  });

  const handleSaveGh = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveGitHubConfig(currentGhConfig());
    setGhStatus({ ok: true, msg: 'GitHub settings saved locally (never synced).' });
  };

  const handleTestGh = async () => {
    setTestingGh(true);
    setGhStatus(null);
    try {
      const res = await testGitHubConnection(currentGhConfig());
      setGhStatus({ ok: res.ok, msg: res.message });
    } catch (err) {
      setGhStatus({ ok: false, msg: (err as Error).message });
    } finally {
      setTestingGh(false);
    }
  };

  const handleSyncAll = async () => {
    const cfg = currentGhConfig();
    if (!cfg.token || !cfg.repo) {
      setGhStatus({ ok: false, msg: 'Enter token and repository first.' });
      return;
    }
    setSyncingAll(true);
    setGhStatus(null);
    let okCount = 0;
    try {
      for (const p of problems) {
        await pushProblemToGitHub(cfg, p);
        okCount += 1;
      }
      const updated = { ...cfg, lastSyncedAt: new Date().toISOString() };
      await onSaveGitHubConfig(updated);
      setGhStatus({ ok: true, msg: `Pushed ${okCount} Markdown notes to ${cfg.repo}.` });
    } catch (err) {
      setGhStatus({
        ok: false,
        msg: `Synced ${okCount}/${problems.length} before error: ${(err as Error).message}`,
      });
    } finally {
      setSyncingAll(false);
    }
  };

  const syncPct = quota
    ? Math.min(100, Math.round((quota.syncUsedBytes / quota.syncMaxBytes) * 100))
    : 0;
  const localPct = quota
    ? Math.min(100, Math.round((quota.localUsedBytes / quota.localMaxBytes) * 100))
    : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Storage & JSON Backup */}
      <div className="space-y-6">
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-zinc-100">
              Split-Tier ₹0 Browser Storage Meter
            </h2>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-zinc-300">Sync Tier (Schedules &amp; Metadata)</span>
                <span className="font-mono text-zinc-400">
                  {quota ? `${formatKb(quota.syncUsedBytes)} / ${formatKb(quota.syncMaxBytes)}` : '—'}
                </span>
              </div>
              <progress
                max={100}
                value={syncPct}
                className="w-full h-2 overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-zinc-950 [&::-webkit-progress-value]:bg-emerald-500"
              />
              {quota && (
                <p className="mt-1 font-mono text-[11px] text-zinc-500">
                  {quota.syncItemCount} chunks · largest item {quota.syncLargestItemBytes} / {quota.syncMaxItemBytes} B
                </p>
              )}
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-zinc-300">Local Tier (Aha! Notes, Snippets, History)</span>
                <span className="font-mono text-zinc-400">
                  {quota ? `${formatKb(quota.localUsedBytes)} / ${(quota.localMaxBytes / (1024 * 1024)).toFixed(0)} MB` : '—'}
                </span>
              </div>
              <progress
                max={100}
                value={localPct}
                className="w-full h-2 overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-zinc-950 [&::-webkit-progress-value]:bg-sky-500"
              />
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">1-Click JSON Export &amp; Import</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Full portable snapshot of all problems, notes, and SM-2 review history.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleDownloadBackup()}
              className="inline-flex items-center gap-2 rounded-xl bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 transition cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Export JSON ({problems.length})
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-100 hover:border-emerald-500/50 transition cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              Import JSON
            </button>
          </div>

          <fieldset className="flex items-center gap-4 text-xs text-zinc-300">
            <legend className="text-[11px] text-zinc-400 mb-1">Import Mode</legend>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="import-mode"
                checked={importMode === 'merge'}
                onChange={() => setImportMode('merge')}
              />
              Merge (keep existing + upsert)
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="import-mode"
                checked={importMode === 'overwrite'}
                onChange={() => setImportMode('overwrite')}
              />
              Overwrite vault
            </label>
          </fieldset>

          {importStatus && (
            <div
              role="status"
              className={`rounded-xl border px-3 py-2 text-xs ${
                importStatus.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
              }`}
            >
              {importStatus.msg}
            </div>
          )}
        </section>
      </div>

      {/* Optional User-Owned GitHub Backup */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Github className="h-4 w-4 text-zinc-200" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Optional GitHub Markdown Backup
              </h2>
              <p className="text-xs text-zinc-400">
                Pushes <code className="text-emerald-400">notes/&lt;platform&gt;/&lt;id&gt;.md</code> to your own repo. PAT is stored strictly in local storage.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveGh(e)} className="space-y-3.5 text-xs">
          <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={ghEnabled}
              onChange={(e) => setGhEnabled(e.target.checked)}
            />
            Auto-push Markdown note on problem log/review
          </label>

          <div>
            <label htmlFor="gh-repo" className="block font-medium text-zinc-300 mb-1">
              Target Repository
            </label>
            <input
              id="gh-repo"
              type="text"
              value={ghRepo}
              onChange={(e) => setGhRepo(e.target.value)}
              placeholder="username/dsa-notes"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-zinc-100"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label htmlFor="gh-token" className="block font-medium text-zinc-300 mb-1">
                GitHub Personal Access Token
              </label>
              <div className="relative">
                <input
                  id="gh-token"
                  type={showToken ? 'text' : 'password'}
                  value={ghToken}
                  onChange={(e) => setGhToken(e.target.value)}
                  placeholder="github_pat_..."
                  autoComplete="off"
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 pl-3 pr-9 py-2 font-mono text-zinc-100"
                />
                <button
                  type="button"
                  aria-pressed={showToken}
                  aria-label={showToken ? 'Hide token' : 'Show token'}
                  onClick={() => setShowToken((s) => !s)}
                  className="absolute right-2 top-2 p-0.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="gh-branch" className="block font-medium text-zinc-300 mb-1">
                Branch
              </label>
              <input
                id="gh-branch"
                type="text"
                value={ghBranch}
                onChange={(e) => setGhBranch(e.target.value)}
                placeholder="main"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-zinc-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="submit"
              className="rounded-xl bg-emerald-500 px-3.5 py-2 font-semibold text-zinc-950 hover:bg-emerald-400 transition cursor-pointer"
            >
              Save Settings
            </button>
            <button
              type="button"
              disabled={testingGh}
              onClick={() => void handleTestGh()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 font-medium text-zinc-100 hover:border-emerald-500/50 transition cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {testingGh ? 'Testing…' : 'Test Connection'}
            </button>
            <button
              type="button"
              disabled={syncingAll || problems.length === 0}
              onClick={() => void handleSyncAll()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 font-medium text-zinc-100 hover:border-sky-500/50 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
              {syncingAll ? 'Syncing…' : `Sync All (${problems.length})`}
            </button>
          </div>

          {ghStatus && (
            <div
              role="status"
              className={`rounded-xl border px-3 py-2 text-xs ${
                ghStatus.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
              }`}
            >
              {ghStatus.msg}
            </div>
          )}

          {githubConfig.lastSyncedAt && (
            <p className="font-mono text-[11px] text-zinc-500">
              Last full sync: {new Date(githubConfig.lastSyncedAt).toLocaleString()}
            </p>
          )}
        </form>
      </section>
    </div>
  );
}
