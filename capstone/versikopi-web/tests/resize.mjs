// Offline checks of the page components, their effects and matchMedia transitions.
// Run with node tests/resize.mjs. No browser layout or live API is involved.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const project = new URL('../', import.meta.url);
const fromWeb = createRequire(new URL('package.json', project));
const { build } = await import(pathToFileURL(fromWeb.resolve('vite')));
const { default: react } = await import(pathToFileURL(fromWeb.resolve('@vitejs/plugin-react')));
const drink = {
  id: 1,
  name: 'Latte',
  category: 'Coffee',
  item_type: 'satuan',
  price_m: 20000,
  price_l: 24000,
  stock: 10,
  stock_m: 10,
  stock_l: 10,
  max_stock: 10,
  recipe_summary: [],
  active: 1,
};
const responses = {
  '/products': [drink],
  '/admin/products': [drink],
  '/settings': { store_name: 'Kedai' },
  '/promos?all=1': [],
  '/recipes': { recipes: [] },
  '/orders': { orders: [] },
  '/ingredients': { ingredients: [] },
  '/inventory-logs': { logs: [] },
  '/users': { users: [] },
};
globalThis.resizeApi = { get: async (path) => ({ data: structuredClone(responses[path]) }) };

let width;
const screens = new Set();
globalThis.window = {
  get innerWidth() {
    return width;
  },
  matchMedia(media) {
    const limit = Number(media.match(/^\(max-width:\s*(\d+)px\)$/)?.[1]);
    assert.ok(limit, 'Unsupported query ' + media);
    const listeners = new Set();
    const screen = {
      media,
      limit,
      listeners,
      get matches() {
        return width <= limit;
      },
      addEventListener(type, callback) {
        assert.equal(type, 'change');
        listeners.add(callback);
      },
      removeEventListener(type, callback) {
        assert.equal(type, 'change');
        listeners.delete(callback);
      },
    };
    screens.add(screen);
    return screen;
  },
};

// Keep hook slots between renders. Only re-render when a page actually updates state.
let slots, cursor, effects, dirty, page, tree;
function useState(initial) {
  const index = cursor++;
  if (!slots[index]) {
    const state = [
      typeof initial === 'function' ? initial() : initial,
      (value) => {
        const next = typeof value === 'function' ? value(state[0]) : value;
        if (!Object.is(next, state[0])) dirty = true;
        state[0] = next;
      },
    ];
    slots[index] = state;
  }
  return slots[index];
}
function useMemo(fn, deps) {
  const index = cursor++;
  const prior = slots[index];
  if (!prior || !deps || deps.some((v, i) => !Object.is(v, prior.deps[i]))) {
    slots[index] = { value: fn(), deps };
  }
  return slots[index].value;
}
function useEffect(fn, deps) {
  const ref = useState({})[0];
  useMemo(
    () =>
      effects.push(() => {
        ref.dispose?.();
        ref.dispose = fn();
      }),
    deps,
  );
}
globalThis.resizeHooks = {
  useState,
  useMemo,
  useEffect,
  useRef: (v) => useState({ current: v })[0],
  useCallback: (fn, deps) => useMemo(() => fn, deps),
};
function flush() {
  for (let pass = 0; dirty; pass++) {
    assert.ok(pass < 10, 'Render loop');
    dirty = false;
    cursor = 0;
    effects = [];
    tree = page();
    for (const effect of effects) effect();
  }
}
function resize(next) {
  const previous = width;
  width = next;
  for (const screen of [...screens]) {
    if (previous <= screen.limit === screen.matches) continue;
    for (const listener of [...screen.listeners]) listener({ media: screen.media, matches: screen.matches });
  }
  flush();
}

async function load(name) {
  const fixtures = {
    '../context/useAuth': 'export const useAuth = () => ({ user: { name: "Demo" } });',
    '../lib/api': 'export default globalThis.resizeApi;',
    react: 'export const {useState,useMemo,useRef,useEffect,useCallback} = globalThis.resizeHooks;',
  };
  const [result] = await build({
    root: fileURLToPath(project),
    configFile: false,
    envFile: false,
    logLevel: 'error',
    plugins: [
      react(),
      {
        name: 'resize-fixture',
        enforce: 'pre',
        resolveId(id, importer) {
          if (Object.hasOwn(fixtures, id) && importer?.endsWith('/' + name + '.jsx')) return '\0resize:' + id;
        },
        load(id) {
          if (id.startsWith('\0resize:')) return fixtures[id.slice(8)];
        },
      },
    ],
    build: { write: false, lib: { entry: 'src/pages/' + name + '.jsx', formats: ['es'] }, minify: false },
  });
  const code = result.output.find((f) => f.type === 'chunk').code;
  return (await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))).default;
}

const nodes = (el) =>
  Array.isArray(el) ? el.flatMap(nodes) : el?.props ? [el, ...nodes(el.props.children)] : [];
const text = (el) =>
  Array.isArray(el) ? el.map(text).join('') : el?.props ? text(el.props.children) : String(el || '');
function find(fn) {
  const node = nodes(tree).find(fn);
  assert.ok(node, 'Missing ' + fn);
  return node;
}
const has = (node, cls) => node.props.className?.split(/\s+/).includes(cls);
const byClass = (cls) => find((node) => has(node, cls));
const input = (value) => find((node) => node.type === 'input' && node.props.value === value);
const button = (title) => find((node) => node.type === 'button' && text(node).includes(title));
function click(node) {
  assert.ok(!node.props.disabled);
  node.props.onClick();
  flush();
}
function change(node, value) {
  node.props.onChange({ target: { value } });
  flush();
}
function drawer(panel, scrim, active, toggle, open) {
  assert.equal(has(byClass(panel), 'open'), open, panel + ' at ' + width);
  assert.equal(has(byClass(scrim), active), open, scrim + ' at ' + width);
  const trigger = byClass(toggle).props;
  assert.equal(trigger['aria-expanded'], open, toggle + ' at ' + width);
  assert.ok(trigger['aria-controls']);
  assert.equal(trigger['aria-controls'], byClass(panel).props.id);
}
const sidebar = (open) => drawer('sidebar', 'sidebar-scrim', 'show', 'hamburger', open);
const cart = (open) => drawer('cart-panel', 'cart-scrim', 'open', 'floating-cart', open);

function checkNavigation() {
  resize(900);
  sidebar(false);
  click(byClass('hamburger'));
  sidebar(true);
  resize(390);
  sidebar(true);
  resize(900);
  sidebar(true);
  resize(901);
  sidebar(false);
  resize(900);
  sidebar(false);
  click(byClass('hamburger'));
  sidebar(true);
  click(byClass('sidebar-scrim'));
  sidebar(false);
}
function checkAdmin() {
  click(button('Pengaturan toko'));
  change(input('Kedai'), 'Nama belum disimpan');
  find((el) => el.type === 'form').props.onChange();
  flush();
  checkNavigation();
  resize(1440);
  input('Nama belum disimpan');
  resize(375);
  input('Nama belum disimpan');
}
function checkCashier() {
  click(byClass('pos-card'));
  change(
    find((el) => el.props.placeholder?.includes('Less ice')),
    'Pisah es',
  );
  click(find((el) => el.props['aria-label'] === 'Tambah jumlah pesanan'));
  resize(375);
  input('Pisah es');
  click(button('Tambah ke pesanan'));
  resize(900);
  cart(false);
  click(byClass('floating-cart'));
  cart(true);
  resize(901);
  cart(true);
  resize(1060);
  cart(true);
  resize(1061);
  cart(false);
  resize(1060);
  cart(false);
  click(byClass('floating-cart'));
  cart(true);
  assert.match(text(byClass('cart-item')), /Pisah es/);
  assert.match(text(byClass('cart-summary')), /40[.]000/);
  click(button('Lanjut pembayaran'));
  cart(false);
  change(
    find((el) => el.props.placeholder === 'Masukkan nominal uang pelanggan'),
    '50000',
  );
  resize(1440);
  input('50000');
  resize(320);
  input('50000');
  cart(false);
  assert.match(text(byClass('change-box')), /10[.]000/);
}

const pages = new Map();
for (const [name, check] of [
  ['Admin', checkAdmin],
  ['Kasir', checkNavigation],
  ['Kasir', checkCashier],
]) {
  try {
    if (!pages.has(name)) pages.set(name, await load(name));
    page = pages.get(name);
    width = 1280;
    slots = [];
    screens.clear();
    dirty = true;
    flush();
    await new Promise((resolve) => setImmediate(resolve));
    flush();
    check();
    for (const state of slots) state[0]?.dispose?.();
    for (const screen of screens) assert.equal(screen.listeners.size, 0, 'Listener leaked ' + screen.media);
    console.log('' + name + ' ' + check.name + ' resize and subscription cleanup');
  } catch (error) {
    console.error(
      'FAIL ' + name,
      error.message.slice(0, 250),
      error.stack
        .split('\n')
        .filter((s) => s.includes('resize.mjs'))
        .slice(0, 3),
    );
    process.exitCode = 1;
  }
}
