// QR encoder, the phone → tablet photo hand-over, and the roast date fixes for bag scans.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as client from '../../js/api.js';
import { qrMatrix, qrSvg } from '../../js/qr.js';
import { newSession, phoneUrl, sendPhotos, receivePhotos } from '../../js/phonescan.js';
import { fmtDate } from '../../js/util.js';
import { bagPrompt, cleanRoastDate, toForm } from '../../js/gemini.js';

test('qr: size grows with the text and the three finder squares are there', () => {
  const small = qrMatrix('hi'), url = qrMatrix('http://192.168.1.23:3000/?phone=abcd1234');
  assert.equal(small.length, 21);
  assert.equal(url.length, 29); // version 3
  for (const [r, c] of [[0, 0], [0, url.length - 7], [url.length - 7, 0]]) {
    assert.ok(url[r][c] && url[r + 3][c + 3] && !url[r + 1][c + 1] && url[r + 6][c + 6]);
  }
  assert.throws(() => qrMatrix('x'.repeat(200)), /too long/);
  assert.match(qrSvg('hi'), /^<svg viewBox="0 0 29 29"/);
});

test('qr: a two-block version (the longest text) still builds', () => {
  assert.equal(qrMatrix('x'.repeat(120)).length, 41);
});

test('phone hand-over: photos go through the store and are taken off it', async () => {
  client.startDemo();
  const store = new Map();
  client.api.storeSet = async (k, v) => { store.set(k, v); return v; };
  client.api.storeGet = async (k) => store.get(k) ?? null;
  const sid = newSession();
  assert.match(sid, /^[a-z0-9]{8}$/);
  assert.equal(await receivePhotos(sid, 0), null);
  await sendPhotos(sid, ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB']);
  const got = await receivePhotos(sid, 0);
  assert.deepEqual(got.photos, ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB']);
  assert.equal(await receivePhotos(sid, got.at), null, 'the same upload is not read twice');
  assert.deepEqual(store.get(`scan-${sid}-0`), {}, 'the photo is gone from the store');
});

test('phone url: the tablet address from Decaid, none when it has no Wi-Fi', async () => {
  client.startDemo();
  assert.match(await phoneUrl('abc'), /^http:\/\/192\.168\.1\.23(:\d+)?\/\?phone=abc$/);
  client.api.info = async () => ({ localIp: '' });
  assert.equal(await phoneUrl('abc'), null);
  client.api.info = async () => { throw new Error('offline'); };
  assert.equal(await phoneUrl('abc'), null);
});

test('roast date: the prompt says what day it is and how to read the year', () => {
  const p = bagPrompt('2026-12-21');
  assert.match(p, /Today is 2026-12-21/);
  assert.match(p, /26 means 2026/);
  assert.match(p, /not after today/);
});

test('roast date: never in the future, only a full date', () => {
  assert.equal(cleanRoastDate('2026-12-01', '2026-12-21'), '2026-12-01');
  assert.equal(cleanRoastDate('2026-12-28', '2026-12-21'), '2025-12-28', 'a future date is last year\'s');
  assert.equal(cleanRoastDate('2027-03-02', '2026-12-21'), '2026-03-02');
  assert.equal(cleanRoastDate('2024-12-05', '2026-12-21'), '2024-12-05', 'an old year is left as printed');
  assert.equal(cleanRoastDate('12/05', '2026-12-21'), '');
  assert.equal(cleanRoastDate('', '2026-12-21'), '');
  assert.equal(toForm({ roastDate: '2999-01-01' }).roastDate <= new Date().toISOString().slice(0, 10), true);
});

test('dates read like Dec 3, 2026, whatever the time zone', () => {
  assert.equal(fmtDate('2026-12-03'), 'Dec 3, 2026');
  assert.equal(fmtDate('2026-01-15T23:30:00.000Z'), 'Jan 15, 2026');
  assert.equal(fmtDate(''), '');
  assert.equal(fmtDate('junk'), '');
});
