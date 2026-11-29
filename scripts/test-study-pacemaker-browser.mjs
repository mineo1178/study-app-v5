import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE_PATH);
const base = 'http://127.0.0.1:5178';
const out = join(process.env.TEST_RESULTS_ROOT, 'study-pacemaker');
const email = 'study-pacemaker@example.invalid';
const password = 'emulator-pacemaker-only';
await mkdir(out, { recursive: true });
const result = await fetch('http://127.0.0.1:9098/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator-only', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
});
assert.equal(result.status, 200);
const { localId: uid } = await result.json();
const membership = await fetch('http://127.0.0.1:8086/v1/projects/demo-study-hotfix/databases/(default)/documents/families/hotfix-study-family', {
  method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: { memberUids: { arrayValue: { values: [{ stringValue: uid }] } } } }),
});
assert.equal(membership.status, 200);

const browser = await chromium.launch({ headless: true, channel: 'msedge' });
const errors = [];
async function open(options) {
  const context = await browser.newContext(options);
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + '/tests/timer-setup.html');
  await page.evaluate(async ({ email, password }) => (await import('/tests/timer-client.ts')).login(email, password), { email, password });
  return page;
}
const fixture = (page, method, ...args) => page.evaluate(async ({ method, args }) =>
  (await import('/tests/tutor-browser-fixture.ts'))[method](...args), { method, args });
const plan = page => page.getByRole('region', { name: '今日の学習プラン', exact: true });
const group = (page, name) => plan(page).getByRole('region', { name, exact: true });
const guides = page => page.getByRole('region', { name: '家庭教師からの指示' });

try {
  const desktop = await open({ viewport: { width: 1440, height: 1050 } });
  await fixture(desktop, 'seedTutorBrowser');
  const snapshot = await fixture(desktop, 'tutorSnapshot');
  assert.equal(snapshot.pointer, null);
  await desktop.goto(base);
  const recommendations = group(desktop, '次のおすすめ');
  await recommendations.getByText('日付が決まっていない学習候補です。').waitFor();
  assert.equal(await recommendations.getByRole('listitem').count(), 3);
  await desktop.screenshot({ path: join(out, 'recommendations-desktop.png') });
  await recommendations.getByRole('listitem').filter({ hasText: '誤答がある課題' }).getByRole('button', { name: '解き直す' }).click();
  await guides(desktop).getByText('解き直す問題 2(1)、3②').waitFor();
  await desktop.getByRole('button', { name: 'タスク詳細を閉じる' }).click();
  await recommendations.getByRole('listitem').filter({ hasText: '期限後に回復する課題' }).getByRole('button', { name: '学習を始める' }).click();
  await desktop.getByRole('button', { name: '学習タイマーを開始', exact: true }).waitFor();
  await desktop.getByRole('button', { name: 'タスク詳細を閉じる' }).click();
  const afterOpening = await fixture(desktop, 'tutorSnapshot');
  assert.equal(afterOpening.pointer, null);
  assert.deepEqual(afterOpening.records, snapshot.records);

  await fixture(desktop, 'publishBrowserFallbackPlan', 8);
  const mobile = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await mobile.goto(base);
  const carryover = group(mobile, '持ち越し');
  await carryover.getByText('誤答がある課題', { exact: true }).waitFor();
  await carryover.getByText(/のやり残し/).waitFor();
  assert.equal(await group(mobile, '次のおすすめ').getByText('誤答がある課題').count(), 0);
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await mobile.screenshot({ path: join(out, 'carryover-mobile.png') });
  await carryover.getByRole('button', { name: '解き直す' }).tap();
  await guides(mobile).getByText('解き直す問題 2(1)、3②').waitFor();
  await mobile.getByRole('button', { name: 'タスク詳細を閉じる' }).tap();

  await fixture(desktop, 'setBrowserStudyCapacity', 0);
  await plan(mobile).getByText('今日はお休みです。').waitFor();
  assert.equal(await group(mobile, '次のおすすめ').count(), 0);
  await mobile.reload();
  await plan(mobile).getByText('今日はお休みです。').waitFor();
  await fixture(desktop, 'setBrowserStudyCapacity', 120);

  await fixture(desktop, 'publishBrowserFallbackPlan', 9);
  const today = group(mobile, '今日の予定');
  await today.getByText('誤答がある課題', { exact: true }).waitFor();
  await today.getByText('全問正解を確認', { exact: true }).waitFor();
  assert.equal(await carryover.count(), 0);
  assert.equal(await group(mobile, '次のおすすめ').count(), 0);
  assert.deepEqual((await fixture(mobile, 'tutorSnapshot')).records, snapshot.records);
  await mobile.screenshot({ path: join(out, 'scheduled-mobile.png') });
  await today.getByRole('button', { name: '解き直す' }).tap();
  await guides(mobile).getByRole('button', { name: '解き直しを終えた' }).tap();
  await guides(mobile).getByRole('button', { name: '自力で解けた' }).waitFor();
  const recorded = await fixture(mobile, 'tutorSnapshot');
  assert.ok(recorded.records['tutor-fixture-wrong'].planning.tutorProgress.correctedAt);
  assert.deepEqual(recorded.records['tutor-fixture-wrong'].history, snapshot.records['tutor-fixture-wrong'].history);
  assert.equal(recorded.pointer.revision, 9);
  await mobile.getByRole('button', { name: 'タスク詳細を閉じる' }).tap();
  await fixture(desktop, 'publishBrowserWbsPlan');
  await group(desktop, '今日の予定').getByRole('heading', { name: '必須' }).waitFor();
  const todayWbs = group(desktop, '今日の予定').getByRole('listitem').filter({ hasText: '初めての演習' });
  await todayWbs.getByRole('button', { name: '学習を始める' }).click();
  await guides(desktop).getByText('図の同じ面にある点を結ぼう。').waitFor();
  await desktop.getByRole('button', { name: 'タスク詳細を閉じる' }).click();
  for (const page of [desktop, mobile]) {
    await plan(page).getByRole('button', { name: 'これからの予定' }).click();
    const gantt = page.getByRole('region', { name: '学習スケジュール', exact: true });
    await gantt.getByRole('button', { name: '全展開', exact: true }).click();
    const row = gantt.locator('[data-grid-task="tutor-fixture-new"]');
    await row.locator('.sheet-tutor-window').waitFor();
    assert.equal(await row.locator('[data-tutor-day]').count(), 1);
    assert.match(await row.locator('[data-tutor-day]').textContent(), /演習/);
    assert.doesNotMatch(await gantt.locator('.sheet-axis').innerText(), /確定枠|暫定枠|分/);
    const name = row.getByRole('rowheader'), progress = row.locator('.wbs-progress');
    const before = await Promise.all([name.boundingBox(), progress.boundingBox()]);
    if (page === desktop) assert.ok(before[0].width >= 320 && before[0].width <= 360);
    await gantt.getByRole('region', { name: 'ガント一覧' }).evaluate(el => { el.scrollLeft += 160; });
    const after = await Promise.all([name.boundingBox(), progress.boundingBox()]);
    assert.ok(Math.abs(before[0].x - after[0].x) < 2 && Math.abs(before[1].x - after[1].x) < 2);
    const event = gantt.getByRole('button', { name: /のイベント：模試案内/ });
    await event.evaluate(element => {
      const scroller = element.closest('.sheet-scroll');
      scroller.scrollIntoView({ block: 'start' });
      const fixedEnd = scroller.querySelector('.sheet-header .wbs-progress').getBoundingClientRect().right;
      scroller.scrollLeft += element.getBoundingClientRect().left - fixedEnd - 5;
    });
    await event.click();
    const details = page.getByRole('dialog', { name: 'イベントの詳細' });
    await details.getByText('本人の参加・受講は未確認').waitFor();
    await details.getByRole('button', { name: '閉じる' }).click();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: join(out, page === desktop ? 'wbs-desktop.png' : 'wbs-mobile.png') });
  }
  for (const page of [desktop, mobile]) {
    await page.clock.install({ time: new Date('2026-11-29T09:30:00+09:00') });
  }
  await fixture(desktop, 'publishPriorityAndSplitPlan');
  await desktop.goto(base);
  const required = group(desktop, '今日の予定');
  await required.getByText('補強の必須課題B', { exact: true }).waitFor();
  assert.equal(await required.getByRole('listitem').count(), 5);
  await required.getByText('学習枠超過・再計画待ち', { exact: true }).first().waitFor();
  const optional = group(desktop, '余裕があれば');
  assert.deepEqual(await optional.getByRole('heading', { level: 4 }).allTextContents(), ['余裕があるときの課題']);
  const reserve = group(desktop, '採点結果次第');
  assert.deepEqual((await reserve.getByRole('listitem').allTextContents()).map(text => text.trim()), ['予備枠だけの課題先に採点する']);
  const priorityCard = required.getByRole('listitem').filter({ hasText: '重点の必須課題' });
  await priorityCard.getByText('採点結果次第で解き直し').waitFor();
  assert.equal(await plan(desktop).getByRole('heading', { name: '重点の必須課題', exact: true }).count(), 1);
  await desktop.screenshot({ path: join(out, 'priority-desktop.png') });

  const splitCard = required.getByRole('listitem').filter({ hasText: '分割演習・続きあり' });
  await splitCard.getByRole('button', { name: '学習を始める' }).click();
  await guides(desktop).getByText('類題1〜3の作図をしよう。').waitFor();
  assert.equal(await desktop.getByLabel('この記録は採点まで完了', { exact: false }).count(), 0);
  await desktop.getByRole('button', { name: '学習タイマーを開始', exact: true }).click();
  const pause = desktop.getByRole('button', { name: '学習タイマーを一時停止', exact: true });
  await pause.waitFor();
  await desktop.clock.runFor(2500);
  await pause.click();
  await desktop.getByRole('button', { name: '計測を終了して記録を保存', exact: false }).click();
  await guides(desktop).getByRole('button', { name: '今日はここまで（今日の分だけ終了）' }).click();
  await desktop.getByRole('button', { name: 'タスク詳細を閉じる' }).waitFor({ state: 'hidden' });
  const partial = (await fixture(desktop, 'tutorSnapshot')).records['priority-split'];
  assert.equal(partial.history.length, 1);
  assert.equal(partial.history[0].graded, false);
  assert.ok(partial.planning.tutorProgress.deferredAt);
  assert.equal(partial.planning.tutorProgress.exerciseAt, undefined);
  assert.equal(partial.planning.tutorProgress.assessment, undefined);

  const early = required.getByRole('listitem').filter({ hasText: '分割演習・早期完了' });
  await early.getByRole('button', { name: '学習を始める' }).click();
  await guides(desktop).getByRole('button', { name: '課題全体の演習を終えた' }).click();
  assert.equal(await guides(desktop).getByRole('button', { name: '採点結果を記録' }).count(), 0);
  await guides(desktop).getByRole('button', { name: '戻る', exact: true }).click();
  assert.equal((await fixture(desktop, 'tutorSnapshot')).records['priority-early'].planning.tutorProgress?.exerciseAt, undefined);
  await guides(desktop).getByRole('button', { name: '課題全体の演習を終えた' }).click();
  await guides(desktop).getByRole('button', { name: '全範囲を終えたので採点へ' }).click();
  await guides(desktop).getByRole('button', { name: '採点結果を記録' }).waitFor();

  await mobile.clock.setSystemTime(new Date('2026-12-01T10:00:00+09:00'));
  await mobile.goto(base);
  await group(mobile, '今日の予定').getByRole('listitem').filter({ hasText: '分割演習・続きあり' })
    .getByRole('button', { name: '学習を始める' }).tap();
  await guides(mobile).getByText('類題4〜5の体積を求めよう。').waitFor();
  assert.equal(await guides(mobile).getByRole('button', { name: '採点結果を記録' }).count(), 0);
  await guides(mobile).getByRole('button', { name: '課題全体の演習を終えた' }).tap();
  await mobile.screenshot({ path: join(out, 'split-confirm-mobile.png') });
  await guides(mobile).getByRole('button', { name: '全範囲を終えたので採点へ' }).tap();
  await guides(mobile).getByRole('button', { name: '採点結果を記録' }).waitFor();
  assert.equal((await fixture(mobile, 'tutorSnapshot')).records['priority-split'].history.length, 1);
  assert.deepEqual(errors, []);
  console.log('Study pacemaker Edge desktop and mobile PASS');
} finally {
  await browser.close();
}
