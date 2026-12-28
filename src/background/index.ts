import { browserApi } from '../core/browserApi';
import { isDue } from '../core/sm2';
import { storageRepo } from '../core/storage';

const REFRESH_ALARM = 'recalldsa-refresh-badge';

async function updateDueBadge(): Promise<number> {
  try {
    const problems = await storageRepo.getAllProblems();
    const now = new Date();
    const dueCount = problems.filter((p) => isDue(p.nextReviewAt, now)).length;
    await browserApi.action.setBadgeText({
      text: dueCount > 0 ? (dueCount > 99 ? '99+' : String(dueCount)) : '',
    });
    await browserApi.action.setBadgeBackgroundColor({
      color: dueCount > 0 ? '#10b981' : '#3f3f46',
    });
    return dueCount;
  } catch {
    return 0;
  }
}

async function openOrFocusDashboard(): Promise<void> {
  const dashboardUrl = browserApi.runtime.getURL('dashboard.html');
  const tabs = await browserApi.tabs.query({});
  const existing = tabs.find((t) => t.url?.startsWith(dashboardUrl));
  if (existing && typeof existing.id === 'number') {
    const raw = (globalThis as unknown as { browser?: typeof chrome; chrome?: typeof chrome }).browser ??
      (globalThis as unknown as { chrome?: typeof chrome }).chrome;
    if (raw?.tabs?.update) {
      await raw.tabs.update(existing.id, { active: true });
      return;
    }
  }
  await browserApi.tabs.create({ url: dashboardUrl, active: true });
}

browserApi.runtime.onInstalled.addListener(() => {
  void browserApi.alarms.create(REFRESH_ALARM, { periodInMinutes: 60 });
  void updateDueBadge();
});

browserApi.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REFRESH_ALARM) {
    void updateDueBadge();
  }
});

browserApi.storage.onChanged.addListener((_changes, areaName) => {
  if (areaName === 'sync') {
    void updateDueBadge();
  }
});

browserApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const msg = message as { type?: string } | undefined;
  if (!msg?.type) return false;

  if (msg.type === 'OPEN_DASHBOARD') {
    (async () => {
      await openOrFocusDashboard();
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg.type === 'GET_DUE_COUNT') {
    (async () => {
      const dueCount = await updateDueBadge();
      sendResponse({ dueCount });
    })();
    return true;
  }

  return false;
});

void updateDueBadge();
