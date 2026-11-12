(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./lucky-core.js'));
  else root.SurpriseCore = factory(root.LuckyCore);
})(typeof window !== 'undefined' ? window : this, function (random) {
  'use strict';
  const items = Object.freeze([
    { id: 'cloud', name: '云朵小枕头', story: '小黑拍松了云朵，小白把最软的一角留给你。今晚，也要睡个好觉。' },
    { id: 'cookie', name: '小鱼饼干', story: '两只猫守了好久的烤箱。没有偷吃，只是各自闻了十七次。' },
    { id: 'bell', name: '叮当小铃铛', story: '叮——不是谁在催你，是两只小猫想和你打个招呼。' },
    { id: 'yarn', name: '薄荷毛线球', story: '毛线滚过半个房间，最后把两只小爪子轻轻绕在一起。' },
    { id: 'sprout', name: '猫耳小盆栽', story: '小黑负责晒太阳，小白负责看着它。它今天又长高了一点点。' },
    { id: 'moon', name: '月牙夜灯', story: '两只猫捡到一小片月光，说要留着，陪你走过晚回家的路。' },
    { id: 'flower', name: '口袋小雏菊', story: '不是节日，也没有特别的理由。只是路过花丛时，刚好想到了你。' },
    { id: 'letter', name: '双猫明信片', story: '正面是两只猫，背面是两枚歪歪的小爪印。收件人：今天的你。' },
    { id: 'scarf', name: '贴贴小围巾', story: '围巾织得有一点长，刚好能把小黑、小白和你的手一起裹住。' },
    { id: 'cup', name: '猫爪热可可', story: '杯沿温温的，棉花糖软软的。忙完这一小段，就让自己歇一会儿。' },
    { id: 'boat', name: '纸船小约定', story: '纸船里没有远大的任务，只有一张纸条：有空的时候，一起去散步。' },
    { id: 'stars', name: '晚安星星罐', story: '今天的小小开心，都被两只猫收进了罐子。拧开盖子，就能看见。' }
  ]);
  const ids = items.map(item => item.id);
  const cost = 3;
  function fresh() { return { version: 1, events: [] }; }
  function validDay(day) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
    const date = new Date(day + 'T12:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
  }
  function inspect(state) {
    if (!state || state.version !== 1 || !Array.isArray(state.events) || state.events.length > 10000) throw new Error('invalid collection');
    const owned = {}, days = {};
    let stamps = 0;
    for (const event of state.events) {
      if (!event || !ids.includes(event.id) || !validDay(event.day) || !Number.isSafeInteger(event.at)
          || event.at < 1 || event.at > 8640000000000000) throw new Error('invalid reward');
      if (event.type === 'daily') {
        if (days[event.day]) throw new Error('duplicate day');
        days[event.day] = event;
        if (owned[event.id]) stamps++;
      } else if (event.type === 'exchange') {
        if (stamps < cost || owned[event.id]) throw new Error('invalid exchange');
        stamps -= cost;
      } else throw new Error('invalid reward type');
      if (!owned[event.id]) owned[event.id] = { count: 0, day: event.day };
      owned[event.id].count++;
    }
    return { owned, days, stamps, count: Object.keys(owned).length, last: state.events[state.events.length - 1] || null };
  }
  function valid(state) { try { inspect(state); return true; } catch (_) { return false; } }
  function award(state, now, exchange, source) {
    const before = inspect(state), at = now.getTime(), day = random.dayKey(now);
    if (!Number.isSafeInteger(at) || at < 1) throw new Error('invalid date');
    if (!exchange && before.days[day]) return { state, event: before.days[day], repeated: true, duplicate: false };
    const pool = exchange ? ids.filter(id => !before.owned[id]) : ids;
    if (exchange && before.stamps < cost) throw new Error('not enough stamps');
    if (!pool.length) throw new Error('collection complete');
    const id = pool[random.randomInt(pool.length, source)];
    const event = { type: exchange ? 'exchange' : 'daily', day, at, id };
    const next = { version: 1, events: state.events.concat(event) };
    inspect(next);
    return { state: next, event, repeated: false, duplicate: !!before.owned[id] };
  }
  return { items, cost, fresh, inspect, valid, dayKey: random.dayKey,
    claim: (state, now, source) => award(state, now, false, source),
    exchange: (state, now, source) => award(state, now, true, source) };
});
