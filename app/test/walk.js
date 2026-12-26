// Goes through the real app like a person would, both from scratch and with an opened project, and takes pictures.
//   npm run walk      In front, with a visible pointer: WATCH=1 node test/walk.js scratch      Needs ffmpeg for the made-up songs. Nothing here comes from a real project.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright-core';
import { readScript } from '../../poc/src/script.js';
import { readTags } from '../core/mp3.js';
import { openBase, openedProject } from '../core/project.js';
import { demoProject, demoSong } from './demo.js';

const root = path.resolve(import.meta.dirname, '..'), part = process.argv[2] ?? 'scratch', pictures = path.join(root, 'out/pictures'), work = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-light-shows-'));
fs.mkdirSync(pictures, { recursive: true });
const at = (n) => path.join(work, n), hash = (dir) => createHash('sha256').update(fs.readdirSync(dir, { recursive: true }).sort().filter((n) => fs.statSync(path.join(dir, n)).isFile()).map((n) => `${n} ${createHash('sha256').update(fs.readFileSync(path.join(dir, n))).digest('hex')}`).join('\n')).digest('hex');
const song = (n, title, bpm, first, note) => { demoSong(at(n), { title, bpm, first, note }); return { mp3: at(n), title, artist: 'Demo Band', bpm, first, ms: 96000 }; };
const night = song('night.mp3', 'Night Bus', 124, 250, 55), sun = song('sun.mp3', 'Morning Sun', 128, 400, 62), old = song('old.mp3', 'Old Street', 120, 100, 49), harbour = song('harbour.mp3', 'Harbour Lights', 126, 180, 52);
demoSong(at('No tags here.mp3'), { bpm: 126, first: 300 });
demoProject(at('stick'), [sun, old, harbour]);

const app = await electron.launch({ args: [root, `--user-data-dir=${at('user')}`], cwd: root }), page = await app.firstWindow(), errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.setDefaultTimeout(5000);
const watch = !!process.env.WATCH;
if (watch) {
  await app.evaluate(({ app: a, BrowserWindow }) => { const [w] = BrowserWindow.getAllWindows(); w.maximize(); w.show(); w.setAlwaysOnTop(true); a.focus({ steal: true }); });
  // The mouse of a test cannot be seen, so a dot shows where it is.
  await page.evaluate(() => { const dot = Object.assign(document.createElement('div'), { ariaHidden: 'true' }); dot.style.cssText = 'position:fixed;left:-40px;top:0;width:26px;height:26px;margin:-13px;border-radius:50%;background:#ffb22499;border:3px solid #fff;box-shadow:0 0 12px #000;pointer-events:none;z-index:99;transition:scale .15s'; document.body.append(dot); addEventListener('pointermove', (e) => { dot.style.left = `${e.clientX}px`; dot.style.top = `${e.clientY}px`; }, true); addEventListener('pointerdown', () => { dot.style.scale = 0.6; }, true); addEventListener('pointerup', () => { dot.style.scale = 1; }, true); });
}
const choose = (file) => app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, file);
const shot = (name) => page.screenshot({ path: path.join(pictures, `${name}.png`) });
const button = (name, exact = true) => page.getByRole('button', { name, exact }), step = (name) => page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name }).click();
const lane = (name) => page.locator(`.lane[data-track="${name}"]`);
/** Draws a block with the mouse. Beats are counted from the start of the song. */
const draw = async (name, from, to) => {
  await lane(name).evaluate((e) => { e.closest('.timeline').scrollTop = e.parentElement.offsetTop - 110; });
  const b = await lane(name).boundingBox(), first = 0.5, x = (beat) => b.x + (beat + first) * 12, y = b.y + b.height / 2;
  await page.mouse.move(x(from) + 5, y); await page.mouse.down(); await page.mouse.move(x((from + to) / 2), y, { steps: 3 }); await page.mouse.move(x(to), y, { steps: 3 }); await page.mouse.up();
};
const made = async () => { await button('Make the folder for the stick…').click(); await page.getByText('The folder is ready').waitFor(); const n = fs.readdirSync(at('out')).map((x) => at(`out/${x}`)); return n.sort((a, b) => fs.statSync(b).birthtimeMs - fs.statSync(a).birthtimeMs)[0]; };
fs.mkdirSync(at('out'));

try {
if (part === 'scratch') {
  // From scratch
  await page.getByText('Start from scratch').waitFor();
  await shot('1-start');
  await page.getByLabel('Name of the project').fill('Party Room');
  await button('Start a new project').click();
  await button('UV lamp, only on or off', false).click();
  await page.getByLabel('First channel').fill('496');
  await button('+ Add a light').click(); await button('LED light with dimmer', false).click(); await page.getByLabel('Name', { exact: true }).fill('LED left');
  await button('+ Add a light').click(); await button('LED light with dimmer', false).click(); await page.getByLabel('Name', { exact: true }).fill('LED right, next to the big speaker');
  await button('+ Add a light').click(); await button('Hazer', false).last().click(); await page.getByLabel('First channel').fill('511');
  await button('+ Add a light').click(); await button('Relay box', false).click(); await page.getByLabel('First channel').fill('496');
  await page.getByText('is already used by UV lamp').first().waitFor();
  await shot('2-lights-problem');
  await page.getByLabel('First channel').fill('100'); await page.getByLabel('Name of channel 100').fill('Mirror ball');
  await button('Remove channel 103').click(); await button('Remove channel 102').click();
  await shot('3-lights');

  await button('+ Add a light').click(); await button('Moving light', false).click(); await page.getByLabel('First channel').fill('200');
  await button('+ New position').click(); await page.getByLabel('Name', { exact: true }).fill('Dance floor'); await page.getByRole('slider', { name: 'Left to right' }).fill('30'); await page.getByRole('slider', { name: 'Down to up' }).fill('20');
  await shot('3b-position');

  await step(/^Songs/); await choose(night.mp3); await button('Choose an MP3…').click();
  await page.getByRole('heading', { name: 'Night Bus' }).waitFor();
  const bpm = Number(await page.getByLabel('Tempo').inputValue()), first = Number(await page.getByLabel('First beat').inputValue());
  assert.ok(Math.abs(bpm - 124) < 0.01 && Math.abs(first - 250) < 12, `found ${bpm} bpm, first beat at ${first} ms`);
  await page.getByLabel('First beat').fill('250');
  await page.waitForTimeout(300); await shot('4-song');

  await button('Make a new show').click();
  await draw('UV lamp', 0, 8); await draw('UV lamp', 16, 24); await button('Blink').click();
  await draw('LED left', 0, 16); await button('Pulse').click(); await button('red').click(); await button('pink').click(); await button('blue').click();
  await draw('LED right, next to the big speaker', 16, 32); await button('Swell').click();
  await draw('Relay box: Mirror ball', 8, 32); await draw('Hazer: Hazer 1', 24, 26); await page.getByLabel('Value, 0 to 255').fill('120');
  await draw('Moving light', 0, 16); await button('Fade in').click(); await button('cyan').click(); await button('pink').click(); await button('Flow').click();
  await button('More of Moving light').click();
  await draw('Moving light: Position', 0, 8); await button('Dance floor').click(); await draw('Moving light: Movement', 8, 24); await page.getByRole('combobox', { name: 'Movement' }).selectOption('Lying eight');
  await shot('5b-movement');
  await button('Repeat until the end of the song').click();
  await page.locator('.block').nth(2).focus();
  assert.equal(new Set(await page.locator('.lane').evaluateAll((l) => l.map((x) => x.getBoundingClientRect().left))).size, 1, 'all rows start at the same place');
  await button('Play').click(); await page.waitForTimeout(2600); await shot('5-show'); await button('Stop').click();
  const blocks = await page.locator('.block').count();
  await page.keyboard.press('Meta+z'); assert.ok(await page.locator('.block').count() < blocks, 'undo'); await page.keyboard.press('Meta+Shift+z'); assert.equal(await page.locator('.block').count(), blocks, 'redo');

  await step('Put on the stick'); await choose(at('out')); const fresh = await made();
  await shot('6-export');
  const again = openBase(fresh), lights = openedProject(again).lights;
  assert.deepEqual(lights.map((l) => [l.name, l.address + 1, l.size]), [['UV lamp', 496, 1], ['LED left', 1, 4], ['LED right, next to the big speaker', 5, 4], ['Hazer', 511, 2], ['Relay box', 100, 2], ['Moving light', 200, 7]]);
  const tag = readTags(fs.readFileSync(path.join(fresh, 'Night Bus.mp3'))), show = readScript(fs.readFileSync(path.join(again.dir, `{${tag.id}}.ssfile`)));
  assert.equal(again.songs[0].guid, tag.id);
  const rows = show.venues[0].rows, lit = (id) => rows.find((r) => r.id === id).lanes.some((l) => l.keys.some((k) => k.level > 0));
  assert.deepEqual([3, 4, 5, 6, 7, 8].map(lit), [true, true, true, false, false, true], 'lights are lit');
  assert.ok(show.cues.length > 2, 'the relay is switched');
  const head = rows.find((r) => r.id === 8); assert.ok(head.positions.at.length > 1 && head.shapes[0].kind === 5, 'it moves');

  // Closing and coming back
  await button('‹ All projects').click(); await page.getByText('Continue').waitFor(); await shot('11-continue');
  await button('Party Room', false).click(); await step(/^Shows/); assert.equal(await page.locator('.block').count(), blocks, 'the work is still there');
} else {
  // An existing project
  const before = hash(at('stick'));
  await choose(at('stick')); await button('Open a project…').click();
  await page.getByRole('heading', { name: 'Village Hall' }).waitFor();
  await step('Put on the stick'); await choose(at('out')); const same = await made();
  assert.equal(hash(path.join(same, 'SoundSwitch')), hash(at('stick/SoundSwitch')), 'exporting an unchanged project gives the same files');
  await step(/^Lights/); await button('UV tubes', false).first().click(); await page.getByLabel('First channel').fill('120');
  await shot('7-opened-lights');
  await step(/^Songs/); await page.getByLabel('Search for title or artist').fill('harbour'); await page.waitForTimeout(400); await button('Harbour Lights', false).first().click();
  await shot('7a-opened-song'); await button('View and edit its show').click(); await page.locator('.block canvas').first().waitFor(); await page.waitForTimeout(200);
  await shot('7b-opened-show'); const parts = await page.locator('.block').count(); assert.ok(parts > 8, 'the show of the project is there');
  await page.locator('.lane[data-track="All lights"] .block').nth(1).focus(); await shot('7c-opened-part'); await button('Change colour 1').click(); await button('green').click();
  await page.locator('.lane[data-track="All moving lights: Position"] .block').nth(1).focus(); await button('Dance floor').click(); await button('More of Moving head').click(); await draw('Moving head: Movement', 4, 12);
  await page.locator('.lane[data-track="All lights"] .block').nth(1).focus(); await shot('7d-opened-changed');
  await step(/^Songs/); await button('+ Take one from this project').click(); await page.getByLabel('Search for title or artist').fill('street');
  await page.waitForTimeout(500); await shot('8-opened-search');
  await button('Old Street', false).first().click(); await button('Replace it with a new one').click();
  await draw('LED bar left', 0, 12); await button('green').click(); await draw('UV tubes', 4, 12);
  await step(/^Songs/); await choose(at('No tags here.mp3')); await button('+ Add an MP3').click(); await page.getByRole('heading', { name: 'No tags here' }).waitFor(); await page.getByLabel('Title').fill('Brand New');
  await button('Make a new show').click(); await draw('LED bar right', 0, 16); await shot('9-opened-show');
  await step('Put on the stick'); await choose(at('out')); const changed = await made(); await page.locator('.page').evaluate((e) => { e.scrollTop = 1e6; }); await shot('10-opened-export');
  assert.equal(hash(at('stick')), before, 'the opened project was not touched');
  const a = openBase(at('stick')), b = openBase(changed), files = (d) => fs.readdirSync(d).sort(), differ = files(b.dir).filter((n) => !fs.existsSync(path.join(a.dir, n)) || !fs.readFileSync(path.join(a.dir, n)).equals(fs.readFileSync(path.join(b.dir, n))));
  assert.equal(openedProject(b).lights[0].address, 119); assert.equal(b.songs.length, 4); assert.equal(differ.length, 5, `only setup, song list and three shows differ: ${differ}`);
  assert.ok(fs.existsSync(path.join(changed, 'Brand New.mp3')));

}
  assert.deepEqual(errors, []);
  console.log(`Everything works (${part}). Pictures: ${pictures}`);
} catch (e) { await shot(`failed-${part}`); console.error(errors); throw e; } finally { await app.close(); fs.rmSync(work, { recursive: true, force: true }); }
