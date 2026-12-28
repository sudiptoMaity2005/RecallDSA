import { browserApi, type StorageAreaWrapper } from './browserApi';
import {
  LOCAL_GITHUB_KEY,
  LOCAL_NOTES_KEY,
  LOCAL_QUOTA_BYTES,
  SYNC_CHUNK_PREFIX,
  SYNC_CHUNK_TARGET_BYTES,
  SYNC_MAX_ITEMS,
  SYNC_META_KEY,
  SYNC_QUOTA_BYTES,
  SYNC_QUOTA_BYTES_PER_ITEM,
} from './constants';
import { createInitialScheduleState, scheduleReview } from './sm2';
import type {
  BackupPayload,
  CombinedProblem,
  GitHubConfig,
  ImportMode,
  Platform,
  ProblemNotes,
  ProblemSchedule,
  ProblemStatus,
  Rating,
  ReviewLogEntry,
  StorageQuotaInfo,
} from './types';

export interface StorageBackend {
  sync: StorageAreaWrapper;
  local: StorageAreaWrapper;
}

const defaultBackend: StorageBackend = {
  sync: browserApi.storage.sync,
  local: browserApi.storage.local,
};

interface CompactSyncRecord {
  id: string;
  p: 'lc' | 'cf';
  t: string;
  u: string;
  d: string;
  g: string[];
  nr: string;
  iv: number;
  e: number;
  r: number;
  l: number;
  s: ProblemStatus;
  ca: string;
  lr?: string;
}

interface SyncMeta {
  v: 1;
  chunks: number;
}

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function serializedEntryBytes(key: string, value: unknown): number {
  return utf8ByteLength(JSON.stringify({ [key]: value }));
}

function toCompact(s: ProblemSchedule): CompactSyncRecord {
  return {
    id: s.id,
    p: s.platform === 'leetcode' ? 'lc' : 'cf',
    t: s.title,
    u: s.url,
    d: s.difficulty,
    g: s.patterns,
    nr: s.nextReviewAt,
    iv: s.interval,
    e: s.ease,
    r: s.reps,
    l: s.lapses,
    s: s.status,
    ca: s.createdAt,
    ...(s.lastReviewedAt ? { lr: s.lastReviewedAt } : {}),
  };
}

function fromCompact(c: CompactSyncRecord): ProblemSchedule {
  return {
    id: c.id,
    platform: c.p === 'lc' ? 'leetcode' : 'codeforces',
    title: c.t,
    url: c.u,
    difficulty: c.d,
    patterns: Array.isArray(c.g) ? c.g : [],
    nextReviewAt: c.nr,
    interval: c.iv,
    ease: c.e,
    reps: c.r,
    lapses: c.l,
    status: c.s,
    createdAt: c.ca,
    ...(c.lr ? { lastReviewedAt: c.lr } : {}),
  };
}

export function chunkSyncSchedules(
  schedules: ProblemSchedule[],
  maxChunkBytes: number = SYNC_CHUNK_TARGET_BYTES
): Record<string, unknown> {
  const compactList = schedules.map(toCompact);
  const chunks: CompactSyncRecord[][] = [];
  let current: CompactSyncRecord[] = [];

  for (const item of compactList) {
    const candidate = [...current, item];
    const chunkKey = `${SYNC_CHUNK_PREFIX}${chunks.length}`;
    if (current.length > 0 && serializedEntryBytes(chunkKey, candidate) > maxChunkBytes) {
      chunks.push(current);
      current = [item];
      const nextKey = `${SYNC_CHUNK_PREFIX}${chunks.length}`;
      if (serializedEntryBytes(nextKey, current) > SYNC_QUOTA_BYTES_PER_ITEM) {
        throw new Error(`Problem "${item.id}" exceeds per-item storage.sync 8 KB quota.`);
      }
    } else {
      if (serializedEntryBytes(chunkKey, candidate) > SYNC_QUOTA_BYTES_PER_ITEM) {
        throw new Error(`Problem "${item.id}" exceeds per-item storage.sync 8 KB quota.`);
      }
      current = candidate;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  const payload: Record<string, unknown> = {
    [SYNC_META_KEY]: { v: 1, chunks: chunks.length } satisfies SyncMeta,
  };
  chunks.forEach((chunk, index) => {
    payload[`${SYNC_CHUNK_PREFIX}${index}`] = chunk;
  });

  const totalBytes = Object.entries(payload).reduce(
    (sum, [k, v]) => sum + serializedEntryBytes(k, v),
    0
  );
  if (totalBytes > SYNC_QUOTA_BYTES) {
    throw new Error(
      `Total storage.sync quota exceeded (${totalBytes} / ${SYNC_QUOTA_BYTES} bytes). Export backup or archive older problems.`
    );
  }
  if (Object.keys(payload).length > SYNC_MAX_ITEMS) {
    throw new Error(`storage.sync max item count (${SYNC_MAX_ITEMS}) exceeded.`);
  }

  return payload;
}

async function readSyncSchedules(backend: StorageBackend): Promise<ProblemSchedule[]> {
  const allSync = await backend.sync.get(null);
  const meta = allSync[SYNC_META_KEY] as SyncMeta | undefined;
  const schedules: ProblemSchedule[] = [];

  if (meta && typeof meta.chunks === 'number') {
    for (let i = 0; i < meta.chunks; i++) {
      const rawChunk = allSync[`${SYNC_CHUNK_PREFIX}${i}`];
      if (Array.isArray(rawChunk)) {
        for (const item of rawChunk) {
          if (item && typeof item === 'object' && 'id' in item) {
            schedules.push(fromCompact(item as CompactSyncRecord));
          }
        }
      }
    }
  }

  return schedules;
}

async function writeSyncSchedules(backend: StorageBackend, schedules: ProblemSchedule[]): Promise<void> {
  const existing = await backend.sync.get(null);
  const prevChunkKeys = Object.keys(existing).filter((k) => k.startsWith(SYNC_CHUNK_PREFIX));
  const nextPayload = chunkSyncSchedules(schedules);
  const nextKeys = new Set(Object.keys(nextPayload));

  await backend.sync.set(nextPayload);

  const staleKeys = prevChunkKeys.filter((k) => !nextKeys.has(k));
  if (staleKeys.length > 0) {
    await backend.sync.remove(staleKeys);
  }
}

async function readNotesMap(backend: StorageBackend): Promise<Record<string, ProblemNotes>> {
  const data = await backend.local.get(LOCAL_NOTES_KEY);
  const map = data[LOCAL_NOTES_KEY];
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    return {};
  }
  return map as Record<string, ProblemNotes>;
}

async function writeNotesMap(
  backend: StorageBackend,
  notesMap: Record<string, ProblemNotes>
): Promise<void> {
  await backend.local.set({ [LOCAL_NOTES_KEY]: notesMap });
}

function emptyNotes(id: string): ProblemNotes {
  return {
    id,
    ahaNote: '',
    mistakeNote: '',
    timeComplexity: '',
    spaceComplexity: '',
    codeSnippet: '',
    reviewHistory: [],
  };
}

export function createStorageRepository(backend: StorageBackend = defaultBackend) {
  async function getAllProblems(): Promise<CombinedProblem[]> {
    const [schedules, notesMap] = await Promise.all([
      readSyncSchedules(backend),
      readNotesMap(backend),
    ]);

    return schedules.map((s) => {
      const notes = notesMap[s.id] ?? emptyNotes(s.id);
      return {
        ...s,
        ...notes,
        id: s.id,
        reviewHistory: Array.isArray(notes.reviewHistory) ? notes.reviewHistory : [],
      };
    });
  }

  async function getProblem(id: string): Promise<CombinedProblem | null> {
    const all = await getAllProblems();
    return all.find((p) => p.id === id) ?? null;
  }

  async function upsertProblem(
    input: Partial<CombinedProblem> & {
      id: string;
      platform: Platform;
      title: string;
      url: string;
    },
    now: Date = new Date()
  ): Promise<CombinedProblem> {
    const [schedules, notesMap] = await Promise.all([
      readSyncSchedules(backend),
      readNotesMap(backend),
    ]);

    const existingSchedule = schedules.find((s) => s.id === input.id);
    const existingNotes = notesMap[input.id] ?? emptyNotes(input.id);
    const initial = createInitialScheduleState(now);

    const nextSchedule: ProblemSchedule = {
      id: input.id,
      platform: input.platform,
      title: input.title,
      url: input.url,
      difficulty: input.difficulty ?? existingSchedule?.difficulty ?? 'Unknown',
      patterns: input.patterns ?? existingSchedule?.patterns ?? [],
      nextReviewAt: input.nextReviewAt ?? existingSchedule?.nextReviewAt ?? initial.nextReviewAt,
      interval: input.interval ?? existingSchedule?.interval ?? initial.interval,
      ease: input.ease ?? existingSchedule?.ease ?? initial.ease,
      reps: input.reps ?? existingSchedule?.reps ?? initial.reps,
      lapses: input.lapses ?? existingSchedule?.lapses ?? initial.lapses,
      status: input.status ?? existingSchedule?.status ?? initial.status,
      createdAt: input.createdAt ?? existingSchedule?.createdAt ?? now.toISOString(),
      ...(input.lastReviewedAt ?? existingSchedule?.lastReviewedAt
        ? { lastReviewedAt: input.lastReviewedAt ?? existingSchedule?.lastReviewedAt }
        : {}),
    };

    const nextNotes: ProblemNotes = {
      id: input.id,
      ahaNote: input.ahaNote ?? existingNotes.ahaNote,
      mistakeNote: input.mistakeNote ?? existingNotes.mistakeNote,
      timeComplexity: input.timeComplexity ?? existingNotes.timeComplexity,
      spaceComplexity: input.spaceComplexity ?? existingNotes.spaceComplexity,
      codeSnippet: input.codeSnippet ?? existingNotes.codeSnippet,
      reviewHistory: input.reviewHistory ?? existingNotes.reviewHistory,
    };

    const nextSchedules = existingSchedule
      ? schedules.map((s) => (s.id === input.id ? nextSchedule : s))
      : [...schedules, nextSchedule];

    notesMap[input.id] = nextNotes;

    await Promise.all([
      writeSyncSchedules(backend, nextSchedules),
      writeNotesMap(backend, notesMap),
    ]);

    return { ...nextSchedule, ...nextNotes };
  }

  async function rateProblem(
    id: string,
    rating: Rating,
    now: Date = new Date()
  ): Promise<CombinedProblem> {
    const existing = await getProblem(id);
    if (!existing) {
      throw new Error(`Problem "${id}" not found.`);
    }

    const updatedSchedule = scheduleReview(
      {
        nextReviewAt: existing.nextReviewAt,
        interval: existing.interval,
        ease: existing.ease,
        reps: existing.reps,
        lapses: existing.lapses,
        status: existing.status,
        lastReviewedAt: existing.lastReviewedAt,
      },
      rating,
      now
    );

    const logEntry: ReviewLogEntry = {
      reviewedAt: now.toISOString(),
      rating,
      intervalBefore: existing.interval,
      intervalAfter: updatedSchedule.interval,
      easeAfter: updatedSchedule.ease,
    };

    return upsertProblem(
      {
        ...existing,
        ...updatedSchedule,
        reviewHistory: [...existing.reviewHistory, logEntry],
      },
      now
    );
  }

  async function deleteProblem(id: string): Promise<void> {
    const [schedules, notesMap] = await Promise.all([
      readSyncSchedules(backend),
      readNotesMap(backend),
    ]);
    const nextSchedules = schedules.filter((s) => s.id !== id);
    delete notesMap[id];

    await Promise.all([
      writeSyncSchedules(backend, nextSchedules),
      writeNotesMap(backend, notesMap),
    ]);
  }

  async function exportBackupJson(now: Date = new Date()): Promise<string> {
    const problems = await getAllProblems();
    const payload: BackupPayload = {
      version: 1,
      exportedAt: now.toISOString(),
      problems,
    };
    return JSON.stringify(payload, null, 2);
  }

  async function importBackupJson(
    rawJson: string,
    mode: ImportMode = 'merge'
  ): Promise<{ importedCount: number; totalCount: number }> {
    const validated = validateBackupPayload(rawJson);

    if (mode === 'overwrite') {
      const schedules: ProblemSchedule[] = validated.problems.map((p) => ({
        id: p.id,
        platform: p.platform,
        title: p.title,
        url: p.url,
        difficulty: p.difficulty,
        patterns: p.patterns,
        nextReviewAt: p.nextReviewAt,
        interval: p.interval,
        ease: p.ease,
        reps: p.reps,
        lapses: p.lapses,
        status: p.status,
        createdAt: p.createdAt,
        ...(p.lastReviewedAt ? { lastReviewedAt: p.lastReviewedAt } : {}),
      }));

      const notesMap: Record<string, ProblemNotes> = {};
      for (const p of validated.problems) {
        notesMap[p.id] = {
          id: p.id,
          ahaNote: p.ahaNote,
          mistakeNote: p.mistakeNote,
          timeComplexity: p.timeComplexity,
          spaceComplexity: p.spaceComplexity,
          codeSnippet: p.codeSnippet,
          reviewHistory: p.reviewHistory,
        };
      }

      await Promise.all([
        writeSyncSchedules(backend, schedules),
        writeNotesMap(backend, notesMap),
      ]);

      return {
        importedCount: validated.problems.length,
        totalCount: validated.problems.length,
      };
    }

    const existing = await getAllProblems();
    const mergedMap = new Map<string, CombinedProblem>();
    for (const p of existing) {
      mergedMap.set(p.id, p);
    }
    for (const incoming of validated.problems) {
      mergedMap.set(incoming.id, incoming);
    }

    const mergedList = Array.from(mergedMap.values());
    const schedules: ProblemSchedule[] = mergedList.map((p) => ({
      id: p.id,
      platform: p.platform,
      title: p.title,
      url: p.url,
      difficulty: p.difficulty,
      patterns: p.patterns,
      nextReviewAt: p.nextReviewAt,
      interval: p.interval,
      ease: p.ease,
      reps: p.reps,
      lapses: p.lapses,
      status: p.status,
      createdAt: p.createdAt,
      ...(p.lastReviewedAt ? { lastReviewedAt: p.lastReviewedAt } : {}),
    }));

    const notesMap: Record<string, ProblemNotes> = {};
    for (const p of mergedList) {
      notesMap[p.id] = {
        id: p.id,
        ahaNote: p.ahaNote,
        mistakeNote: p.mistakeNote,
        timeComplexity: p.timeComplexity,
        spaceComplexity: p.spaceComplexity,
        codeSnippet: p.codeSnippet,
        reviewHistory: p.reviewHistory,
      };
    }

    await Promise.all([
      writeSyncSchedules(backend, schedules),
      writeNotesMap(backend, notesMap),
    ]);

    return {
      importedCount: validated.problems.length,
      totalCount: mergedList.length,
    };
  }

  async function getStorageQuotaUsage(): Promise<StorageQuotaInfo> {
    const [syncAll, localAll] = await Promise.all([
      backend.sync.get(null),
      backend.local.get(null),
    ]);

    let syncUsedBytes = 0;
    let syncLargestItemBytes = 0;
    const syncEntries = Object.entries(syncAll);
    for (const [k, v] of syncEntries) {
      const bytes = serializedEntryBytes(k, v);
      syncUsedBytes += bytes;
      if (bytes > syncLargestItemBytes) syncLargestItemBytes = bytes;
    }

    let localUsedBytes = 0;
    for (const [k, v] of Object.entries(localAll)) {
      localUsedBytes += serializedEntryBytes(k, v);
    }

    return {
      syncUsedBytes,
      syncMaxBytes: SYNC_QUOTA_BYTES,
      syncItemCount: syncEntries.length,
      syncMaxItems: SYNC_MAX_ITEMS,
      syncLargestItemBytes,
      syncMaxItemBytes: SYNC_QUOTA_BYTES_PER_ITEM,
      localUsedBytes,
      localMaxBytes: LOCAL_QUOTA_BYTES,
    };
  }

  async function getGitHubConfig(): Promise<GitHubConfig> {
    const data = await backend.local.get(LOCAL_GITHUB_KEY);
    const raw = data[LOCAL_GITHUB_KEY] as Partial<GitHubConfig> | undefined;
    return {
      enabled: Boolean(raw?.enabled),
      token: typeof raw?.token === 'string' ? raw.token : '',
      repo: typeof raw?.repo === 'string' ? raw.repo : '',
      branch: typeof raw?.branch === 'string' && raw.branch.trim() ? raw.branch : 'main',
      lastSyncedAt: typeof raw?.lastSyncedAt === 'string' ? raw.lastSyncedAt : undefined,
    };
  }

  async function saveGitHubConfig(config: GitHubConfig): Promise<void> {
    await backend.local.set({ [LOCAL_GITHUB_KEY]: config });
  }

  async function updateLocalNotes(
    id: string,
    patch: Partial<
      Pick<ProblemNotes, 'ahaNote' | 'mistakeNote' | 'timeComplexity' | 'spaceComplexity' | 'codeSnippet'>
    >
  ): Promise<ProblemNotes> {
    const notesMap = await readNotesMap(backend);
    const prev = notesMap[id] ?? emptyNotes(id);
    const next: ProblemNotes = {
      ...prev,
      ...patch,
      id,
    };
    notesMap[id] = next;
    await writeNotesMap(backend, notesMap);
    return next;
  }

  return {
    getAllProblems,
    getProblem,
    upsertProblem,
    updateLocalNotes,
    rateProblem,
    deleteProblem,
    exportBackupJson,
    importBackupJson,
    getStorageQuotaUsage,
    getGitHubConfig,
    saveGitHubConfig,
  };
}

export function validateBackupPayload(rawJson: string): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON syntax.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Backup root must be a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1) {
    throw new Error(`Unsupported backup version: ${String(obj.version)}. Expected 1.`);
  }
  if (!Array.isArray(obj.problems)) {
    throw new Error('Backup field "problems" must be an array.');
  }

  const validatedProblems: CombinedProblem[] = obj.problems.map((entry, idx) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`Problem at index ${idx} must be an object.`);
    }
    const p = entry as Record<string, unknown>;

    if (typeof p.id !== 'string' || !p.id.trim()) {
      throw new Error(`Problem at index ${idx} is missing a valid string "id".`);
    }
    if (p.platform !== 'leetcode' && p.platform !== 'codeforces') {
      throw new Error(`Problem "${p.id}" has invalid platform "${String(p.platform)}".`);
    }
    if (typeof p.title !== 'string' || !p.title.trim()) {
      throw new Error(`Problem "${p.id}" is missing a valid "title".`);
    }
    if (typeof p.url !== 'string' || !p.url.startsWith('http')) {
      throw new Error(`Problem "${p.id}" has an invalid "url".`);
    }
    if (typeof p.nextReviewAt !== 'string' || Number.isNaN(new Date(p.nextReviewAt).getTime())) {
      throw new Error(`Problem "${p.id}" has an invalid "nextReviewAt" ISO date.`);
    }
    if (typeof p.interval !== 'number' || !Number.isFinite(p.interval) || p.interval < 0) {
      throw new Error(`Problem "${p.id}" has an invalid "interval".`);
    }
    if (typeof p.ease !== 'number' || !Number.isFinite(p.ease) || p.ease < 1.3) {
      throw new Error(`Problem "${p.id}" has an invalid "ease" (must be >= 1.3).`);
    }
    if (typeof p.reps !== 'number' || !Number.isInteger(p.reps) || p.reps < 0) {
      throw new Error(`Problem "${p.id}" has an invalid "reps".`);
    }
    if (typeof p.lapses !== 'number' || !Number.isInteger(p.lapses) || p.lapses < 0) {
      throw new Error(`Problem "${p.id}" has an invalid "lapses".`);
    }
    if (p.status !== 'new' && p.status !== 'learning' && p.status !== 'mastered') {
      throw new Error(`Problem "${p.id}" has an invalid "status".`);
    }
    if (!Array.isArray(p.patterns) || p.patterns.some((g) => typeof g !== 'string')) {
      throw new Error(`Problem "${p.id}" must have a string array "patterns".`);
    }

    const reviewHistory: ReviewLogEntry[] = [];
    if (p.reviewHistory !== undefined) {
      if (!Array.isArray(p.reviewHistory)) {
        throw new Error(`Problem "${p.id}" has invalid "reviewHistory".`);
      }
      for (const h of p.reviewHistory) {
        if (!h || typeof h !== 'object') {
          throw new Error(`Problem "${p.id}" has malformed reviewHistory item.`);
        }
        const item = h as Record<string, unknown>;
        if (
          typeof item.reviewedAt !== 'string' ||
          Number.isNaN(new Date(item.reviewedAt).getTime()) ||
          !['again', 'hard', 'good', 'easy'].includes(String(item.rating))
        ) {
          throw new Error(`Problem "${p.id}" has invalid reviewHistory entry.`);
        }
        reviewHistory.push({
          reviewedAt: item.reviewedAt,
          rating: item.rating as Rating,
          intervalBefore: typeof item.intervalBefore === 'number' ? item.intervalBefore : 0,
          intervalAfter: typeof item.intervalAfter === 'number' ? item.intervalAfter : 0,
          easeAfter: typeof item.easeAfter === 'number' ? item.easeAfter : 2.5,
        });
      }
    }

    return {
      id: p.id,
      platform: p.platform,
      title: p.title,
      url: p.url,
      difficulty: typeof p.difficulty === 'string' ? p.difficulty : 'Unknown',
      patterns: p.patterns as string[],
      nextReviewAt: p.nextReviewAt,
      interval: p.interval,
      ease: p.ease,
      reps: p.reps,
      lapses: p.lapses,
      status: p.status,
      createdAt:
        typeof p.createdAt === 'string' && !Number.isNaN(new Date(p.createdAt).getTime())
          ? p.createdAt
          : new Date().toISOString(),
      ...(typeof p.lastReviewedAt === 'string' ? { lastReviewedAt: p.lastReviewedAt } : {}),
      ahaNote: typeof p.ahaNote === 'string' ? p.ahaNote : '',
      mistakeNote: typeof p.mistakeNote === 'string' ? p.mistakeNote : '',
      timeComplexity: typeof p.timeComplexity === 'string' ? p.timeComplexity : '',
      spaceComplexity: typeof p.spaceComplexity === 'string' ? p.spaceComplexity : '',
      codeSnippet: typeof p.codeSnippet === 'string' ? p.codeSnippet : '',
      reviewHistory,
    };
  });

  return {
    version: 1,
    exportedAt:
      typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    problems: validatedProblems,
  };
}

export const storageRepo = createStorageRepository();
