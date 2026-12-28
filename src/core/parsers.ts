import type { ParsedProblem } from './types';

function humanizeSlug(slug: string): string {
  const ACRONYMS = new Set(['lru', 'lfu', 'bst', 'bfs', 'dfs', 'dp', 'dna', 'ip', 'n', 'ii', 'iii', 'iv']);
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (ACRONYMS.has(lower)) return lower.toUpperCase();
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(' ');
}

/**
 * Parses LeetCode and Codeforces problem URLs into canonical metadata.
 * Returns null for non-problem URLs or unsupported hosts.
 */
export function parseProblemUrl(rawUrl: string): ParsedProblem | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return null;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const pathname = url.pathname;

  if (host === 'leetcode.com') {
    const match = pathname.match(/^\/problems\/([a-z0-9-]+)(?:\/.*)?$/i);
    if (!match) return null;
    const slug = match[1].toLowerCase();
    return {
      id: `lc:${slug}`,
      platform: 'leetcode',
      problemCode: slug,
      title: humanizeSlug(slug),
      url: `https://leetcode.com/problems/${slug}/`,
      difficulty: 'Unknown',
    };
  }

  if (host === 'codeforces.com') {
    const problemsetMatch = pathname.match(/^\/problemset\/problem\/(\d+)\/([a-z0-9]+)\/?$/i);
    if (problemsetMatch) {
      const contestId = problemsetMatch[1];
      const index = problemsetMatch[2].toUpperCase();
      const code = `${contestId}${index}`;
      return {
        id: `cf:${code}`,
        platform: 'codeforces',
        problemCode: code,
        title: `Codeforces ${code}`,
        url: `https://codeforces.com/problemset/problem/${contestId}/${index}`,
        difficulty: 'Unrated',
      };
    }

    const contestMatch = pathname.match(/^\/contest\/(\d+)\/problem\/([a-z0-9]+)\/?$/i);
    if (contestMatch) {
      const contestId = contestMatch[1];
      const index = contestMatch[2].toUpperCase();
      const code = `${contestId}${index}`;
      return {
        id: `cf:${code}`,
        platform: 'codeforces',
        problemCode: code,
        title: `Codeforces ${code}`,
        url: `https://codeforces.com/contest/${contestId}/problem/${index}`,
        difficulty: 'Unrated',
      };
    }

    return null;
  }

  return null;
}

export interface DocumentLike {
  title?: string;
  querySelector?: (selector: string) => { textContent?: string | null } | null;
  querySelectorAll?: (selector: string) => ArrayLike<{ textContent?: string | null }>;
}

function cleanLeetCodeTitle(rawTitle: string): string {
  return rawTitle
    .replace(/\s*-\s*LeetCode.*$/i, '')
    .replace(/^\d+\.\s*/, '')
    .trim();
}

function isValidLeetCodeTitle(text: string): boolean {
  if (!text || text.length > 120 || /^leetcode$/i.test(text)) {
    return false;
  }
  // Reject submission verdict/metric row text (including concatenated DOM text like "12Accepted8 minutes agoC++1 ms14.8 MBNotes")
  if (/(accepted|wrong answer|time limit|memory limit|runtime error|compile error)/i.test(text)) {
    return false;
  }
  if (/(\d+(?:\.\d+)?\s*(?:ms|mb)|(?:seconds?|minutes?|hours?|days?)\s+ago)/i.test(text)) {
    return false;
  }
  return true;
}

function cleanCodeforcesTitle(rawTitle: string, code: string): string {
  const cleaned = rawTitle
    .replace(/\s*-\s*Codeforces.*$/i, '')
    .replace(/^Problem\s*-\s*[A-Z0-9]+\s*-\s*/i, '')
    .trim();
  if (!cleaned) return `Codeforces ${code}`;
  return cleaned.replace(/^[A-Z0-9]+\.\s*/, '').trim() || cleaned;
}

/**
 * Enriches URL-derived problem metadata using semantic DOM nodes and document.title.
 * Never depends solely on obfuscated CSS classes.
 */
export function enrichProblemFromDocument(parsed: ParsedProblem, doc: DocumentLike): ParsedProblem {
  const enriched: ParsedProblem = { ...parsed };

  if (parsed.platform === 'leetcode') {
    const docTitle = doc.title ? cleanLeetCodeTitle(doc.title) : '';
    if (isValidLeetCodeTitle(docTitle)) {
      enriched.title = docTitle;
    } else {
      const slug = parsed.problemCode;
      const strictLinkSelectors = [
        `a[href="/problems/${slug}/"]`,
        `a[href="/problems/${slug}"]`,
        `a[href="/problems/${slug}/description/"]`,
        `a[href="/problems/${slug}/description"]`,
      ];
      for (const sel of strictLinkSelectors) {
        const rawLinkText = doc.querySelector?.(sel)?.textContent?.trim();
        if (!rawLinkText) continue;
        const cleaned = cleanLeetCodeTitle(rawLinkText);
        if (isValidLeetCodeTitle(cleaned)) {
          enriched.title = cleaned;
          break;
        }
      }
    }

    const difficultySelectors = [
      '[data-difficulty]',
      'div[class*="text-difficulty-"]',
      'a[href*="/problemset/"] ~ div',
    ];
    for (const sel of difficultySelectors) {
      const txt = doc.querySelector?.(sel)?.textContent?.trim();
      if (txt && /^(Easy|Medium|Hard)$/i.test(txt)) {
        enriched.difficulty = txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase();
        break;
      }
    }

    if (enriched.difficulty === 'Unknown' && doc.querySelectorAll) {
      const nodes = doc.querySelectorAll('div, span');
      const limit = Math.min(nodes.length, 400);
      for (let i = 0; i < limit; i++) {
        const txt = nodes[i]?.textContent?.trim();
        if (txt === 'Easy' || txt === 'Medium' || txt === 'Hard') {
          enriched.difficulty = txt;
          break;
        }
      }
    }
  } else if (parsed.platform === 'codeforces') {
    const headerTitle = doc.querySelector?.('.problem-statement .header .title')?.textContent?.trim();
    const docTitle = doc.title ? cleanCodeforcesTitle(doc.title, parsed.problemCode) : '';
    if (headerTitle) {
      enriched.title = `${parsed.problemCode} · ${cleanCodeforcesTitle(headerTitle, parsed.problemCode)}`;
    } else if (docTitle && docTitle !== `Codeforces ${parsed.problemCode}`) {
      enriched.title = `${parsed.problemCode} · ${docTitle}`;
    }

    const ratingNodes = doc.querySelectorAll?.('.tag-box[title*="Difficulty"], .tag-box') ?? [];
    for (let i = 0; i < ratingNodes.length; i++) {
      const txt = ratingNodes[i]?.textContent?.trim() ?? '';
      const ratingMatch = txt.match(/^\*(\d{3,4})$/);
      if (ratingMatch) {
        enriched.difficulty = ratingMatch[1];
        break;
      }
    }
  }

  return enriched;
}

export function parseProblemFromDocument(rawUrl: string, doc: DocumentLike): ParsedProblem | null {
  const parsed = parseProblemUrl(rawUrl);
  if (!parsed) return null;
  return enrichProblemFromDocument(parsed, doc);
}
