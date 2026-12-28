import type { CombinedProblem, GitHubConfig } from './types';

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function buildNoteFilePath(problem: Pick<CombinedProblem, 'id' | 'platform'>): string {
  const rawId = problem.id.replace(/^(lc|cf):/, '');
  const safeId = rawId.replace(/[^a-zA-Z0-9._-]/g, '-');
  return `notes/${problem.platform}/${safeId}.md`;
}

export function buildProblemMarkdown(problem: CombinedProblem): string {
  const patternsLine = problem.patterns.length > 0 ? problem.patterns.join(', ') : 'Uncategorized';
  const lines = [
    `# ${problem.title}`,
    '',
    `- **Platform:** ${problem.platform === 'leetcode' ? 'LeetCode' : 'Codeforces'}`,
    `- **ID:** \`${problem.id}\``,
    `- **Difficulty / Rating:** ${problem.difficulty || 'Unknown'}`,
    `- **Link:** ${problem.url}`,
    `- **Patterns:** ${patternsLine}`,
    `- **Complexity:** Time \`${problem.timeComplexity || 'N/A'}\` | Space \`${problem.spaceComplexity || 'N/A'}\``,
    `- **SM-2 Status:** \`${problem.status}\` (Interval: ${problem.interval}d, Ease: ${problem.ease.toFixed(2)}, Reps: ${problem.reps}, Lapses: ${problem.lapses})`,
    `- **Next Review:** ${problem.nextReviewAt}`,
    '',
    '## Aha! / Key Trick',
    '',
    problem.ahaNote.trim() ? problem.ahaNote.trim() : '_No note recorded yet._',
  ];

  if (problem.mistakeNote.trim()) {
    lines.push('', '## Mistake / Edge Cases', '', problem.mistakeNote.trim());
  }

  if (problem.codeSnippet.trim()) {
    lines.push('', '## Snippet', '', '```', problem.codeSnippet.trim(), '```');
  }

  lines.push('');
  return lines.join('\n');
}

function parseRepoSlug(repo: string): { owner: string; name: string } {
  const trimmed = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '');
  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length !== 2) {
    throw new Error('Repository must be in "username/repo" format.');
  }
  return { owner: parts[0], name: parts[1] };
}

function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

export async function testGitHubConnection(
  config: GitHubConfig,
  fetchFn: typeof fetch = fetch
): Promise<{ ok: boolean; message: string }> {
  if (!config.token.trim()) {
    return { ok: false, message: 'Personal Access Token is required.' };
  }

  let owner: string;
  let name: string;
  try {
    ({ owner, name } = parseRepoSlug(config.repo));
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }

  const res = await fetchFn(`https://api.github.com/repos/${owner}/${name}`, {
    method: 'GET',
    headers: authHeaders(config.token),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { message?: string };
    return {
      ok: false,
      message: `GitHub API returned ${res.status}: ${errBody.message ?? res.statusText}`,
    };
  }

  const repoInfo = (await res.json()) as { full_name?: string; private?: boolean; permissions?: { push?: boolean } };
  if (repoInfo.permissions && repoInfo.permissions.push === false) {
    return {
      ok: false,
      message: `Connected to ${repoInfo.full_name}, but token lacks push permission.`,
    };
  }

  return {
    ok: true,
    message: `Connected to ${repoInfo.full_name ?? `${owner}/${name}`} (${repoInfo.private ? 'private' : 'public'}).`,
  };
}

export async function pushProblemToGitHub(
  config: GitHubConfig,
  problem: CombinedProblem,
  fetchFn: typeof fetch = fetch
): Promise<{ path: string; sha: string }> {
  if (!config.token.trim()) {
    throw new Error('GitHub token is missing.');
  }
  const { owner, name } = parseRepoSlug(config.repo);
  const filePath = buildNoteFilePath(problem);
  const branch = config.branch.trim() || 'main';
  const apiUrl = `https://api.github.com/repos/${owner}/${name}/contents/${filePath}`;

  // Fetch existing file SHA if it exists so updates succeed cleanly
  let existingSha: string | undefined;
  const checkRes = await fetchFn(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
    method: 'GET',
    headers: authHeaders(config.token),
  });

  if (checkRes.ok) {
    const existing = (await checkRes.json()) as { sha?: string };
    existingSha = existing.sha;
  } else if (checkRes.status !== 404) {
    const errBody = (await checkRes.json().catch(() => ({}))) as { message?: string };
    throw new Error(`Failed checking existing note (${checkRes.status}): ${errBody.message ?? checkRes.statusText}`);
  }

  const markdown = buildProblemMarkdown(problem);
  const putBody: Record<string, string> = {
    message: `RecallDSA: ${existingSha ? 'update' : 'add'} ${problem.title}`,
    content: encodeUtf8Base64(markdown),
    branch,
  };
  if (existingSha) {
    putBody.sha = existingSha;
  }

  const putRes = await fetchFn(apiUrl, {
    method: 'PUT',
    headers: authHeaders(config.token),
    body: JSON.stringify(putBody),
  });

  if (!putRes.ok) {
    const errBody = (await putRes.json().catch(() => ({}))) as { message?: string };
    throw new Error(`GitHub upload failed (${putRes.status}): ${errBody.message ?? putRes.statusText}`);
  }

  const result = (await putRes.json()) as { content?: { sha?: string } };
  return {
    path: filePath,
    sha: result.content?.sha ?? '',
  };
}
