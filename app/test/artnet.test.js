// The live view with a made-up player on this computer.
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import { test } from 'node:test';
import { networkBlocked } from '../../poc/src/artnet.js';
import { Receiver } from '../core/artnet.js';
import { withUuid } from '../tools/own-uuid.js';
import { artDmx } from './demo.js';

const until = async (is, what) => { for (let i = 0; i < 300; i++) { if (is()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail(`waited for: ${what}`); };
const free = () => new Promise((ok) => { const s = dgram.createSocket('udp4'); s.bind(0, () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const socket = (address = '127.0.0.1') => new Promise((ok) => { const s = dgram.createSocket('udp4'); s.bind(0, address, () => ok(s)); });

/** A test that closes what it opened, also when it fails. An open socket would keep the tests from ending. */
const live = (name, go) => test(name, async (t) => go({ receiver: (o) => { const r = new Receiver(o); t.after(() => r.stop()); return r; }, socket: async (...a) => { const s = await socket(...a); t.after(() => { try { s.close(); } catch { /* closed already */ } }); return s; } }));

live('waiting, connected, lost, connected again, and off', async ({ receiver, socket }) => {
  const port = await free(), told = [], got = [], r = receiver({ port, lostAfter: 120, tell: (s) => told.push(s.state), data: (v) => got.push([...v]) }), s = await socket(), send = (p) => s.send(p, port, '127.0.0.1');
  await r.start(); assert.equal(r.status.state, 'waiting');
  for (const bad of [Buffer.from('hello'), Buffer.alloc(3), artDmx([1, 2, 3]).subarray(0, 19), (() => { const p = artDmx([1]); p.writeUInt16BE(600, 16); return p; })(), Buffer.alloc(600, 7)]) send(bad);
  await new Promise((ok) => setTimeout(ok, 40)); assert.equal(r.status.state, 'waiting'); assert.equal(got.length, 0);
  send(artDmx([10, 20, 30])); await until(() => r.status.state === 'connected', 'connected'); assert.equal(r.status.from, '127.0.0.1'); assert.deepEqual(got.at(-1).slice(0, 4), [10, 20, 30, 0]); assert.equal(got.at(-1).length, 512);
  await until(() => r.status.state === 'lost', 'lost'); send(artDmx([1])); await until(() => r.status.state === 'connected', 'connected again');
  await r.stop(); assert.equal(r.status.state, 'off'); const n = got.length; send(artDmx([9])); await new Promise((ok) => setTimeout(ok, 40)); assert.equal(got.length, n);
  // Leaving and coming back works as often as you like, also in a hurry.
  for (let i = 0; i < 5; i++) { r.start(); r.stop(); } await r.start(); send(artDmx([5])); await until(() => r.status.state === 'connected', 'after coming back');
  assert.deepEqual(told.slice(0, 5), ['waiting', 'connected', 'lost', 'connected', 'off']); await r.stop(); s.close();
});

live('data on another universe is told apart', async ({ receiver, socket }) => {
  const port = await free(), r = receiver({ port, lostAfter: 100 }), s = await socket();
  await r.start(); s.send(artDmx([1], 2), port, '127.0.0.1'); await until(() => r.status.state === 'other', 'other'); assert.equal(r.status.universe, 3);
  await until(() => r.status.state === 'waiting', 'waiting again'); s.send(artDmx([1], 2), port, '127.0.0.1'); s.send(artDmx([1]), port, '127.0.0.1'); await until(() => r.status.state === 'connected', 'connected');
  await r.stop(); s.close();
});

live('with two senders the first one counts until it is gone', async ({ receiver }) => {
  // One computer has only one address of its own, so this goes in where the network would.
  let give, now = 0; const got = [], r = receiver({ now: () => now, data: (v) => got.push(v[0]), open: async (o) => { give = o; return { close: (ok) => ok?.() }; } });
  await r.start(); const from = (who, v) => give.onDmx({ universe: 0, values: Uint8Array.of(v) }, who);
  from('a', 1); from('b', 2); now = 4000; from('b', 2); from('a', 3); now = 8900; from('b', 4); now = 9100; from('b', 5); from('a', 6);
  assert.deepEqual(got, [1, 3, 5]); assert.equal(r.status.from, 'b'); await r.stop();
});

live('another program on the port, blocked by the Mac, and the answer to a player that asks', async ({ receiver, socket }) => {
  const other = await socket('0.0.0.0'); const { port } = other.address(), r = receiver({ port });
  await r.start(); assert.equal(r.status.state, 'busy'); await new Promise((ok) => other.close(ok)); await r.start(); assert.equal(r.status.state, 'waiting');
  const s = await socket(), poll = Buffer.alloc(14); poll.write('Art-Net\0', 'latin1'); poll.writeUInt16LE(0x2000, 8);
  const answer = new Promise((ok) => s.once('message', ok)); s.send(poll, port, '127.0.0.1'); assert.equal((await answer).readUInt16LE(8), 0x2100); await r.stop(); s.close();
  let give; const b = receiver({ open: async (o) => { give = o; return { close: (ok) => ok?.() }; } }); await b.start(); give.onError(Object.assign(new Error('x'), { code: 'EHOSTUNREACH' })); assert.equal(b.status.blocked, true); await b.stop();
});

live('a Mac that blocks the network without an error is noticed, and a new socket listens once it is allowed', async ({ receiver }) => {
  let blocked = true, opened = 0, closed = 0, give; const told = [], r = receiver({ askEvery: 5, blocked: async () => blocked, tell: (s) => told.push([s.state, s.blocked]), open: async (o) => { give = o; opened++; return { close: (ok) => { closed++; ok?.(); } }; } });
  await r.start(); await until(() => r.status.blocked, 'blocked'); assert.equal(r.status.state, 'waiting'); assert.equal(opened, 1);
  blocked = false; await until(() => opened === 2, 'a new socket'); assert.equal(r.status.blocked, false); assert.equal(closed, 1);
  give.onDmx({ universe: 0, values: Uint8Array.of(1) }, 'a'); assert.equal(r.status.state, 'connected');
  blocked = true; await new Promise((ok) => setTimeout(ok, 30)); assert.equal(r.status.blocked, false, 'data that comes in proves that nothing is blocked');
  await r.stop(); assert.deepEqual(told, [['waiting', false], ['waiting', true], ['waiting', false], ['connected', false], ['off', false]]); assert.equal(closed, 2);
});

test('only a refusal by the Mac counts as blocked', async () => {
  const net = { lo0: [{ family: 'IPv4', address: '127.0.0.1' }, { family: 'IPv6', address: 'fe80::1' }], en0: [{ family: 'IPv4', address: '10.0.0.2' }, { family: 'IPv6', address: 'fe80::2' }], en5: [{ family: 'IPv6', address: 'fe80::3' }], utun1: [{ family: 'IPv4', address: '10.9.0.2' }, { family: 'IPv6', address: 'fe80::4' }] }, sent = [];
  const ask = (code, more) => networkBlocked({ platform: 'darwin', interfaces: net, create: () => ({ once() {}, close() {}, send: (b, port, to, done) => { sent.push(to); done(code ? Object.assign(new Error(code), { code }) : null); } }), ...more });
  assert.deepEqual([await ask('EHOSTUNREACH'), await ask(null), await ask('ENETDOWN'), await ask(null, { interfaces: {} }), await ask('EHOSTUNREACH', { platform: 'win32' })], [true, false, null, null, null]);
  assert.equal(sent.length, 3); assert.ok(sent.every((a) => /^fe80::[0-9a-f:]+%en0$/.test(a)));
});

test('a packaged app gets an ID of its own in every architecture', () => {
  const thin = (cpu) => { const b = Buffer.alloc(80, 9); b.writeUInt32LE(0xfeedfacf, 0); b.writeUInt32LE(cpu, 4); b.writeUInt32LE(2, 16); b.writeUInt32LE(5, 32); b.writeUInt32LE(16, 36); b.writeUInt32LE(0x1b, 48); b.writeUInt32LE(24, 52); return b; };
  const head = Buffer.alloc(64); head.writeUInt32BE(0xcafebabe, 0); head.writeUInt32BE(2, 4); head.writeUInt32BE(64, 16); head.writeUInt32BE(144, 36);
  const fat = Buffer.concat([head, thin(7), thin(12)]), made = withUuid(fat, 'x'), ids = [64, 144].map((at) => made.subarray(at + 56, at + 72).toString('hex'));
  assert.notEqual(ids[0], ids[1]); assert.ok(ids.every((i) => i !== '09'.repeat(16))); assert.deepEqual(withUuid(fat, 'x'), made); assert.notDeepEqual(withUuid(fat, 'y'), made);
  for (const at of [64, 144]) made.fill(9, at + 56, at + 72); assert.deepEqual(made, fat, 'nothing else changes');
  assert.throws(() => withUuid(Buffer.alloc(100), 'x'));
});
