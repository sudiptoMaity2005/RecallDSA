export const PATTERN_CHIPS = [
  'Arrays/Hashing',
  'Two Pointers',
  'Sliding Window',
  'Stack/Monotonic',
  'Binary Search',
  'Linked List',
  'Trees',
  'Graphs/BFS/DFS',
  'Dynamic Programming',
  'Greedy',
  'Backtracking',
  'Heap/PQ',
  'Trie',
  'Bit Manipulation',
  'Math/Number Theory',
] as const;

export type PatternChip = (typeof PATTERN_CHIPS)[number];

export const SYNC_QUOTA_BYTES = 102_400;
export const SYNC_QUOTA_BYTES_PER_ITEM = 8_192;
export const SYNC_CHUNK_TARGET_BYTES = 7_200;
export const SYNC_MAX_ITEMS = 512;
export const LOCAL_QUOTA_BYTES = 10_485_760;

export const SYNC_META_KEY = 'rdsa_meta';
export const SYNC_CHUNK_PREFIX = 'rdsa_sync_';
export const LOCAL_NOTES_KEY = 'rdsa_notes_v1';
export const LOCAL_GITHUB_KEY = 'rdsa_github_v1';
export const LOCAL_PREFS_KEY = 'rdsa_prefs_v1';
