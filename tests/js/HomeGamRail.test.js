const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.resolve(__dirname, '../../resources/js/homeGamRail.js'), 'utf8')
  .replace('export default function', 'function');

function setup({ fallback = false, delayed = false } = {}) {
  const win = Object.assign(new EventTarget(), { innerWidth: 1200, innerHeight: 800 });
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const log = [], calls = [], handlers = new Map(), timers = new Set();
  let observe;
  const rail = {
    id: 'rail', isConnected: true, dataset: {}, top: 0,
    getBoundingClientRect() {
      return { width: 160, height: 600, left: 10, right: 170, top: this.top, bottom: this.top + 600 };
    },
    dispatchEvent(event) {
      assert.equal(event.type, 'ranking:home-gam');
      log.push(event.detail);
    },
  };
  if (!fallback) win.IntersectionObserver = class {
    constructor(cb, options) { observe = cb; assert.equal(options.threshold, 0.5); }
    observe(element) { assert.equal(element, rail); }
    disconnect() { calls.push('disconnect'); }
  };
  const slot = {
    defineSizeMapping(mapping) {
      assert.deepEqual(mapping, [[[1200, 0], [[160, 600]]], [[0, 0], []]]);
      return this;
    },
    addService(pubads) { assert.equal(pubads, service); },
  };
  const service = {
    addEventListener(name, cb) { handlers.set(name, cb); },
    removeEventListener(name, cb) { assert.equal(handlers.get(name), cb); handlers.delete(name); },
    refresh(slots) { assert.deepEqual(slots, [slot]); calls.push('refresh'); },
  };
  const gpt = {
    cmd: delayed ? [] : { push: cb => cb() },
    pubads: () => service,
    sizeMapping() {
      const sizes = [];
      return { addSize(...args) { sizes.push(args); return this; }, build: () => sizes };
    },
    defineSlot(unit, size, id) {
      assert.equal(unit, '/23307026516/home_ad_r1/home_ad_2');
      assert.deepEqual(size, [160, 600]);
      assert.equal(id, rail.id);
      calls.push('define');
      return slot;
    },
    display(id) { assert.equal(handlers.size, 5); calls.push(id); },
    destroySlots(slots) { assert.deepEqual(slots, [slot]); calls.push('destroy'); },
  };
  const mount = new Function('window', 'document', 'setTimeout', 'clearTimeout', 'CustomEvent',
    source + '\nreturn mountHomeRail;')(win, doc, (fn, delay) => {
    assert.equal(delay, 30000);
    timers.add(fn);
    return fn;
  }, fn => timers.delete(fn), class { constructor(type, options) { Object.assign(this, { type }, options); } });
  const dispose = mount(rail, gpt);
  return {
    win, doc, rail, calls, log, timers, handlers, dispose, gpt,
    intersect: ratio => observe([{ intersectionRatio: ratio }]),
    emit: (name, extra) => handlers.get(name)({ slot, ...extra }),
    hide(value) { doc.hidden = value; doc.dispatchEvent(new Event('visibilitychange')); },
    tick() { for (const fn of [...timers]) { timers.delete(fn); fn(); } },
  };
}

test('rail waits for GPT and a visible desktop slot, displays once across resizes', () => {
  const h = setup({ delayed: true });
  h.win.innerWidth = 1199;
  h.gpt.cmd.shift()();
  h.intersect(1);
  h.win.innerWidth = 1200;
  h.intersect(0.49);
  h.hide(true);
  h.intersect(0.5);
  assert.deepEqual(h.calls, []);
  h.hide(false);
  h.intersect(1);
  h.win.dispatchEvent(new Event('resize'));
  assert.deepEqual(h.calls, ['define', 'rail']);
  h.dispose();
});

test('records all five rail events locally and ignores unrelated GPT slots', () => {
  const h = setup();
  h.intersect(1);
  const names = ['slotRequested', 'slotResponseReceived', 'slotRenderEnded', 'slotOnload', 'impressionViewable'];
  for (const name of names) h.emit(name, { slot: {} });
  assert.equal(h.timers.size, 0);
  assert.deepEqual(h.log, []);
  for (const name of names) h.emit(name, { isEmpty: false });
  assert.deepEqual(h.log.map(e => e.name), names);
  assert.equal(h.log[2].empty, false);
  h.tick();
  h.emit('slotRequested');
  h.emit('slotRenderEnded', { isEmpty: true });
  h.tick();
  assert.equal(h.rail.dataset.slotRequested, '2');
  assert.equal(h.rail.dataset.unfilled, '1');
  assert.deepEqual(h.calls, ['define', 'rail', 'refresh']);
  h.dispose();
  assert.equal(h.handlers.size, 0);
});

test('viewable timer resets on hidden tab or scroll out and rechecks layout before refresh', () => {
  const h = setup();
  h.intersect(1);
  h.tick();
  h.emit('impressionViewable');
  h.hide(true);
  assert.equal(h.timers.size, 0);
  h.hide(false);
  h.intersect(0.49);
  assert.equal(h.timers.size, 0);
  h.intersect(0.5);
  h.rail.top = -301;
  h.tick();
  assert.deepEqual(h.calls, ['define', 'rail']);
  h.rail.top = 0;
  h.intersect(1);
  h.intersect(1);
  assert.equal(h.timers.size, 1);
  h.tick();
  h.tick();
  assert.deepEqual(h.calls, ['define', 'rail', 'refresh']);
  h.emit('impressionViewable');
  h.dispose();
  h.dispose();
  h.tick();
  assert.deepEqual(h.calls, ['define', 'rail', 'refresh', 'disconnect', 'destroy']);
});

test('late GPT callback cannot attach to a destroyed or replaced Vue element', () => {
  for (const destroy of [true, false]) {
    const h = setup({ delayed: true });
    if (destroy) h.dispose();
    else h.rail.isConnected = false;
    h.gpt.cmd.shift()();
    assert.deepEqual(h.calls, []);
  }
});

test('without IntersectionObserver check actual viewport and stop on teardown', () => {
  const h = setup({ fallback: true });
  h.emit('impressionViewable');
  h.rail.top = 501;
  h.win.dispatchEvent(new Event('scroll'));
  h.tick();
  h.dispose();
  assert.deepEqual(h.calls, ['define', 'rail', 'destroy']);
});
