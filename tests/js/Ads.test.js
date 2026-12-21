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

  test('home defines the rail after Vue mounts without disabling other GPT slots', () => {
    const view = read('resources/views/home.blade.php');
    const home = read('resources/js/components/Home.vue');
    assert.match(view, /ref="homeGamRail" id="div-gpt-ad-1750917306040-0"/);
    assert.doesNotMatch(view, /disableInitialLoad|googletag\.display|googletag\.defineSlot|\.refresh\(/);
    const script = require('vue-template-compiler').parseComponent(home).script.content
      .replace(/^import .*;$/gm, '')
      .replace('export default', 'return');
    const calls = [];
    const noop = () => {};
    const component = new Function('window', 'history', 'mountHomeRail', 'observeTogawaAds', script)(
      { addEventListener: noop }, {},
      rail => { calls.push(rail); return () => calls.push('dispose'); },
      () => { calls.push('togawa'); return { disconnect: () => calls.push('disconnect') }; }
    );
    let next;
    const vm = {
      $nextTick(cb) { next = cb; }, $el: { querySelector: noop }, $refs: {},
      loadAuthentication: noop, registerScrollEvent: noop, registerInitSearch: noop,
      initSorter: noop, loadTags: noop, getChampions: noop, handleNewChampion: noop,
      autoRefreshChampionsTimestamp: noop,
    };
    component.mounted.call(vm);
    assert.deepEqual(calls, []);
    vm.$refs.homeGamRail = 'rendered rail';
    next();
    component.beforeDestroy.call(vm);
    assert.deepEqual(calls, ['rendered rail', 'togawa', 'dispose', 'disconnect']);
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
