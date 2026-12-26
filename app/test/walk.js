// Goes through the real app like a person would, both from scratch and with an opened project, saves, comes back and takes pictures.
//   npm run walk      In front, with a visible pointer: WATCH=1 node test/walk.js scratch      Needs ffmpeg for the made-up songs. Nothing here comes from a real project.
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright-core';
import { readScript } from '../../poc/src/script.js';
import { readTags } from '../core/mp3.js';
import { openBase, openedProject } from '../core/project.js';
import { artDmx, demoProject, demoSong } from './demo.js';

const root = path.resolve(import.meta.dirname, '..'), part = process.argv[2] ?? 'scratch', pictures = path.join(root, 'out/pictures'), work = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-light-shows-'));
fs.mkdirSync(pictures, { recursive: true });
const at = (n) => path.join(work, n), all = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).sort().filter((n) => fs.statSync(path.join(dir, n)).isFile()).map((n) => [n, fs.readFileSync(path.join(dir, n)).toString('base64')]));
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((n) => a[n] !== b[n]).sort();
const song = (n, title, bpm, first, note) => { demoSong(at(n), { title, bpm, first, note }); return { mp3: at(n), title, artist: 'Demo Band', bpm, first, ms: 96000 }; };
if (part === 'scratch') fs.mkdirSync(at('stick'));

let app, page, choose;
const errors = [], watch = !!process.env.WATCH;
const launch = async () => {
  app = await electron.launch({ args: [root, `--user-data-dir=${at('user')}`], cwd: root }); page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.setDefaultTimeout(6000);
  await page.emulateMedia({ colorScheme: process.env.DARK ? 'dark' : 'light' });
  if (watch) {
    await app.evaluate(({ app: a, BrowserWindow }) => { const [w] = BrowserWindow.getAllWindows(); w.maximize(); w.show(); w.setAlwaysOnTop(true); a.focus({ steal: true }); });
    // The mouse of a test cannot be seen, so a dot shows where it is.
    await page.evaluate(() => { const dot = Object.assign(document.createElement('div'), { ariaHidden: 'true' }); dot.style.cssText = 'position:fixed;left:-40px;top:0;width:26px;height:26px;margin:-13px;border-radius:50%;background:#ffb22499;border:3px solid #fff;box-shadow:0 0 12px #000;pointer-events:none;z-index:99;transition:scale .15s'; document.body.append(dot); addEventListener('pointermove', (e) => { dot.style.left = `${e.clientX}px`; dot.style.top = `${e.clientY}px`; }, true); addEventListener('pointerdown', () => { dot.style.scale = 0.6; }, true); addEventListener('pointerup', () => { dot.style.scale = 1; }, true); });
  }
};
choose = (...files) => app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: f }); }, files);
const shot = (name) => page.screenshot({ path: path.join(pictures, `${name}.png`) }), button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' }), go = (name) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name }).click(), said = (text) => page.locator('.toast', { hasText: text }).waitFor();
const quit = async () => { await app.close().catch(() => {}); }, crash = async () => { const gone = new Promise((ok) => app.process().once('exit', ok)); app.process().kill('SIGKILL'); await gone; };
const row = (name) => page.locator(`.lane[data-track="${name}"]`), blocks = (name) => row(name).locator('.block');
/** Draws a block with the mouse, from beat to beat in the 4 bars on the screen. */
const draw = async (name, from, to) => { await row(name).scrollIntoViewIfNeeded(); const b = await row(name).boundingBox(), w = b.width / 16, y = b.y + b.height / 3; await page.mouse.move(b.x + (from + 0.2) * w, y); await page.mouse.down(); await page.mouse.move(b.x + (to - 0.3) * w, y, { steps: 4 }); await page.mouse.up(); };
const save = async () => { await button('Save').click(); const sheet = page.getByRole('dialog', { name: 'These will run' }), ok = await Promise.race([sheet.waitFor().then(() => true), page.locator('.saved', { hasText: /^Saved$/ }).waitFor().then(() => false)]); if (ok) { await sheet.getByRole('button', { name: 'Save' }).click(); await page.locator('.saved', { hasText: /^Saved$/ }).waitFor(); } return ok; };
const project = (dir) => path.join(dir, fs.readdirSync(dir).find((n) => n.endsWith('.ssproj')));

try {
await launch();
if (part === 'scratch') {
  song('night.mp3', 'Night Bus', 124, 250, 55);
  await button(/^New project/).waitFor(); await shot('1-start');
  await button(/^New project/).click(); await page.getByRole('textbox', { name: 'Name' }).fill('Party Room'); await button('Start').click();

  // Four spots at once
  await page.getByRole('heading', { name: 'What light do you have?' }).waitFor(); await shot('2-first-light');
  await button('LED spot').click(); await button(/^4 channels/).click(); await button('Next').click();
  for (let i = 0; i < 3; i++) await button('One more').click();
  assert.deepEqual(await page.locator('.copies input').evaluateAll((l) => l.map((x) => x.value)), ['LED spot 1', '1', 'LED spot 2', '5', 'LED spot 3', '9', 'LED spot 4', '13']);
  await page.locator('.copies li').nth(1).getByLabel('Number').fill('3'); await page.locator('.copies .wrong').first().waitFor(); assert.ok(await button('Next: place them').isDisabled()); await shot('3-copies');
  await page.locator('.copies li').nth(1).getByLabel('Number').fill('5'); await button('Next: place them').click();
  const stage = await page.locator('.stage svg').first().boundingBox();
  await page.mouse.click(stage.x + stage.width * 0.35, stage.y + stage.height * 0.55); await page.getByText('3 to go').waitFor(); await button('Spread out').click(); await button('Done').click();
  await button('Back').first().click(); assert.equal(await page.locator('.list li').count(), 4);
  await page.keyboard.press('Meta+z'); assert.equal(await page.locator('.list li').count(), 0, 'one undo takes all copies back'); await page.keyboard.press('Meta+Shift+z'); assert.equal(await page.locator('.list li').count(), 4);
  const add = async (kind, mode, number) => { await button('Add a light').click(); await button(kind).click(); await button(mode).click(); await button('Next').click(); if (number) await page.locator('.copies').getByLabel('Number').fill(String(number)); await button('Next: place it').click(); await button('Place the rest for me').click(); await button('Back').first().click(); };
  await add('Moving head', /^7 channels/, 100); await add('Hazer', /^2 channels/, 511); await add('UV lamp', /^1 channel/, null);

  // The stage
  await button('Add to the stage').click(); await page.waitForTimeout(150); await shot('4-things'); await page.getByRole('dialog').getByRole('button', { name: 'Stand with T-bar' }).click();
  await page.getByLabel('Height').fill('2'); await page.getByLabel('Left, right').fill('-2.5'); await page.locator('.brand, .panel').getByRole('button', { name: 'Back' }).click();
  const lamp = page.locator('.stage [data-take="light 3"]'), before = await lamp.getAttribute('transform'), box = await lamp.locator('.ring').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + 70, box.y + 60, { steps: 6 }); await page.mouse.up();
  assert.notEqual(await lamp.getAttribute('transform'), before, 'a light can be dragged');
  await button('Both').click(); await page.waitForTimeout(300); await shot('5-stage'); await button('Front').click();
  await page.keyboard.press('Escape'); await page.locator('summary', { hasText: 'Positions' }).click(); await button('New').click(); await page.locator('.panel').getByRole('textbox', { name: 'Name' }).fill('Dance floor'); await page.getByRole('slider', { name: 'Moving head points at' }).click({ position: { x: 60, y: 30 } }); await shot('6-position');

  // A song and its show
  await go('Songs'); await choose(at('night.mp3')); await button('Add songs').click(); await button(/^Night Bus/).click(); await button('Make a show').click();
  await page.locator('.part').first().waitFor(); assert.ok(await page.locator('.part').count() > 1, 'parts are found');
  await button('Details').click(); assert.ok(Math.abs(Number(await page.getByLabel('Tempo').inputValue()) - 124) < 0.01, 'the tempo is found'); await button('Look').click();
  await button('House party').click(); await page.locator('.part').nth(1).click(); await button('Drop').click(); await page.getByLabel('Part', { exact: true }).fill('Big one');
  const edge = page.getByRole('slider', { name: 'Border after Part 1' }), was = Number(await edge.getAttribute('aria-valuenow')); await edge.focus(); const to = () => edge.getAttribute('aria-valuenow').then(Number); await page.keyboard.press('ArrowRight'); assert.equal(await to(), was + 1); await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('ArrowLeft'); assert.equal(await to(), was + 4);
  await page.getByRole('combobox', { name: 'For' }).selectOption({ label: 'LED spot 2' }); await button('On').click(); await button('Green').click(); await page.waitForTimeout(300); await shot('7-look');

  // Beats
  await page.locator('.part').first().click({ position: { x: 4, y: 40 } }); await button('Beats').click();
  await draw('All lights', 0, 4); await button('Red').click(); await draw('LED spot 1', 4, 8); await button('Strobe').click();
  await button('½').click(); await draw('LED spot 2', 8, 10); await button('1').click(); await draw('Moving head', 0, 8); await button('Move').click();
  await button('Repeat these bars').click(); await said('Repeats to the end'); await draw('Hazer: Haze 1', 2, 4);
  await page.waitForTimeout(300); await shot('8-beats');
  await page.locator('.row-head', { hasText: 'All lights' }).click(); await button('Pattern…').click(); await button('Strobe, beat 16').click(); await page.getByLabel('Different ending').check(); await button('Dark, beat 9').last().click(); await shot('9-pattern'); await button('Use it').click();
  const made = await page.locator('.block').count(); await page.keyboard.press('Meta+z'); assert.notEqual(await page.locator('.block').count(), made, 'undo'); await page.keyboard.press('Meta+Shift+z'); assert.equal(await page.locator('.block').count(), made, 'redo');
  await button('Play').click(); await page.waitForTimeout(2300); await shot('10-playing'); await button('Pause').click();
  const lit = await page.locator('.stage [data-row]').evaluateAll((l) => l.filter((x) => Number(x.style.getPropertyValue('--l')) > 0).length); assert.ok(lit > 0, 'the picture shows light');

  // Saving, and what is in the files then
  await choose(at('stick')); assert.ok(await save(), 'it says that the hazer will run');
  const dir = project(at('stick/SoundSwitch')), base = openBase(dir), lights = openedProject(base).lights;
  assert.deepEqual(lights.map((l) => [l.name, l.address + 1, l.size]), [['LED spot 1', 1, 4], ['LED spot 2', 5, 4], ['LED spot 3', 9, 4], ['LED spot 4', 13, 4], ['Moving head', 100, 7], ['Hazer', 511, 2], ['UV lamp', 17, 1]]);
  const tag = readTags(fs.readFileSync(at('stick/Night Bus.mp3'))), show = readScript(fs.readFileSync(path.join(dir, `{${tag.id}}.ssfile`))), rows = show.venues[0].rows, on = (id) => rows.find((r) => r.id === id).lanes.some((l) => l.keys.some((k) => k.level > 0));
  assert.deepEqual([3, 4, 5, 6, 7, 9].map(on), [true, true, true, true, true, true], 'lights are lit'); assert.ok(show.cues.length > 1, 'the hazer is switched'); assert.ok(rows.find((r) => r.id === 7).shapes.length, 'it moves');
  assert.equal(readTags(fs.readFileSync(at('night.mp3'))).id ?? null, null, 'the file that was added is not changed');

  // Closing and coming back, with the app's own folder emptied
  const files = all(at('stick')); await quit(); fs.rmSync(at('user'), { recursive: true, force: true }); await launch();
  await choose(at('stick')); await button(/^Open location/).click(); await button(/^Night Bus/).click(); await button('Beats').click(); await page.waitForTimeout(300); assert.equal(await page.locator('.block').count(), made, 'the beats are still there'); assert.equal(await page.getByLabel('Part', { exact: true }).inputValue(), 'Part 1');
  await go('Stage'); assert.equal(await page.locator('.stage .thing').count(), 6, 'the stage is still there'); assert.deepEqual(changed(files, all(at('stick'))), [], 'opening changes nothing');
  // What is not saved survives a crash
  await button(/LED spot 1/).first().click(); await page.locator('.panel').getByRole('textbox', { name: 'Name' }).fill('Left spot'); await page.waitForTimeout(500); await crash(); await launch();
  await page.locator('.saved.not').waitFor(); await go('Stage'); await page.locator('.list b', { hasText: 'Left spot' }).waitFor(); await button('All projects').click(); await shot('11-unsaved'); await button('Don’t save').click(); await button(/^Party Room/).waitFor(); await shot('12-recent');
  assert.deepEqual(changed(files, all(at('stick'))), []);
} else {
  const sun = song('sun.mp3', 'Morning Sun', 128, 400, 62), old = song('old.mp3', 'Old Street', 120, 100, 49), harbour = song('harbour.mp3', 'Harbour Lights', 126, 180, 52);
  demoProject(at('stick'), [sun, old, harbour]); demoSong(at('stick/Night Bus.mp3'), { title: 'Night Bus', bpm: 124, first: 250 });
  const first = all(at('stick'));
  await choose(at('stick')); await button(/^Open location/).click(); await button(/^Harbour Lights/).waitFor(); await button(/^No show ?1$/).waitFor(); await shot('20-songs');
  assert.ok(await button('Save').isDisabled());

  // A SoundSwitch show: looking at it changes nothing
  await button(/^Harbour Lights/).click(); await page.locator('.part').first().waitFor(); await button('Beats').click(); await page.waitForTimeout(300); await shot('21-soundswitch'); await page.locator('.saved', { hasText: /^Saved$/ }).waitFor();
  await blocks('All lights').first().click(); await button('Change colour 1').click(); await button('green').click(); await draw('LED bar right', 4, 8); await button('Strobe').click(); await page.waitForTimeout(250); await shot('22-soundswitch-changed');
  // A stage of its own, and a new show for a song that is here
  await go('Stage'); await page.getByRole('combobox', { name: 'Stage' }).selectOption({ label: 'Copy this stage…' }); await page.getByRole('textbox', { name: 'Name' }).fill('Garden'); await button('OK').click();
  await go('Songs'); await button('All songs').click(); await button(/^Night Bus/).click(); await button('Make a show').click(); await button('Easy evening').click();
  assert.equal(await save(), false, 'nothing risky runs');
  const second = all(at('stick')), in1 = changed(first, second), inside = (n) => n.includes('.ssproj/') && !n.includes('.djlights');
  assert.equal(in1.filter((n) => n.endsWith('.mp3')).join(), 'Night Bus.mp3', 'only that song gets an ID'); assert.equal(in1.filter((n) => inside(n) && n.endsWith('.ssfile')).length, 2); assert.ok(in1.filter(inside).length <= 4, `only what is needed: ${in1.filter(inside)}`); assert.ok(in1.some((n) => n.includes('.djlights')));
  await page.keyboard.press('Meta+s'); await said('Everything is saved already'); assert.deepEqual(changed(second, all(at('stick'))), []);

  // Changed by another program in the meantime
  await page.locator('.part').nth(1).click(); await button('Drop').click(); const night = path.join(project(at('stick/SoundSwitch')), `{${readTags(fs.readFileSync(at('stick/Night Bus.mp3'))).id}}.ssfile`), mine = fs.readFileSync(night);
  fs.writeFileSync(night, fs.readFileSync(path.join(path.dirname(night), 'SSAutoLoop1.ssfile'))); await button('Save').click(); await page.getByRole('dialog', { name: 'Changed by another program' }).waitFor(); await shot('23-conflict'); await button('Cancel').last().click(); assert.notDeepEqual(fs.readFileSync(night), mine, 'nothing is written without asking');
  await button('Save').click(); await button('Use mine').click(); await page.locator('.saved', { hasText: /^Saved$/ }).waitFor();
  // Back to the very first state
  await button('More').first().click(); await button('Restore a backup…').click(); await page.waitForTimeout(150); await shot('24-restore'); await page.locator('.choose button').last().click(); await said('Restored'); assert.deepEqual(changed(first, all(at('stick'))).filter((n) => !n.endsWith('.DS_Store')), [], 'everything is as it was, byte for byte');
  // A complete copy
  fs.mkdirSync(at('out')); await choose(at('out')); await button('More').first().click(); await button('Export a copy…').click(); await page.getByRole('dialog', { name: 'Your copy is ready' }).waitFor(); await shot('25-export'); await button('Done').click();
  const [name] = fs.readdirSync(at('out')); assert.deepEqual(changed(all(at('stick/SoundSwitch')), all(at(`out/${name}/SoundSwitch`))), []);

  // Live, with a player that is only pretended
  const taken = dgram.createSocket('udp4'); await new Promise((ok) => taken.bind(6454, ok));
  await go('Live'); await page.getByRole('heading', { name: 'Another program is listening' }).waitFor(); await shot('30-live-busy'); await new Promise((ok) => taken.close(ok)); await button('Try again').click(); await page.getByRole('heading', { name: 'Waiting for the Denon' }).waitFor(); await shot('31-live-waiting');
  const player = dgram.createSocket('udp4'), values = new Uint8Array(512), send = (u = 0) => new Promise((ok) => player.send(artDmx(values, u), 6454, '127.0.0.1', ok));
  await send(1); await page.getByRole('heading', { name: 'Data on another universe' }).waitFor(); await shot('32-live-universe');
  values.set([255, 0, 200, 60, 0, 120, 255, 30, 0, 0]); values[99] = 255; values.set([90, 150, 255, 255, 190, 0], 299);
  await send(); await page.locator('.status.connected').waitFor(); await page.waitForTimeout(150); await shot('33-live'); const seen = await page.locator('.stage [data-row="4"]').evaluate((e) => [e.style.getPropertyValue('--c'), Number(e.style.getPropertyValue('--l'))]); assert.deepEqual(seen, ['rgb(0 255 77)', 0.784]);
  await page.locator('.status.lost').waitFor({ timeout: 8000 }); await shot('34-live-lost'); await send(); await page.locator('.status.connected').waitFor(); player.close();
  await go('Songs'); const free = dgram.createSocket('udp4'); await new Promise((ok, no) => { free.once('error', no); free.bind(6454, ok); }); free.close();
  await page.locator('.saved', { hasText: /^Saved$/ }).waitFor();
}
  assert.deepEqual(errors, []);
  console.log(`Everything works (${part}). Pictures: ${pictures}`);
} catch (e) { await shot(`failed-${part}`).catch(() => {}); console.error(errors); throw e; } finally { await crash().catch(() => {}); fs.rmSync(work, { recursive: true, force: true }); }
