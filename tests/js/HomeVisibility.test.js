const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { parseComponent } = require('vue-template-compiler');

function loadHome(loadSessionContext = () => Promise.resolve({ data: { authenticated: false } })) {
  const source = fs.readFileSync(path.resolve(__dirname, '../../resources/js/components/Home.vue'), 'utf8');
  const script = parseComponent(source).script.content
    .replace(/^import .*;$/gm, '')
    .replace('export default', 'return');
  return new Function('loadSessionContext', 'window', script)(loadSessionContext, { innerWidth: 1200 });
}

function loadSessionHelper(axios) {
  const source = fs.readFileSync(path.resolve(__dirname, '../../resources/js/sessionContext.js'), 'utf8')
    .replace(/^import .*;$/gm, '')
    .replace(/^export /gm, '');
  return new Function('axios', `${source}\nreturn loadSessionContext;`)(axios);
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function homeVm(Home) {
  return Object.assign(Home.data.call({ keyword: '', sortBy: 'new', range: 'week', currentPage: 1 }), {
    sessionContextEndpoint: '/session-context',
  });
}

test('guests and unresolved sessions hide restricted cards but keep general cards', () => {
  const Home = loadHome();
  const vm = homeVm(Home);

  assert.equal(vm.authenticated, false);
  assert.equal(Home.methods.canViewPost.call(vm, { is_censored: false }), true);
  assert.equal(Home.methods.canViewPost.call(vm, { is_censored: true }), false);
  assert.equal(Home.methods.canViewPost.call(vm, null), false);
});

test('restricted cards become visible only after the session confirms a member', async () => {
  const pending = deferred();
  const Home = loadHome(() => pending.promise);
  const vm = homeVm(Home);

  const loaded = Home.methods.loadAuthentication.call(vm);
  assert.equal(Home.methods.canViewPost.call(vm, { is_censored: true }), false);
  pending.resolve({ data: { authenticated: true } });
  await loaded;

  assert.equal(Home.methods.canViewPost.call(vm, { is_censored: true }), true);
});

test('a guest or failed session lookup never reveals restricted cards', async () => {
  for (const lookup of [
    () => Promise.resolve({ data: { authenticated: false } }),
    () => Promise.resolve({ data: { authenticated: 'true' } }),
    () => Promise.reject(new Error('Network unavailable')),
  ]) {
    const Home = loadHome(lookup);
    const vm = homeVm(Home);
    vm.authenticated = true;
    await Home.methods.loadAuthentication.call(vm);

    assert.equal(Home.methods.canViewPost.call(vm, { is_censored: true }), false);
  }
});

test('a late session response cannot restore old preloaded cards after a search', async () => {
  const session = deferred();
  const search = deferred();
  const Home = loadHome(() => session.promise);
  const vm = Object.assign(homeVm(Home), {
    initSorter() {},
    normalizeParams() { return {}; },
    sendIndexPostsRequest() { return search.promise; },
    scrollToSorter() {},
  });

  const authentication = Home.methods.loadAuthentication.call(vm);
  Home.methods.search.call(vm);
  search.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(vm.showPreloadedPosts, false);

  session.resolve({ data: { authenticated: true } });
  await authentication;
  assert.equal(vm.authenticated, true);
  assert.equal(vm.showPreloadedPosts, false);
});

test('navbar and homepage session lookups share the same pending and completed request', async () => {
  const pending = deferred();
  let calls = 0;
  const load = loadSessionHelper({ get() { calls += 1; return pending.promise; } });
  const navbar = load('/session-context');
  const home = load('/session-context');
  const response = { data: { authenticated: true } };

  assert.equal(calls, 1);
  pending.resolve(response);
  assert.equal(await navbar, response);
  assert.equal(await home, response);
  assert.equal(await load('/session-context'), response);
  assert.equal(calls, 1);
});

test('a failed shared session request can be retried', async () => {
  let calls = 0;
  const response = { data: { authenticated: true } };
  const load = loadSessionHelper({ get() {
    calls += 1;
    return calls === 1 ? Promise.reject(new Error('Temporary failure')) : Promise.resolve(response);
  } });

  await assert.rejects(load('/session-context'), /Temporary failure/);
  assert.equal(await load('/session-context'), response);
  assert.equal(calls, 2);
});

test('feed ads count only unrestricted cards across initial, appended and replacement results', () => {
  const Home = loadHome();
  const vm = Object.assign(homeVm(Home), Home.methods, {
    preloadedPublicCount: 15,
    posts: Array.from({ length: 14 }, (_, i) => ({ is_censored: i === 1 })),
  });
  const positions = () => Home.computed.feedAdPositions.call(vm)
    .flatMap((show, index) => show ? [index + 1] : []);
  assert.deepEqual(positions(), [6, 14]);
  vm.showPreloadedPosts = false;
  assert.deepEqual(positions(), [5, 13]);
  vm.authenticated = true;
  assert.deepEqual(positions(), [5, 13]);
});

test('home renders posts with the previous bundle and enables ads with the current bundle', () => {
  const Vue = require('vue/dist/vue.common.prod.js');
  const view = fs.readFileSync(path.resolve(__dirname, '../../resources/views/home.blade.php'), 'utf8');
  const conditions = Array.from(view.matchAll(/<google-ads\b[^>]*?v-if="([^"]+)"/g),
    match => match[1].replace('{{ $publicCount }}', '4'));
  assert.equal(conditions.length, 3);
  const [initial, more, sidebar] = conditions;
  const compiled = require('vue-template-compiler').compileToFunctions(`<main>
    <i v-if="${initial}">initial</i>
    <template v-for="(post,index) in posts">
      <p>{{ post.serial }}</p><i v-if="${more}">more</i>
    </template>
    <i v-if="${sidebar}">sidebar</i>
  </main>`);
  const Home = loadHome();
  function render(current) {
    const vm = new Vue({
      ...compiled,
      data: () => ({ posts: [{ serial: 'article' }], showPreloadedPosts: true, preloadedPublicCount: 11 }),
      methods: current ? { isFeedAdPosition: Home.methods.isFeedAdPosition } : {},
      computed: current ? Home.computed : { isFetchAllPosts: Home.computed.isFetchAllPosts },
    });
    return compiled.render.call(vm).children.filter(node => node.tag).map(node => node.children[0].text);
  }
  assert.deepEqual(render(false), ['article']);
  assert.deepEqual(render(true), ['initial', 'article', 'more', 'sidebar']);
});
