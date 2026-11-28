import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { handleReplan, tutorInput } from '../scripts/schedule-sync/replan';
import { readReady } from '../scripts/schedule-sync/manifest';

const [root, executable, snapshotPath] = process.argv.slice(2);
const input = JSON.parse(await readFile(snapshotPath, 'utf8')) as Parameters<typeof tutorInput>[0];
if (input.binding.length !== 64 || input.tasks.some(({ task }) => !task.id.startsWith('tutor-fixture-'))) {
  throw Error('Browser fixtures only');
}
const ready = await readReady(root);
const rounds = [...new Set(input.tasks.map(({ task }) => task.unit))];
const options = {
  root, stateDir: join(root, 'state'), executable, events: [], rounds, input,
  source: ready?.source, available: tutorInput(input, rounds), stillCurrent: async () => true,
};
const request = await handleReplan(options);
if (request?.status !== 'published' || !request.cliStarted) {
  throw Error('Real tutor CLI did not publish: ' + JSON.stringify(request));
}
const duplicate = await handleReplan(options);
if (!duplicate?.duplicate) throw Error('Repeated input re-ran the CLI.');
console.log(JSON.stringify({ request, duplicate, ready: await readReady(root) }));
