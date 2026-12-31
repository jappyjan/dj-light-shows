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
import { explain } from '../core/picture.js';
import { openBase, openedProject } from '../core/project.js';
import { describe } from '../core/setup.js';
import { OWN } from '../library/own.js';
import { artDmx, demoProject, demoSong, drawnPattern } from './demo.js';

/** Not the usual port, so that a player or this app can be running at the same time. */
const PORT = { scratch: 16454, opened: 16455, devices: 16456, relays: 16457 }[process.argv[2] ?? 'scratch'];
const root = path.resolve(import.meta.dirname, '..'), part = process.argv[2] ?? 'scratch', pictures = path.join(root, 'out/pictures'), work = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-light-shows-'));
fs.mkdirSync(pictures, { recursive: true });
const at = (n) => path.join(work, n), all = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).sort().filter((n) => fs.statSync(path.join(dir, n)).isFile()).map((n) => [n, fs.readFileSync(path.join(dir, n)).toString('base64')]));
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((n) => a[n] !== b[n]).sort();
const song = (n, title, bpm, first, note) => { demoSong(at(n), { title, bpm, first, note }); return { mp3: at(n), title, artist: 'Demo Band', bpm, first, ms: 96000 }; };
if (part !== 'opened') fs.mkdirSync(at('stick'));

let app, page, choose;
const errors = [], watch = !!process.env.WATCH;
const launch = async () => {
  app = await electron.launch({ args: [root, `--user-data-dir=${at('user')}`], cwd: root, env: { ...process.env, DJ_ARTNET_PORT: String(PORT) } }); page = await app.firstWindow();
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
} else if (part === 'devices') {
  let panel, sheet, search; const again = () => { panel = page.locator('.panel'); sheet = page.getByRole('dialog'); search = panel.getByRole('searchbox'); }; again();
  const BAR = OWN[0].modes[0], field = (name) => sheet.getByRole('textbox', { name, exact: true }), choice = (name) => sheet.getByRole('combobox', { name, exact: true }), press = (name) => sheet.getByRole('button', { name, exact: true }).click();
  const place = async () => { await button(/^Next: place/).click(); await button('Place the rest for me').click(); await button('Back').first().click(); };
  await button(/^New project/).click(); await page.getByRole('textbox', { name: 'Name' }).fill('Party Room'); await button('Start').click();

  // From the library, only with the keyboard
  await page.getByRole('heading', { name: 'What light do you have?' }).waitFor(); await search.fill('gigbar move ils'); await panel.locator('.found button').first().waitFor(); await shot('40-search');
  await search.press('Enter'); await button(/^52 channels \(EU\)/).click(); await shot('41-modes'); await button('Next').click(); await place();
  const add = async (text, mode, many = 1) => { await button('Add a light').click(); await search.fill(text); await panel.locator('.found button').first().click(); if (mode) await button(mode).click(); await button('Next').click(); for (let i = 1; i < many; i++) await button('One more').click(); await place(); };
  await add('CLPFLAT1TRI3WIR', /^6 channels|^6-channel/i); await add('nh-110', null); await add('wled', /preset/i, 3);

  // Nothing found: a simple one, made in a moment
  await button('Add a light').click(); await search.fill('Starfall 5'); await panel.getByText('Nothing found for').waitFor(); await shot('42-nothing');
  await panel.locator('.nothing').getByRole('button', { name: 'Make your own device…' }).click(); assert.equal(await field('Name').inputValue(), 'Starfall 5'); await field('How many channels').fill('5'); await shot('43-own-name'); await press('Next'); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'What channel 1 does', 'the keyboard goes along');
  for (const [i, does] of ['brightness', 'red', 'green', 'blue', 'strobe'].entries()) await choice(`What channel ${i + 1} does`).selectOption(does);
  // On the way from 5 to 12 the number is 1 for a moment. Nothing may be lost by that.
  await press('It has several parts or modes'); await field('Channels').press('Meta+a'); await page.keyboard.type('12'); await field('Channels').press('Meta+a'); await page.keyboard.type('5'); assert.equal(await choice('What channel 5 does').inputValue(), 'strobe'); assert.equal(await sheet.locator('.making-table tbody tr').count(), 5);
  await page.waitForTimeout(200); await shot('44-own-simple'); await press('Save device'); await button('Next').click(); await place();

  // A big one with everything, typed like from a manual: first what comes only once, the rest as copies
  await button('Add a light').click(); await button('Make your own device…').last().click(); await field('Name').fill('Big bar'); await field('How many channels').fill('52'); await press('Next'); await press('It has several parts or modes'); await field('Name of the mode').fill(BAR.name);
  const type = async (r, i) => {
    const li = sheet.locator('.values > li').nth(i); await press(i ? 'Next values' : 'Values');
    await li.getByLabel(/^What .* is$/).selectOption(r.what); await li.getByLabel(/^First value/).fill(String(r.from)); await li.getByLabel(/^Last value/).fill(String(r.to)); await li.getByLabel(/^Name of/).fill(r.name);
    for (const [n, c] of (r.what === 'colour' || r.what === 'lamp' ? r.colours : []).entries()) { if (n && !(await li.locator('input[type=color]').nth(n).count())) await li.getByRole('button', { name: /colour$/i }).last().click(); await li.locator('input[type=color]').nth(n).fill(c); }
    if (r.what === 'colour') while (await li.locator('input[type=color]').count() > r.colours.length) await li.getByRole('button', { name: `Remove colour ${r.colours.length + 1}` }).click();
    if (r.what === 'gobo') { await li.getByRole('button', { name: 'Picture' }).click(); await li.getByRole('button', { name: `Pattern ${r.shape}` }).click(); await li.getByLabel('Shakes').setChecked(!!r.shake); }
    if (await li.getByLabel('Which way').count()) await li.getByLabel('Which way').selectOption(String(r.way ?? 0));
    if (r.what !== 'gobo' && await li.getByLabel('How fast or strong').count()) await li.getByLabel('How fast or strong').selectOption(String(r.speed ?? 0));
  };
  const typed = new Map(), channel = async (c) => {
    await choice(`What channel ${c.at + 1} does`).selectOption(c.does); await field(`Name of channel ${c.at + 1}`).fill(c.name);
    if (c.fine !== undefined) await choice(`What channel ${c.fine + 1} does`).selectOption(`fine ${c.at}`);
    if (!c.ranges.length) return;
    await sheet.getByRole('button', { name: `Values of channel ${c.at + 1}`, exact: true }).click();
    const key = JSON.stringify(c.ranges);
    if (typed.has(key)) await choice('Same as another channel').or(choice('Same values as')).selectOption(String(typed.get(key))); else { typed.set(key, c.at); for (const [i, r] of c.ranges.entries()) await type(r, i); }
    if (c.name === 'Gobo wheel') { await sheet.getByRole('slider').fill('20'); await sheet.locator('.values > li').nth(3).getByLabel(/^Name of/).focus(); await sheet.locator('.values > li').nth(3).getByRole('button', { name: 'Picture' }).click(); await page.waitForTimeout(200); await shot('45-own-gobos'); }
    if (c.name === 'Colour wheel') await shot('46-own-colours');
    await press('Back to the channels');
  };
  const once = ['Par 1', 'Derby 1', 'Flash', 'Laser', 'Spot 1'], twice = ['Par 1', 'Derby 1', 'Spot 1'], order = BAR.parts.map((p) => p.name), have = [];
  for (const [i, name] of once.entries()) { if (i) { await press('Part'); } await field('Name of the part').fill(name); have.push(name); for (const c of BAR.parts.find((p) => p.name === name).channels) await channel(c); if (twice.includes(name)) { await press('Copy part'); have.push(name.replace('1', '2')); } }
  for (const [i, name] of order.entries()) { await sheet.getByRole('group', { name: 'Part', exact: true }).getByRole('button', { name, exact: true }).click(); while (have.indexOf(name) > i) { await press('Move to the left'); const at_ = have.indexOf(name); have.splice(at_ - 1, 0, ...have.splice(at_, 1)); } }
  await page.waitForTimeout(200); await shot('47-own-big'); await press('Save device');
  const kept = JSON.parse(fs.readFileSync(at('user/my-devices.json'), 'utf8')).devices.find((d) => d.name === 'Big bar'); assert.deepEqual(kept.modes, structuredClone(OWN[0].modes.slice(0, 1)), 'typed by hand it is the same as in the library');
  await button('Next').click(); await place();
  assert.deepEqual(await page.locator('.list li').allTextContents().then((l) => l.length), 8); await shot('48-lights');

  // The live view shows both bars the same, and the channel view says what the values are
  const player = dgram.createSocket('udp4'), values = new Uint8Array(512), sending = setInterval(() => player.send(artDmx(values), PORT, '127.0.0.1', () => {}), 40), dmx = () => page.waitForTimeout(200), bars = [0, 71];
  const set = (o) => { for (const at_ of bars) for (const [c, v] of Object.entries(o)) values[at_ + Number(c) - 1] = v; };
  const drawn = (name) => page.locator('.lightbox').evaluateAll((all, n) => all.map((g) => (g.querySelectorAll('[data-row]').length === 8 ? [...g.querySelectorAll('[data-row]')].map((e) => [e.style.getPropertyValue('--c'), e.style.getPropertyValue('--l'), e.querySelector('.gobo').dataset.shape, e.querySelector('.gobo').getAttribute('transform'), [...(e.querySelector('.rays')?.children ?? [])].map((r) => r.getAttribute('transform') + r.style.stroke)]) : null)).filter(Boolean), name);
  const looks = { quiet: { 2: 255, 9: 255, 15: 255, 20: 60, 22: 255, 26: 200, 28: 160, 32: 120, 34: 90, 35: 128, 37: 90, 40: 31, 41: 20, 42: 255, 43: 5, 44: 128, 46: 90, 49: 52, 50: 28, 51: 255, 52: 5 }, flashing: { 7: 120, 31: 200, 33: 90, 41: 150, 43: 40, 50: 220, 52: 180, 40: 240 } };
  await go('Live'); set(looks.quiet); values[52] = 0; values[53] = 0; values[58] = 0; values.set([255, 7, 200, 12, 0, 1], 60); values.set([200, 255, 90, 0, 0], 66); await dmx(); await page.locator('.status.connected').waitFor();
  // The LED spot shows the colour of its programme channel.
  const cameo = () => page.locator('.lightbox').evaluateAll((all) => all.map((g) => g.querySelectorAll('[data-row]')).filter((r) => r.length === 1 && r[0].style.getPropertyValue('--c') === 'rgb(255 0 255)' && Number(r[0].style.getPropertyValue('--l')) > 0.9).length);
  values[52] = 255; values[57] = 55; await dmx(); assert.equal(await cameo(), 1, 'a colour programme');
  for (const name of ['quiet', 'flashing']) { set(looks[name]); await dmx(); const [a, b] = await drawn(); assert.deepEqual(a, b, `the bar from the library and the one made by hand look the same: ${name}`); if (name === 'quiet') assert.deepEqual([a[0][0], a[0][2], a[6][2], a[3][1] > 0], ['rgb(0 255 0)', 'swirl', 'star', true]); await shot(`49-live-${name}`); }
  set(looks.quiet); set({ 7: 0, 31: 0, 33: 0 }); await dmx(); await button('Channels').click(); const says = (n) => page.locator('.channel').nth(n - 1).evaluate((e) => [e.querySelector('b').textContent, e.querySelector('small').textContent]);
  await page.waitForTimeout(1100); set({ 41: 25 }); await dmx(); assert.deepEqual([await says(41), await says(112), await says(62), await says(500)], [['25', 'Gobo 4'], ['25', 'Gobo 4'], ['7', 'Preset 7'], ['0', '']]); assert.equal(await page.locator('.channel.changed').count(), 2); await shot('50-channels');
  const speed = await page.evaluate(() => new Promise((ok) => { let n = 0; const from = performance.now(), go_ = () => { if (++n === 60) ok(60000 / (performance.now() - from)); else requestAnimationFrame(go_); }; go_(); })); assert.ok(speed > 30, `${speed} pictures a second`);
  await button('Stage').last().click(); await page.locator('.status.connected').waitFor();
  // With less movement wanted nothing flashes, and a sign says that it would
  await page.emulateMedia({ reducedMotion: 'reduce' }); set(looks.flashing); await dmx(); assert.ok(await page.locator('[data-strobe=on]').count() >= 6); await page.waitForTimeout(300); await shot('57-live-less-movement'); await page.emulateMedia({ reducedMotion: 'no-preference' }); set(looks.quiet); set({ 41: 25 }); await dmx();

  // A picture of one's own for a pattern
  fs.writeFileSync(at('one-colour.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="99" height="99"><rect width="99" height="99" fill="#fdfdfd"/></svg>'); fs.writeFileSync(at('arrow.svg'), drawnPattern); fs.writeFileSync(at('notes.txt'), 'no picture'); fs.writeFileSync(at('broken.png'), 'no picture');
  await go('Stage'); await page.locator('.list button', { hasText: 'Big bar' }).click(); await button('Edit device…').click(); await sheet.getByRole('button', { name: 'Values of channel 41', exact: true }).click(); const third = sheet.locator('.values > li').nth(3); await third.getByRole('button', { name: 'Picture' }).click();
  for (const n of ['notes.txt', 'broken.png']) { await sheet.locator('input[type=file]').setInputFiles(at(n)); await third.getByText('not a picture that can be used').waitFor(); } await sheet.locator('input[type=file]').setInputFiles(at('one-colour.svg')); await third.getByText('only one colour').waitFor();
  await sheet.locator('input[type=file]').setInputFiles(at('arrow.svg')); await third.getByRole('button', { name: 'Your picture 1' }).waitFor(); await page.waitForTimeout(200); await shot('51-own-picture'); await press('Back to the channels'); await press('Save');
  await go('Live'); set({ 41: 20 }); await dmx(); await dmx(); await page.waitForTimeout(150); assert.deepEqual((await drawn()).map((b) => b[0][2]), ['swirl', 'own0']); await shot('52-live-own-picture'); clearInterval(sending); player.close();

  // Choosing by name in a show
  await go('Songs'); song('night.mp3', 'Night Bus', 124, 250, 55); await choose(at('night.mp3')); await button('Add songs').click(); await button(/^Night Bus/).click(); await button('Make a show').click(); await page.locator('.part').first().waitFor();
  await button('House party').click(); await button('Beats').click(); await button('More rows').click(); const line = (await page.locator('.lane').evaluateAll((l) => l.map((x) => x.dataset.track))).find((t) => /^Spot 1.*Big bar.*Gobo wheel/.test(t)); await draw(line, 0, 8);
  await page.locator('.named').getByRole('button', { name: 'Gobo 3', exact: true }).click(); assert.equal(await row(line).locator('.block').textContent(), 'Gobo 3'); await page.keyboard.press('Escape'); await row(line).locator('.block').click(); assert.equal(await row(line).locator('.block[aria-pressed=true]').count(), 1, 'a click chooses a block with a text'); assert.equal(await row(line).locator('.block').count(), 1); const v3 = Number(await page.getByLabel('Value, 0 to 255').inputValue()); assert.ok(v3 >= 18 && v3 <= 23); { const r = await page.locator('.ruler').boundingBox(), l = await row(line).boundingBox(); await page.mouse.click(l.x + l.width * 0.27, r.y + r.height / 2); } await page.waitForTimeout(300); await shot('53-by-name');
  await page.locator('.tools').getByRole('button', { name: 'Channels' }).click(); await page.waitForTimeout(200); assert.deepEqual(await says(112), [String(v3), 'Gobo 3']); await shot('54-channels-in-show'); await page.locator('.tools').getByRole('button', { name: 'Front' }).click();

  // Saved, opened on another Mac, and deleted
  await choose(at('stick')); await save(); const dir = project(at('stick/SoundSwitch')), lights = openedProject(openBase(dir)).lights; assert.deepEqual(lights.map((l) => [l.size, l.parts.length]), [[52, 8], [6, 1], [2, 1], [2, 1], [2, 1], [2, 1], [5, 1], [52, 8]]);
  const files = all(at('stick')); await quit(); fs.rmSync(at('user'), { recursive: true, force: true }); await launch(); again(); await choose(at('stick')); await button(/^Open location/).click(); await go('Stage'); await page.locator('.list button', { hasText: 'Big bar' }).click(); await panel.getByText('Made by you').waitFor(); await shot('55-light-panel');
  await button('Not this device').click(); await panel.getByText('Not known').waitFor(); await page.keyboard.press('Meta+z'); await panel.getByText('Made by you').waitFor();
  await button('Back').first().click(); await button('Add a light').click(); await panel.locator('.found button', { hasText: 'Big bar' }).click(); await button('Delete device…').click(); await sheet.getByText('1 light in this project is this device').waitFor(); await shot('56-delete'); await press('Delete');
  await panel.getByRole('heading', { name: 'What is it?' }).waitFor(); await button('Back').first().click(); await page.locator('.list button', { hasText: 'Big bar' }).click(); await panel.getByText('Not known').waitFor(); await page.locator('.saved', { hasText: 'Unsaved changes' }).waitFor(); assert.deepEqual(changed(files, all(at('stick'))), []);
  await save(); assert.deepEqual(changed(files, all(at('stick'))).map((n) => path.basename(n)), ['project.json'], 'a device of your own is only in the file of the app');
} else if (part === 'relays') {
  const panel = () => page.locator('.panel'), inside = (name) => panel().getByRole('button', { name, exact: typeof name === 'string' }), place = async () => { await button(/^Next: place/).click(); await button('Place the rest for me').click(); await button('Back').first().click(); };
  await button(/^New project/).click(); await page.getByRole('textbox', { name: 'Name' }).fill('Party Room'); await button('Start').click(); await page.getByRole('heading', { name: 'What light do you have?' }).waitFor();
  await button('LED spot').click(); await button(/^4 channels/).click(); await button('Next').click(); await button('One more').click(); await place();
  // A relay box has no place of its own. Right after adding it, it asks what is connected
  await button('Add a light').click(); await button('Relay box').click(); await button(/^4 channels/).click(); await button('Next').click(); await panel().locator('.copies').getByLabel('Number').fill('200'); await button('Next: what is connected').click();
  await panel().getByRole('heading', { name: 'What is connected' }).waitFor(); assert.equal(await page.locator('.lightbox').count(), 2, 'the box is not in the picture'); await page.waitForTimeout(150); await shot('60-box-empty');
  await button('Back').first().click(); await panel().getByRole('button', { name: 'Say what is connected' }).waitFor(); await shot('61-list-hint'); await button('Say what is connected').click();
  const relay = (n) => panel().locator('.wires .list button').nth(n - 1), open = async (n, kind, name) => { await relay(n).click(); if (n === 1) { await page.waitForTimeout(150); await shot('62-choose'); } await inside(kind).click(); if (name) await panel().getByRole('textbox', { name: 'Name' }).fill(name); };
  await open(1, 'Lamp', 'Bar lamp left'); await inside('Dimmable').click(); await panel().getByLabel('How many on this channel').fill('3'); await panel().locator('summary').click(); await panel().getByLabel('Left, right').fill('-3'); await panel().getByLabel('Height').fill('2.6'); await page.waitForTimeout(200); await shot('63-lamp'); await inside('Back').click();
  await open(2, 'Lamp', 'Exit lamp'); assert.equal(await inside('On/off').getAttribute('aria-pressed'), 'true'); await inside('Red').click(); await inside('Back').click();
  await open(3, 'Fan', 'Stage fan'); await inside('Back').click(); await open(4, 'Nothing'); await inside('Back').click(); await page.waitForTimeout(200); await shot('64-box-done');
  assert.equal(await page.locator('.lightbox').count(), 5); const at_ = (key) => page.locator(`.stage [data-take="light ${key}"]`).first(), before = await at_('5/1').getAttribute('transform'), other = await at_('5/0').getAttribute('transform');
  // Each is moved by itself, undone, copied with the box and taken away again
  { const b = await at_('5/1').locator('.ring').boundingBox(), [x, y] = [b.x + b.width / 2, b.y + b.height / 2]; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 90, y + 60, { steps: 6 }); await page.mouse.up(); }
  assert.notEqual(await at_('5/1').getAttribute('transform'), before); assert.equal(await at_('5/0').getAttribute('transform'), other, 'the other lamp stays'); await page.keyboard.press('Meta+z'); assert.equal(await at_('5/1').getAttribute('transform'), before); await page.keyboard.press('Meta+Shift+z');
  await button('Back').first().click(); await button('Back').first().click(); assert.deepEqual(await page.locator('.list .list b').allTextContents(), ['Bar lamp left', 'Exit lamp', 'Stage fan']); await page.locator('.list button', { hasText: 'Relay box' }).click(); await inside('Copy').click(); assert.equal(await page.locator('.lightbox').count(), 8); await page.waitForTimeout(150); await shot('65-copy');
  await page.keyboard.press('Meta+z'); assert.equal(await page.locator('.lightbox').count(), 5); await button('Both').click(); await page.keyboard.press('Escape'); await page.waitForTimeout(200); await shot('66-both'); await button('Front').click();

  // A show: rows by the names of what is connected, a percentage for the one that dims
  song('night.mp3', 'Night Bus', 124, 250, 55); await go('Songs'); await choose(at('night.mp3')); await button('Add songs').click(); await button(/^Night Bus/).click(); await button('Make a show').click(); await page.locator('.part').first().waitFor(); await button('House party').click(); await button('Beats').click(); await button('More rows').click();
  const lit = () => page.locator('.stage [data-row*="/"]').evaluateAll((l) => Object.fromEntries(l.map((e) => [e.dataset.row, Number(e.style.getPropertyValue('--l'))]))), seek = async (beat) => { const l = await row('Exit lamp').boundingBox(), r = await page.locator('.ruler').boundingBox(); await page.mouse.click(l.x + (beat + 0.5) * l.width / 16, r.y + r.height / 2); await page.waitForTimeout(200); };
  await page.waitForTimeout(400); await seek(1); assert.deepEqual(await lit(), { '5/0': 0, '5/0.1': 0, '5/0.2': 0, '5/1': 0, '5/2': 0 }, 'a look for all lights turns nothing on');
  await draw('Bar lamp left', 0, 4); await draw('Bar lamp left', 4, 8); await page.locator('.brush').getByRole('slider', { name: /^Brightness/ }).fill('50'); assert.deepEqual(await blocks('Bar lamp left').allTextContents(), ['100%', '50%']); await page.waitForTimeout(200); await shot('67-dimmed-block'); await draw('Exit lamp', 4, 12);
  assert.equal(await blocks('Exit lamp').textContent(), 'On'); await page.waitForTimeout(400); const seen = async (beat) => { await seek(beat); const l = await lit(); assert.equal(l['5/0'], l['5/0.2'], 'all three on the channel'); return [l['5/0'], l['5/1'], l['5/2']]; };
  assert.deepEqual([await seen(1), await seen(5), await seen(9), await seen(13)], [[1, 0, 0], [0.502, 1, 0], [0, 1, 0], [0, 0, 0]]); await seek(5); await shot('68-show');
  await page.locator('.tools').getByRole('button', { name: 'Channels' }).click(); await page.waitForTimeout(200); const says = (n) => page.locator('.channel').nth(n - 1).evaluate((e) => [e.querySelector('em').textContent, e.querySelector('b').textContent, e.querySelector('small').textContent]);
  assert.deepEqual([await says(200), await says(201), await says(202)], [['Bar lamp left', '128', '50%'], ['Exit lamp', '255', 'On'], ['Stage fan', '0', 'Off']]); await page.locator('.channel').nth(199).scrollIntoViewIfNeeded(); await shot('69-channels'); await page.locator('.tools').getByRole('button', { name: 'Front' }).click();
  // On and off, and back to dimmable: the blocks stay
  await go('Stage'); await page.locator('.list .list button', { hasText: 'Bar lamp left' }).click(); await inside('On/off').click(); await go('Songs'); await button('Beats').click(); await page.waitForTimeout(300); assert.deepEqual(await blocks('Bar lamp left').allTextContents(), ['On', 'On']);
  await blocks('Bar lamp left').nth(1).click(); await page.getByText('This block still has the value 128').waitFor(); await shot('77-old-value'); await button('Use the full value').click(); await page.getByText('This block still has').waitFor({ state: 'detached' }); await page.keyboard.press('Meta+z'); await page.keyboard.press('Escape'); await go('Stage'); await page.locator('.list .list button', { hasText: 'Bar lamp left' }).click(); await inside('Dimmable').click(); await go('Songs'); await button('Beats').click(); await page.waitForTimeout(300); assert.deepEqual(await blocks('Bar lamp left').allTextContents(), ['100%', '50%']);

  // Saved, and opened again on another Mac
  await choose(at('stick')); await button('Save').click(); await page.getByRole('dialog', { name: 'These will run' }).getByText('Bar lamp left, Exit lamp').waitFor(); await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click(); await page.locator('.saved', { hasText: /^Saved$/ }).waitFor();
  const files = all(at('stick')); await quit(); fs.rmSync(at('user'), { recursive: true, force: true }); await launch(); await choose(at('stick')); await button(/^Open location/).click(); await go('Stage'); assert.deepEqual(await page.locator('.list .list b').allTextContents(), ['Bar lamp left', 'Exit lamp', 'Stage fan']); assert.equal(await page.locator('.lightbox').count(), 5);
  await page.locator('.list .list button', { hasText: 'Stage fan' }).click(); await panel().getByRole('textbox', { name: 'Name' }).fill('Big fan'); await inside('Back').click(); await relay(1).click(); await inside('On/off').click(); await save(); assert.deepEqual(changed(files, all(at('stick'))).map((n) => path.basename(n)), ['project.json'], 'what is connected is only in the file of the app'); await inside('Dimmable').click(); await save();

  // A relay is removed, saved, and brought back after that: every relay is again what it was for SoundSwitch
  const types = () => { const { setup } = openBase(project(at('stick/SoundSwitch'))); return explain(setup, describe(setup)).types; }, was = types(); await go('Songs'); await go('Stage'); if (await button('Back').first().isVisible()) await button('Back').first().click(); await page.locator('.list button', { hasText: 'Relay box' }).click(); await panel().locator('summary', { hasText: 'Details' }).click();
  await button('Remove channel 200').click(); await save(); assert.deepEqual([types()['5/0'], types()['5/1'], types()['5/2'], types()['5/3']], [was['5/1'], was['5/2'], was['5/3'], undefined]); await page.waitForTimeout(150); await shot('80-relay-removed');
  await page.keyboard.press('Meta+z'); await page.waitForTimeout(150); await shot('81-relay-back'); await save(); assert.deepEqual(types(), was);

  // The same through the network
  const player = dgram.createSocket('udp4'), values = new Uint8Array(512), sending = setInterval(() => player.send(artDmx(values), PORT, '127.0.0.1', () => {}), 40), live = async (...v) => { values.set(v, 199); await page.waitForTimeout(250); const l = await lit(); return [l['5/0'], l['5/1'], l['5/2']]; };
  await go('Live'); await page.locator('.status.connected').waitFor(); assert.deepEqual([await live(0, 0, 0, 255), await live(128, 127, 0, 0), await live(255, 128, 0, 0), await live(0, 0, 200, 0)], [[0, 0, 0], [0.502, 0, 0], [1, 1, 0], [0, 0, 1]]); await live(0, 255, 255, 255); await shot('70-live-0');
  await live(128, 0, 0, 255); await shot('71-live-50'); await live(255, 255, 0, 0); await shot('72-live-100'); await button('Top').click(); assert.deepEqual(await live(128, 255, 255, 0), [0.502, 1, 1]); await shot('73-live-top');
  await button('Channels').click(); await page.waitForTimeout(150); assert.deepEqual([(await says(200))[2], (await says(201))[2], (await says(202))[0]], ['50%', 'On', 'Big fan']); clearInterval(sending); player.close();

  // Reversed: on without a show, and the app says so before saving
  await go('Stage'); await button('Front').click().catch(() => {}); await page.locator('.list .list button', { hasText: 'Exit lamp' }).click(); await panel().getByLabel('Reversed: on when the value is low').check(); await panel().getByText('It is on by itself').waitFor(); await shot('78-reversed'); assert.equal((await lit())['5/1'], 1, 'on without anything'); await page.keyboard.press('Meta+z'); assert.equal(await panel().getByLabel('Reversed: on when the value is low').isChecked(), false); await button('Back').first().click(); await button('Back').first().click();
  // A box whose first channel is a UV lamp for SoundSwitch: it is on the stage with the others, and can be something else
  await button('Add a light').click(); await button('Relay box').click(); await button(/^4 channels/).click(); await button('Next').click(); await panel().locator('.copies').getByLabel('Number').fill('300'); await button('Next: what is connected').click(); const boxes = await page.locator('.lightbox').count();
  await panel().getByLabel('What channel 300 does').or(panel().getByLabel('What channel 1 does')).first().evaluate((e) => { const d = e.closest('details'); if (d) d.open = true; }); await panel().getByLabel(/^What channel (1|300) does$/).selectOption('uv'); await page.waitForTimeout(150); assert.equal(await page.locator('.lightbox').count(), boxes + 1); await relay(1).click(); await panel().getByText('SoundSwitch knows it as a UV lamp').waitFor(); await shot('79-uv-channel'); await page.keyboard.press('Meta+z'); await page.keyboard.press('Meta+z'); assert.equal(await page.locator('.lightbox').count(), boxes);

  // Every kind there is, all of them on
  await go('Stage'); await button('Front').click().catch(() => {}); await button('Add a light').click(); await button('Relay box').click(); await button(/^4 channels/).click(); await button('Next').click(); await button('One more').click(); await button('Next: what is connected').click();
  for (const [i, kind] of ['Spot', 'Light bar', 'UV lamp', 'Strobe'].entries()) { await open(i + 1, kind); await inside('Back').click(); } await button('Back').first().click(); await button('Say what is connected').click(); for (const [i, kind] of ['Laser', 'Mirror ball', 'Smoke machine', 'Something else'].entries()) { await relay(i + 1).click(); await inside(kind).click(); await inside('Back').click(); }
  await page.locator('.panel').getByRole('button', { name: 'Back' }).click(); await page.waitForTimeout(150); await shot('74-kinds-off'); await go('Live'); const again = setInterval(() => second.send(artDmx(values), PORT, '127.0.0.1', () => {}), 40), second = dgram.createSocket('udp4'); values.fill(255, 8, 16); await page.locator('.status.connected').waitFor(); await button('Stage').last().click(); await button('Front').click(); await page.waitForTimeout(300); await shot('75-kinds-on'); await button('Top').click(); await page.waitForTimeout(200); await shot('76-kinds-on-top'); clearInterval(again); second.close();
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
  const taken = dgram.createSocket('udp4'); await new Promise((ok) => taken.bind(PORT, ok));
  await go('Live'); await page.getByRole('heading', { name: 'Another program is listening' }).waitFor(); await shot('30-live-busy'); await new Promise((ok) => taken.close(ok)); await button('Try again').click(); await page.getByRole('heading', { name: 'Waiting for the Denon' }).waitFor(); await shot('31-live-waiting');
  const player = dgram.createSocket('udp4'), values = new Uint8Array(512), send = (u = 0) => new Promise((ok) => player.send(artDmx(values, u), PORT, '127.0.0.1', ok));
  await send(1); await page.getByRole('heading', { name: 'Data on another universe' }).waitFor(); await shot('32-live-universe');
  values.set([255, 0, 200, 60, 0, 120, 255, 30, 0, 0]); values[99] = 255; values.set([90, 150, 255, 255, 190, 0], 299);
  await send(); await page.locator('.status.connected').waitFor(); await page.waitForTimeout(150); await shot('33-live'); const seen = await page.locator('.stage [data-row="4"]').evaluate((e) => [e.style.getPropertyValue('--c'), Number(e.style.getPropertyValue('--l'))]); assert.deepEqual(seen, ['rgb(0 255 77)', 0.784]);
  await page.locator('.status.lost').waitFor({ timeout: 8000 }); await shot('34-live-lost'); await send(); await page.locator('.status.connected').waitFor(); player.close();
  await go('Songs'); const free = dgram.createSocket('udp4'); await new Promise((ok, no) => { free.once('error', no); free.bind(PORT, ok); }); free.close();
  await page.locator('.saved', { hasText: /^Saved$/ }).waitFor();
}
  assert.deepEqual(errors, []);
  console.log(`Everything works (${part}). Pictures: ${pictures}`);
} catch (e) { await shot(`failed-${part}`).catch(() => {}); console.error(errors); throw e; } finally { await crash().catch(() => {}); fs.rmSync(work, { recursive: true, force: true }); }
