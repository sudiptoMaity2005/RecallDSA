import { describe, expect, it } from 'vitest';
import { parseProblemFromDocument, parseProblemUrl } from '../core/parsers';

describe('parsers', () => {
  it('parses LeetCode problem URLs including /description/ and /submissions/', () => {
    const base = parseProblemUrl('https://leetcode.com/problems/two-sum/');
    expect(base).toEqual({
      id: 'lc:two-sum',
      platform: 'leetcode',
      problemCode: 'two-sum',
      title: 'Two Sum',
      url: 'https://leetcode.com/problems/two-sum/',
      difficulty: 'Unknown',
    });

    const desc = parseProblemUrl(
      'https://leetcode.com/problems/lru-cache/description/?envType=daily-question'
    );
    expect(desc?.id).toBe('lc:lru-cache');
    expect(desc?.title).toBe('LRU Cache');
    expect(desc?.url).toBe('https://leetcode.com/problems/lru-cache/');

    const subs = parseProblemUrl('https://www.leetcode.com/problems/merge-k-sorted-lists/submissions/12345/');
    expect(subs?.id).toBe('lc:merge-k-sorted-lists');
    expect(subs?.url).toBe('https://leetcode.com/problems/merge-k-sorted-lists/');
  });

  it('parses Codeforces problemset and contest URLs', () => {
    const ps = parseProblemUrl('https://codeforces.com/problemset/problem/1950/C');
    expect(ps).toEqual({
      id: 'cf:1950C',
      platform: 'codeforces',
      problemCode: '1950C',
      title: 'Codeforces 1950C',
      url: 'https://codeforces.com/problemset/problem/1950/C',
      difficulty: 'Unrated',
    });

    const contest = parseProblemUrl('https://codeforces.com/contest/2000/problem/d/');
    expect(contest).toEqual({
      id: 'cf:2000D',
      platform: 'codeforces',
      problemCode: '2000D',
      title: 'Codeforces 2000D',
      url: 'https://codeforces.com/contest/2000/problem/D',
      difficulty: 'Unrated',
    });
  });

  it('enriches title and difficulty from semantic document metadata', () => {
    const lc = parseProblemFromDocument('https://leetcode.com/problems/two-sum/description/', {
      title: '1. Two Sum - LeetCode',
      querySelector: (sel) => {
        if (sel === '[data-difficulty]') return { textContent: 'Easy' };
        return null;
      },
    });
    expect(lc?.title).toBe('Two Sum');
    expect(lc?.difficulty).toBe('Easy');

    const cf = parseProblemFromDocument('https://codeforces.com/problemset/problem/1950/C', {
      title: 'Problem - 1950C - Codeforces',
      querySelector: (sel) => {
        if (sel.includes('.header .title')) return { textContent: 'C. Clock Conversion' };
        return null;
      },
      querySelectorAll: () => [{ textContent: 'implementation' }, { textContent: '*800' }],
    });
    expect(cf?.title).toBe('1950C · Clock Conversion');
    expect(cf?.difficulty).toBe('800');
  });

  it('rejects non-problem and invalid URLs', () => {
    expect(parseProblemUrl('not a url')).toBeNull();
    expect(parseProblemUrl('https://leetcode.com/problemset/all/')).toBeNull();
    expect(parseProblemUrl('https://leetcode.com/contest/weekly-contest-400/')).toBeNull();
    expect(parseProblemUrl('https://codeforces.com/contests')).toBeNull();
    expect(parseProblemUrl('https://github.com/problems/two-sum')).toBeNull();
    expect(parseProblemUrl('ftp://leetcode.com/problems/two-sum/')).toBeNull();
  });

  it('ignores submission row text on LeetCode /submissions/ pages and resolves clean title', () => {
    const submissionRowText = '12Accepted8 minutes agoC++1 ms14.8 MBNotes';

    const withDocTitle = parseProblemFromDocument(
      'https://leetcode.com/problems/two-sum/submissions/123/',
      {
        title: 'Two Sum - LeetCode',
        querySelector: (sel) => {
          if (sel.includes('two-sum')) return { textContent: submissionRowText };
          return null;
        },
      }
    );
    expect(withDocTitle?.title).toBe('Two Sum');

    const withNoisyHeaderAndGenericTitle = parseProblemFromDocument(
      'https://leetcode.com/problems/two-sum/submissions/123/',
      {
        title: 'LeetCode',
        querySelector: (sel) => {
          if (sel.includes('two-sum')) return { textContent: submissionRowText };
          return null;
        },
      }
    );
    expect(withNoisyHeaderAndGenericTitle?.title).toBe('Two Sum');
  });
});
