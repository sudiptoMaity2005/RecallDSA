import { describe, expect, it } from 'vitest';
import type { StorageAreaWrapper } from '../core/browserApi';
import { SYNC_CHUNK_PREFIX, SYNC_QUOTA_BYTES_PER_ITEM } from '../core/constants';
import { createStorageRepository, type StorageBackend } from '../core/storage';

function createMemoryArea(perItemLimit?: number): StorageAreaWrapper {
  const store = new Map<string, unknown>();

  return {
    async get(keys = null) {
      if (keys === null || keys === undefined) {
        return Object.fromEntries(store.entries());
      }
      if (typeof keys === 'string') {
        return store.has(keys) ? { [keys]: store.get(keys) } : {};
      }
      if (Array.isArray(keys)) {
        const out: Record<string, unknown> = {};
        for (const k of keys) {
          if (store.has(k)) out[k] = store.get(k);
        }
        return out;
      }
      const out: Record<string, unknown> = {};
      for (const [k, def] of Object.entries(keys)) {
        out[k] = store.has(k) ? store.get(k) : def;
      }
      return out;
    },
    async set(items) {
      for (const [k, v] of Object.entries(items)) {
        if (perItemLimit) {
          const bytes = new TextEncoder().encode(JSON.stringify({ [k]: v })).length;
          if (bytes > perItemLimit) {
            throw new Error(`QUOTA_BYTES_PER_ITEM exceeded for ${k}: ${bytes} bytes`);
          }
        }
        store.set(k, structuredClone(v));
      }
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) store.delete(k);
    },
    async clear() {
      store.clear();
    },
  };
}

function createMockBackend(): StorageBackend {
  return {
    sync: createMemoryArea(SYNC_QUOTA_BYTES_PER_ITEM),
    local: createMemoryArea(),
  };
}

describe('storage split-tier & backup repository', () => {
  it('chunks schedules safely under the 8 KB storage.sync per-item limit and cleans up stale chunks', async () => {
    const backend = createMockBackend();
    const repo = createStorageRepository(backend);

    // Insert 75 problems (~15-20 KB total) so multiple sync chunks are required
    for (let i = 1; i <= 75; i++) {
      await repo.upsertProblem({
        id: `lc:problem-${i}`,
        platform: 'leetcode',
        title: `Problem Number ${i} With Descriptive Title`,
        url: `https://leetcode.com/problems/problem-${i}/`,
        difficulty: i % 3 === 0 ? 'Hard' : i % 2 === 0 ? 'Medium' : 'Easy',
        patterns: ['Arrays/Hashing', 'Dynamic Programming'],
        ahaNote: 'Longer local-only explanation '.repeat(25),
      });
    }

    const syncDump = await backend.sync.get(null);
    const chunkKeys = Object.keys(syncDump).filter((k) => k.startsWith(SYNC_CHUNK_PREFIX));
    expect(chunkKeys.length).toBeGreaterThan(1);

    for (const key of chunkKeys) {
      const bytes = new TextEncoder().encode(JSON.stringify({ [key]: syncDump[key] })).length;
      expect(bytes).toBeLessThanOrEqual(SYNC_QUOTA_BYTES_PER_ITEM);
    }

    const all = await repo.getAllProblems();
    expect(all).toHaveLength(75);
    expect(all[0].ahaNote).toContain('Longer local-only explanation');

    const quota = await repo.getStorageQuotaUsage();
    expect(quota.syncLargestItemBytes).toBeLessThanOrEqual(SYNC_QUOTA_BYTES_PER_ITEM);
    expect(quota.localUsedBytes).toBeGreaterThan(quota.syncUsedBytes);

    // Delete most problems and ensure stale chunks are removed
    for (let i = 2; i <= 75; i++) {
      await repo.deleteProblem(`lc:problem-${i}`);
    }
    const afterDump = await backend.sync.get(null);
    const afterChunkKeys = Object.keys(afterDump).filter((k) => k.startsWith(SYNC_CHUNK_PREFIX));
    expect(afterChunkKeys.length).toBe(1);
    expect(await repo.getAllProblems()).toHaveLength(1);
  });

  it('exports and imports valid JSON backups in merge and overwrite modes', async () => {
    const backend = createMockBackend();
    const repo = createStorageRepository(backend);

    await repo.upsertProblem({
      id: 'lc:two-sum',
      platform: 'leetcode',
      title: 'Two Sum',
      url: 'https://leetcode.com/problems/two-sum/',
      difficulty: 'Easy',
      patterns: ['Arrays/Hashing'],
      ahaNote: 'Complement lookup in hash map.',
    });
    await repo.rateProblem('lc:two-sum', 'good');

    const json = await repo.exportBackupJson();

    const backend2 = createMockBackend();
    const repo2 = createStorageRepository(backend2);
    await repo2.upsertProblem({
      id: 'cf:1950C',
      platform: 'codeforces',
      title: '1950C · Clock Conversion',
      url: 'https://codeforces.com/problemset/problem/1950/C',
      difficulty: '800',
      patterns: ['Math/Number Theory'],
    });

    const mergeResult = await repo2.importBackupJson(json, 'merge');
    expect(mergeResult.importedCount).toBe(1);
    expect(mergeResult.totalCount).toBe(2);

    const overwriteResult = await repo2.importBackupJson(json, 'overwrite');
    expect(overwriteResult.importedCount).toBe(1);
    expect(overwriteResult.totalCount).toBe(1);
    const finalList = await repo2.getAllProblems();
    expect(finalList[0].id).toBe('lc:two-sum');
    expect(finalList[0].reviewHistory).toHaveLength(1);
  });

  it('rejects malformed or schema-invalid JSON imports', async () => {
    const repo = createStorageRepository(createMockBackend());

    await expect(repo.importBackupJson('{bad json')).rejects.toThrow(/Invalid JSON/);
    await expect(repo.importBackupJson('[]')).rejects.toThrow(/JSON object/);
    await expect(repo.importBackupJson(JSON.stringify({ version: 2, problems: [] }))).rejects.toThrow(
      /version/
    );
    await expect(
      repo.importBackupJson(
        JSON.stringify({
          version: 1,
          problems: [
            {
              id: 'lc:two-sum',
              platform: 'hackerrank',
              title: 'Two Sum',
              url: 'https://leetcode.com/problems/two-sum/',
              patterns: [],
              nextReviewAt: new Date().toISOString(),
              interval: 1,
              ease: 2.5,
              reps: 1,
              lapses: 0,
              status: 'learning',
            },
          ],
        })
      )
    ).rejects.toThrow(/platform/);
    await expect(
      repo.importBackupJson(
        JSON.stringify({
          version: 1,
          problems: [
            {
              id: 'lc:two-sum',
              platform: 'leetcode',
              title: 'Two Sum',
              url: 'https://leetcode.com/problems/two-sum/',
              patterns: [],
              nextReviewAt: new Date().toISOString(),
              interval: 1,
              ease: 0.9,
              reps: 1,
              lapses: 0,
              status: 'learning',
            },
          ],
        })
      )
    ).rejects.toThrow(/ease/);
  });
});
