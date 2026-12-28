export function createManifest(target) {
  const base = {
    manifest_version: 3,
    name: 'RecallDSA',
    version: '1.0.0',
    description:
      'Local-first SM-2 spaced repetition, pattern tagging, and Aha! notes for LeetCode & Codeforces.',
    icons: {
      16: 'icons/icon-16.png',
      48: 'icons/icon-48.png',
      128: 'icons/icon-128.png',
    },
    action: {
      default_popup: 'popup.html',
      default_title: 'RecallDSA',
      default_icon: {
        16: 'icons/icon-16.png',
        48: 'icons/icon-48.png',
        128: 'icons/icon-128.png',
      },
    },
    permissions: ['storage', 'tabs', 'alarms'],
    host_permissions: [
      'https://leetcode.com/*',
      'https://codeforces.com/*',
      'https://api.github.com/*',
    ],
    content_scripts: [
      {
        matches: ['https://leetcode.com/*', 'https://codeforces.com/*'],
        js: ['content.js'],
        run_at: 'document_idle',
      },
    ],
  };

  if (target === 'firefox') {
    return {
      ...base,
      background: {
        scripts: ['background.js'],
      },
      browser_specific_settings: {
        gecko: {
          id: 'recalldsa@sudipto.dev',
          strict_min_version: '140.0',
          data_collection_permissions: {
            required: ['none'],
          },
        },
      },
    };
  }

  return {
    ...base,
    background: {
      service_worker: 'background.js',
    },
  };
}
