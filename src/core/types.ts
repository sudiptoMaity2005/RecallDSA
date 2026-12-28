export type Platform = 'leetcode' | 'codeforces';

export type Rating = 'again' | 'hard' | 'good' | 'easy';

export type ProblemStatus = 'new' | 'learning' | 'mastered';

export interface ScheduleState {
  nextReviewAt: string;
  interval: number;
  ease: number;
  reps: number;
  lapses: number;
  status: ProblemStatus;
  lastReviewedAt?: string;
}

export interface ProblemSchedule extends ScheduleState {
  id: string;
  platform: Platform;
  title: string;
  url: string;
  difficulty: string;
  patterns: string[];
  createdAt: string;
}

export interface ReviewLogEntry {
  reviewedAt: string;
  rating: Rating;
  intervalBefore: number;
  intervalAfter: number;
  easeAfter: number;
}

export interface ProblemNotes {
  id: string;
  ahaNote: string;
  mistakeNote: string;
  timeComplexity: string;
  spaceComplexity: string;
  codeSnippet: string;
  reviewHistory: ReviewLogEntry[];
}

export interface CombinedProblem extends ProblemSchedule, ProblemNotes {}

export interface ParsedProblem {
  id: string;
  platform: Platform;
  problemCode: string;
  title: string;
  url: string;
  difficulty: string;
}

export interface GitHubConfig {
  enabled: boolean;
  token: string;
  repo: string;
  branch: string;
  lastSyncedAt?: string;
}

export interface StorageQuotaInfo {
  syncUsedBytes: number;
  syncMaxBytes: number;
  syncItemCount: number;
  syncMaxItems: number;
  syncLargestItemBytes: number;
  syncMaxItemBytes: number;
  localUsedBytes: number;
  localMaxBytes: number;
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  problems: CombinedProblem[];
}

export type ImportMode = 'merge' | 'overwrite';
