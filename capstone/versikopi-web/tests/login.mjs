import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Offline component check. Vite compiles the actual login page, and React renders its elements.
const project = new URL('../', import.meta.url);
const require = createRequire(new URL('package.json', project));
const { build } = await import(pathToFileURL(require.resolve('vite')).href);
const { renderToStaticMarkup } = require('react-dom/server');

const state = [];
let cursor = 0;
let requests = 0;
let resets = 0;
const address = 'kasir@example.test';
const unavailable = 'Layanan email belum tersedia. Coba lagi nanti atau hubungi admin.';
const sent =
  'Jika email terdaftar, periksa kotak masuk atau folder spam. Kode pemulihan enam digit berlaku selama 10 menit.';
const saved = 'Kata sandi diperbarui. Masuk dengan kata sandi baru.';

globalThis.loginFixture = {
  useState(initial) {
    const i = cursor++;
    if (i === state.length) state.push(initial);
    return [
      state[i],
      (next) => {
        state[i] = typeof next === 'function' ? next(state[i]) : next;
      },
    ];
  },
  api: {
    async post(path, data) {
      assert.ok(data.email === address);
      if (path === '/forgot-password') {
        requests++;
        if (requests === 1) throw { response: { status: 503, data: { message: unavailable } } };
        return { data: { success: true, message: sent } };
      }
      assert.equal(path, '/reset-password');
      assert.ok(data.code.length === 6 && data.password === data.password_confirmation);
      resets++;
      return { data: { success: true, message: saved } };
    },
  },
};

const mocks = new Map([
  ['react', 'export const useState = globalThis.loginFixture.useState; export function useEffect() {}'],
  ['react-router-dom', 'export function Navigate() {} export function useNavigate() {return () => {}}'],
  ['../context/useAuth', 'export function useAuth() {return {user:null}}'],
  ['../lib/api', 'export default globalThis.loginFixture.api'],
]);
const bundle = await build({
  root: fileURLToPath(project),
  configFile: false,
  publicDir: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'login-fixtures',
      enforce: 'pre',
      resolveId(id, importer) {
        if (importer?.replaceAll('\\', '/').endsWith('/src/pages/Login.jsx') && mocks.has(id))
          return '\0fixture:' + id;
      },
      load(id) {
        if (id.startsWith('\0fixture:')) return mocks.get(id.slice(9));
      },
    },
  ],
  build: { write: false, lib: { entry: 'src/pages/Login.jsx', formats: ['es'] } },
});
const entry = (Array.isArray(bundle) ? bundle[0] : bundle).output.find((file) => file.isEntry);
const { default: Login } = await import(
  'data:text/javascript;base64,' + Buffer.from(entry.code).toString('base64')
);

function render() {
  cursor = 0;
  return Login();
}

function* elements(node) {
  if (Array.isArray(node)) {
    for (const child of node) yield* elements(child);
  } else if (node?.props) {
    yield node;
    yield* elements(node.props.children);
  }
}

function control(type, match) {
  const found = [...elements(render())].find((element) => element.type === type && match(element));
  assert.ok(found, 'Expected ' + type + ' control');
  return found.props;
}
const click = (label) => control('button', (el) => renderToStaticMarkup(el).includes(label)).onClick();
const fill = (placeholder, value) =>
  control('input', (el) => el.props.placeholder === placeholder).onChange({ target: { value } });
const submit = () =>
  control('form', (el) => renderToStaticMarkup(el).includes('class="input"')).onSubmit({
    preventDefault() {},
  });
const visible = (text) => renderToStaticMarkup(render()).includes(text);

click('Kasir');
fill('nama@versikopi.test', address);
click('Lupa kata sandi');
assert.ok(visible('Email terdaftar'));
await submit();
assert.ok(visible(unavailable) && visible('Kirim kode'));
await submit();
assert.ok(visible(sent) && !visible(unavailable) && !visible('Mode Lokal'));
assert.ok(visible('Masukkan kode dari email'));
fill('Masukkan kode dari email', '0'.repeat(6));
click('Kirim ulang');
assert.ok(!visible(sent));
await submit();
assert.equal(requests, 3);
assert.ok(control('input', (el) => el.props.autoComplete === 'one-time-code').value === '');
fill('Masukkan kode dari email', '1'.repeat(6));
fill('Masukkan kata sandi baru', 'sample-only');
fill('Ketik ulang kata sandi baru', 'sample-only');
const originalTimeout = globalThis.setTimeout;
let close;
try {
  globalThis.setTimeout = (fn) => {
    close = fn;
  };
  await submit();
} finally {
  globalThis.setTimeout = originalTimeout;
}
assert.equal(resets, 1);
assert.ok(visible(saved));
close();
assert.ok(!visible('Atur ulang kata sandi') && visible('Masuk sebagai kasir'));
assert.ok(control('input', (el) => el.props.autoComplete === 'username').value === address);
console.log('in-memory login UI: request, outage, retry, resend, reset, return to sign-in');
