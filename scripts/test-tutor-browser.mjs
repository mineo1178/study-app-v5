import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { promisify } from 'node:util';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE_PATH);
const run = promisify(execFile);
const out = join(process.env.TEST_RESULTS_ROOT, 'tutor-browser');
const cliRunner = join(process.env.TEST_RESULTS_ROOT, 'tutor-cli', 'tutor-cli-fixture.js');
const executable = process.env.TUTOR_CLI_EXE;
const base = 'http://127.0.0.1:5178';
const documents = 'http://127.0.0.1:8086/v1/projects/demo-study-hotfix/databases/(default)/documents';
const email = 'tutor-fixture@example.invalid';
const password = 'local-emulator-tutor-fixture';
await mkdir(out, { recursive: true });
const signUp = await fetch('http://127.0.0.1:9098/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator-only', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
});
assert.equal(signUp.status, 200);
const { localId: uid } = await signUp.json();
const membership = await fetch(documents + '/families/hotfix-study-family', {
  method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: { memberUids: { arrayValue: { values: [{ stringValue: uid }] } } } }),
});
assert.equal(membership.status, 200);

const browser = await chromium.launch({ headless: true, channel: 'msedge' });
const context = await browser.newContext({ viewport: { width: 1440, height: 1050 } });
await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.setDefaultTimeout(15000);

const fixture = (method, ...args) => page.evaluate(async ({ method, args }) =>
  (await import('/tests/tutor-browser-fixture.ts'))[method](...args), { method, args });
const grid = page.getByRole('region', { name: '学習スケジュール', exact: true });
const panel = page.getByRole('region', { name: '家庭教師からの指示' });
const row = key => grid.locator(`[data-grid-task="tutor-fixture-${key}"]`);
const lesson = key => row(key).locator('[data-tutor-day]').first();
const snapshot = () => fixture('tutorSnapshot');
async function generateAndSync(before) {
  const path = join(out, 'input.json');
  await writeFile(path, JSON.stringify(before), 'utf8');
  const { stdout } = await run(process.execPath, [cliRunner, out, executable, path], { windowsHide: true, timeout: 210000 });
  const { request, duplicate, ready } = JSON.parse(stdout);
  assert.equal(request.cliStarted, true);
  assert.equal(duplicate.duplicate, true);
  assert.ok((await fixture('applyTutorCandidate', ready)).length > 0);
  const after = await snapshot();
  assert.deepEqual(after.records, before.records);
  assert.equal(after.pointer.planId, 'tutor-sync-v1');
  return request.phaseCounts;
}

try {
  await page.goto(base + '/tests/timer-setup.html');
  await page.evaluate(async ({ email, password }) => (await import('/tests/timer-client.ts')).login(email, password), { email, password });
  await fixture('seedTutorBrowser');
  const initial = await generateAndSync(await snapshot());
  assert.equal(initial.grading, 3);
  assert.equal(initial.check, 5);
  assert.equal(initial.review, 1);
  await page.goto(base);
  await page.getByRole('button', { name: 'スケジュール', exact: true }).click();
  await grid.getByRole('button', { name: '全展開', exact: true }).click();
  await lesson('wrong').waitFor();
  assert.equal(await lesson('wrong').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(168, 203, 245)');
  assert.equal(await row('wrong').locator('.sheet-actual').first().evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(58, 161, 116)');
  await row('overdue').locator('.sheet-tutor-recovery').first().click();
  await panel.getByText(/期限後の回復予定（確定期限/).waitFor();
  await lesson('z-partial').click();
  await panel.getByText('予定済み工程と残工程').click();
  assert.match(await panel.getByRole('list', { name: '残工程', exact: true }).innerText(), /演習.*採点.*解き直し.*理解確認/s);
  await lesson('wrong').click();
  assert.match(await panel.innerText(), /解き直す問題\s+2\(1\)、3②/);
  assert.match(await panel.innerText(), /仮見積/);
  await page.screenshot({ path: join(out, 'desktop.png') });
  await panel.getByRole('button', { name: '解き直しを終えた', exact: true }).click();
  await panel.getByRole('button', { name: '自力で解けた', exact: true }).click();
  await panel.getByText('理解確認までできました。', { exact: false }).waitFor();

  await lesson('perfect').click();
  assert.match(await panel.innerText(), /解き直し（予備枠）/);
  assert.doesNotMatch(await panel.innerText(), /解き直す問題/);
  await panel.getByRole('button', { name: '演習を終えた', exact: true }).click();
  await panel.getByLabel('誤答数').fill('0');
  await panel.getByRole('button', { name: '採点結果を記録', exact: true }).click();
  await panel.getByRole('button', { name: '自力で解けた', exact: true }).waitFor();
  assert.doesNotMatch(await panel.innerText(), /解き直し（予備枠）/);

  await page.getByRole('button', { name: '学習', exact: true }).click();
  const todayPlan = page.getByRole('region', { name: '今日の学習プラン', exact: true });
  const newLesson = todayPlan.getByRole('listitem').filter({ hasText: '初めての演習' });
  await newLesson.waitFor();
  await page.locator('main').evaluate(el => el.scrollTop = 0);
  await page.screenshot({ path: join(out, 'today-desktop.png') });
  await newLesson.getByRole('button', { name: '学習を始める', exact: true }).click();
  await page.getByRole('button', { name: '学習タイマーを開始', exact: true }).click();
  const pause = page.getByRole('button', { name: '学習タイマーを一時停止', exact: true });
  await pause.waitFor();
  await page.waitForTimeout(2100);
  await pause.click();
  await page.getByRole('button', { name: '計測を終了して記録を保存', exact: false }).click();
  await panel.getByRole('button', { name: '範囲の演習を終えた', exact: true }).click();
  await panel.getByLabel('誤答数').fill('1');
  await panel.getByRole('button', { name: '採点結果を記録', exact: true }).click();
  await panel.getByText('番号が未登録の誤答', { exact: false }).waitFor();
  assert.doesNotMatch(await panel.innerText(), /解き直す問題/);
  await panel.getByLabel('誤答の問題番号').fill('4(2)');
  await panel.getByRole('button', { name: '問題番号を記録', exact: true }).click();
  await panel.getByText('解き直す問題 4(2)').waitFor();
  const latest = await snapshot();
  assert.equal(latest.records['tutor-fixture-new'].status, 'in_progress');
  assert.equal(latest.records['tutor-fixture-new'].history.length, 1);
  assert.deepEqual(latest.records['tutor-fixture-new'].planning.tutorProgress.assessment.questions, ['4(2)']);
  const revised = await generateAndSync(latest);
  const synced = await snapshot();
  assert.deepEqual(synced.current.items.find(item => item.taskId === 'tutor-fixture-perfect').tutor.steps.map(step => step.phase), ['check']);
  assert.deepEqual(synced.current.items.find(item => item.taskId === 'tutor-fixture-wrong').tutor.steps, []);
  assert.deepEqual(synced.current.items.find(item => item.taskId === 'tutor-fixture-new').tutor.steps.map(step => step.phase), ['correction', 'check']);
  await page.getByRole('button', { name: 'タスク詳細を閉じる' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('main').evaluate(el => el.scrollTop = 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: join(out, 'today-mobile.png') });
  await newLesson.getByRole('button', { name: '解き直す', exact: true }).click();
  await panel.getByText('解き直す問題 4(2)').waitFor();
  await panel.getByRole('button', { name: '解き直しを終えた', exact: true }).click();
  await panel.getByRole('button', { name: 'まだ解けない', exact: true }).click();
  await panel.getByRole('button', { name: '翌日以降に再復習', exact: true }).waitFor();
  await page.screenshot({ path: join(out, 'review-mobile.png') });
  await panel.getByRole('button', { name: '今日のプランに戻る', exact: true }).click();
  await todayPlan.getByRole('button', { name: 'これからの予定', exact: true }).click();
  await page.getByRole('button', { name: '課題詳細を閉じる', exact: true }).click();
  await grid.getByText(/今後取り組む候補/).click();
  await grid.getByRole('button', { name: /一部だけ入る課題/ }).first().waitFor();
  const mobileTimeline = grid.getByRole('region', { name: 'ガント一覧' });
  await mobileTimeline.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await lesson('z-partial').evaluate(button => {
    const timeline = button.closest('.sheet-scroll');
    const progress = button.closest('.sheet-row').querySelector('.wbs-progress');
    const slot = button.getBoundingClientRect();
    timeline.scrollLeft += slot.left - progress.getBoundingClientRect().right - 4;
    timeline.scrollTop += slot.top - timeline.getBoundingClientRect().top - timeline.clientHeight / 2;
  });
  await lesson('z-partial').click();
  await panel.getByText('予定済み工程と残工程', { exact: true }).waitFor();
  await page.screenshot({ path: join(out, 'mobile.png') });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ initial, revised, browser: 'passed', cliRan: 2, duplicateRunsSuppressed: 2 }));
} finally {
  await browser.close();
}
