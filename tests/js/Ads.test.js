const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { describe, test } = require('node:test');

function read(relativePath) {
  return fs.readFileSync(path.resolve(__dirname, '../..', relativePath), 'utf8');
}

describe('GAM custom ad integration', () => {
  const partial = read('resources/views/ads/gam_togawa_300x250.blade.php');

  test('collapses an empty slot despite Bootstrap display utilities', () => {
    assert.doesNotMatch(partial, /gam-togawa-ad d-flex/);
    assert.match(
      partial,
      /wrapper\.style\.setProperty\('display', 'none', 'important'\)/
    );
    assert.match(partial, /event\.isEmpty/);
  });

  test('defines and displays the custom slot directly without a visibility observer', () => {
    const containerLookup = partial.indexOf('document.getElementById(slotId)');
    const defineSlot = partial.indexOf('googletag.defineSlot');
    const displaySlot = partial.indexOf('googletag.display(slotId)');

    assert.notEqual(containerLookup, -1);
    assert.ok(containerLookup < defineSlot);
    assert.ok(defineSlot < displaySlot);
    assert.doesNotMatch(partial, /MutationObserver/);
    assert.doesNotMatch(partial, /getClientRects/);
  });

  test('supports unique slot IDs for multiple placements on the same page', () => {
    assert.match(partial, /\$togawaSlotId = \$slotId \?\? 'div-gpt-ad-togawa-300x250'/);
    assert.match(partial, /id="\{\{ \$togawaSlotId \}\}"/);
  });

  test('game page defers the custom slot until a game has started', () => {
    const gameView = read('resources/views/game/show.blade.php');

    assert.match(gameView, /id="game-togawa-ad-grid" v-show="game && !creatingGame && !finishingGame"/);
    assert.match(gameView, /div-gpt-ad-togawa-300x250-2/);
    assert.match(gameView, /div-gpt-ad-togawa-300x250-3/);
    assert.match(gameView, /data-game-togawa-slot="div-gpt-ad-togawa-300x250"/);
    assert.doesNotMatch(gameView, /ranking:game-ads-ready/);
    assert.match(partial, /\$togawaDeferDisplay = \$deferDisplay \?\? false/);
    assert.match(partial, /@if \(!\$togawaDeferDisplay\)\s*googletag\.display\(slotId\)/);
  });

  test('home page never refreshes the commented-out slot1', () => {
    const homeView = read('resources/views/home.blade.php');

    assert.doesNotMatch(homeView, /refresh\(\[slot1\]\)/);
    assert.match(homeView, /refresh\(\[slot2\]\)/);
  });

  test('home page displays up to three custom slots according to main-region width', () => {
    const homeView = read('resources/views/home.blade.php');

    assert.match(homeView, /id="home-togawa-ad-grid"/);
    assert.match(homeView, /div-gpt-ad-togawa-300x250-2/);
    assert.match(homeView, /div-gpt-ad-togawa-300x250-3/);
  });

  test('rank page keeps independently displayed slots out of SRA', () => {
    const rankView = read('resources/views/game/rank.blade.php');

    assert.doesNotMatch(rankView, /singleRequest\s*:\s*true/);
    assert.match(rankView, /collapseDiv\s*:\s*'ON_NO_FILL'/);
    assert.doesNotMatch(rankView, /ranking:rank-ads-ready/);
    assert.match(rankView, /googletag\.display\('div-gpt-ad-1782518224225-0'\)/);
    assert.match(rankView, /id="rank-main-region"/);
    assert.match(rankView, /id="rank-togawa-ad-grid"/);
    assert.match(rankView, /div-gpt-ad-togawa-300x250-2/);
    assert.match(rankView, /div-gpt-ad-togawa-300x250-3/);
  });
});

test('home rail refresh pauses for hidden tabs and offscreen or collapsed slots', () => {
  const home = read('resources/views/home.blade.php');
  const code = home.slice(home.indexOf('var rail ='), home.indexOf('}, 30 * 1000);') + '}, 30 * 1000);'.length);
  let observe, tick, requests = 0;
  const rail = { offsetWidth: 160 };
  const doc = { hidden: false, getElementById: () => rail };
  class IntersectionObserver {
    constructor(callback) { observe = callback; }
    observe() {}
  }
  new Function('window', 'document', 'IntersectionObserver', 'setInterval', 'slot2', 'googletag', code)(
    { IntersectionObserver }, doc, IntersectionObserver, callback => { tick = callback; },
    { getSlotElementId() {} }, { pubads: () => ({ refresh() { requests++; } }) }
  );
  observe([{ intersectionRatio: 0.49 }]);
  tick();
  observe([{ intersectionRatio: 0.5 }]);
  doc.hidden = true;
  tick();
  doc.hidden = false;
  tick();
  rail.offsetWidth = 0;
  tick();
  assert.equal(requests, 1);
});

test('home AdSense waits for a visible container, queues once and collapses an unfilled unit', () => {
  const { parseComponent } = require('vue-template-compiler');
  const source = parseComponent(read('resources/js/components/GoogleAds.vue')).script.content;
  let intersect, change;
  class Observer {
    constructor(callback) { intersect = callback; }
    observe() {}
    disconnect() {}
  }
  class Status extends Observer {
    constructor(callback) { super(callback); change = callback; }
  }
  const win = { IntersectionObserver: Observer };
  const component = new Function('window', 'IntersectionObserver', 'MutationObserver',
    source.replace('export default', 'return'))(win, Observer, Status);
  const vm = Object.assign(component.data(), component.methods, {
    $el: { offsetWidth: 0 }, publisherId: 'pub', slotId: 'slot',
    $refs: { ad: { isConnected: true, hasAttribute: () => false, getAttribute: () => 'unfilled' } },
    $nextTick: callback => callback(),
  });
  component.mounted.call(vm);
  const near = intersect;
  near([{ isIntersecting: true }]);
  vm.$el.offsetWidth = 300;
  near([{ isIntersecting: false }]);
  assert.equal(win.adsbygoogle, undefined);
  near([{ isIntersecting: true }]);
  near([{ isIntersecting: true }]);
  assert.deepEqual(win.adsbygoogle, [{}]);
  change();
  assert.equal(vm.empty, true);
  component.beforeDestroy.call(vm);
});
