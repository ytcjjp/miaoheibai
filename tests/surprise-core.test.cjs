const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../app/src/main/assets/surprise-core.js');
const day = value => new Date(2026, 10, value, 12);
const draw = (state, date, index = 0) => core.claim(state, date, () => index).state;

test('one daily keepsake survives JSON roundtrip, repeat clicks and clock rollback', () => {
  const original = core.fresh();
  const first = core.claim(original, day(12), () => 0);
  assert.equal(original.events.length, 0);
  assert.equal(first.event.id, 'cloud');
  const saved = JSON.parse(JSON.stringify(first.state));
  const again = core.claim(saved, day(12), () => { throw new Error('must not draw'); });
  assert.equal(again.repeated, true);
  assert.equal(again.state.events.length, 1);
  const tomorrow = draw(saved, day(13), 1);
  assert.equal(core.claim(tomorrow, day(12)).repeated, true);
  assert.equal(core.inspect(tomorrow).count, 2);
});

test('duplicates earn stamps and exchange always grants a missing keepsake without consuming today', () => {
  let state = core.fresh();
  for (let date = 1; date <= 4; date++) state = draw(state, day(date));
  assert.equal(core.inspect(state).stamps, 3);
  const exchanged = core.exchange(state, day(5), () => 0);
  assert.equal(exchanged.event.id, 'cookie');
  assert.equal(core.inspect(exchanged.state).stamps, 0);
  assert.equal(core.inspect(exchanged.state).count, 2);
  assert.equal(core.inspect(exchanged.state).owned.cloud.count, 4);
  assert.equal(core.inspect(state).stamps, 3);
  assert.equal(core.claim(exchanged.state, day(5), () => 2).repeated, false);
});

test('insufficient stamps, full collection and failed entropy never mutate the saved ledger', () => {
  const empty = core.fresh();
  assert.throws(() => core.exchange(empty, day(1)), /not enough/);
  assert.throws(() => core.claim(empty, day(1), () => { throw new Error('entropy failed'); }));
  assert.deepEqual(empty, core.fresh());
  let complete = core.fresh();
  for (let i = 0; i < core.items.length; i++) complete = draw(complete, day(i + 1), i);
  for (let i = 20; i < 23; i++) complete = draw(complete, day(i), 0);
  const original = JSON.stringify(complete);
  assert.throws(() => core.exchange(complete, day(24)), /complete/);
  assert.equal(JSON.stringify(complete), original);
});

test('rejects unknown items, duplicate days, invalid dates, overspending and exchanging an owned item', () => {
  const event = { type: 'daily', id: 'cloud', day: '2026-11-12', at: day(12).getTime() };
  for (const invalid of [null, {}, { version: 2, events: [] },
    { version: 1, events: [{ ...event, id: '../other' }] },
    { version: 1, events: [{ ...event, day: '2026-02-30' }] },
    { version: 1, events: [{ ...event, at: NaN }] },
    { version: 1, events: [{ ...event, type: 'purchase' }] },
    { version: 1, events: [event, event] },
    { version: 1, events: [{ ...event, type: 'exchange' }] }]) assert.equal(core.valid(invalid), false);
  let state = core.fresh();
  for (let i = 1; i <= 4; i++) state = draw(state, day(i));
  state.events.push({ ...event, type: 'exchange' });
  assert.equal(core.valid(state), false);
  assert.equal(core.valid(core.fresh()), true);
});

test('all twelve rewards are reachable, are unique catalog entries and accept date changes without losing history', () => {
  assert.equal(new Set(core.items.map(item => item.id)).size, 12);
  for (let i = 0; i < 12; i++) assert.equal(core.claim(core.fresh(), day(1), () => i).event.id, core.items[i].id);
  let state = draw(core.fresh(), new Date(2026, 11, 31, 23, 59, 59));
  state = draw(state, new Date(2027, 0, 1, 0, 0, 1), 1);
  assert.equal(core.inspect(state).count, 2);
  assert.equal(core.valid(state), true);
});
