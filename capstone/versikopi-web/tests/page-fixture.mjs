// Tests inspect page state and event handlers with controlled hooks and an in-memory API.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const root = fileURLToPath(new URL('../', import.meta.url));
let Page;
export async function loadPage(name) {
  const outputs = await build({
    root,
    configFile: false,
    envFile: false,
    logLevel: 'error',
    plugins: [
      react(),
      {
        name: 'fixture',
        enforce: 'pre',
        resolveId(id, from) {
          if (
            ['../lib/api', '../context/useAuth'].includes(id) ||
            (id === 'react' && (from?.endsWith(name + '.jsx') || from?.endsWith('PromoPanel.jsx')))
          )
            return '\0fixture' + id;
        },
        load(id) {
          if (id === '\0fixture../lib/api') return 'export default globalThis.fixtureApi';
          if (id === '\0fixture../context/useAuth')
            return 'export const useAuth = () => ({ user: {name: "Test"} });';
          if (id === '\0fixturereact')
            return 'export const { useState, useMemo, useEffect, useRef, useCallback } = globalThis.fixtureHooks;';
        },
      },
    ],
    build: {
      write: false,
      lib: { entry: 'src/pages/' + name + '.jsx', formats: ['es'] },
      minify: false,
      rollupOptions: { output: { assetFileNames: '[name][extname]' } },
    },
  });
  const code = outputs[0].output.find((x) => x.type === 'chunk').code;
  Page = (await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))).default;
}
let slot, states, effects, effectNum, prior, cleanups;
const classes = new Set();
globalThis.document = {
  body: {
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      toggle: (n, v) => (v ? classes.add(n) : classes.delete(n)),
    },
  },
};
const useState = (init) => {
  const key = slot++;
  if (!(key in states)) states[key] = typeof init === 'function' ? init() : init;
  return [states[key], (value) => (states[key] = typeof value === 'function' ? value(states[key]) : value)];
};
globalThis.fixtureHooks = {
  useState,
  useMemo: (f) => f(),
  useRef: (v) => useState({ current: v })[0],
  useCallback: (f, deps) => {
    const cache = useState({})[0];
    if (!cache.deps || !deps || deps.some((v, i) => !Object.is(v, cache.deps[i]))) {
      cache.fn = f;
      cache.deps = deps;
    }
    return cache.fn;
  },
  useEffect: (f, deps) => {
    const key = effectNum++;
    if (prior[key] && deps && deps.every((dep, i) => Object.is(prior[key][i], dep))) return;
    prior[key] = deps;
    effects.push(() => {
      cleanups[key]?.();
      cleanups[key] = f();
    });
  },
};

let tree;
function render() {
  slot = 0;
  effects = [];
  effectNum = 0;
  tree = Page();
  // The shared panel stays mounted when the user switches tabs.
  const promo = nodes().find((node) => node.type?.name === 'PromoPanel');
  if (promo) tree = [tree, promo.type(promo.props)];
  for (const effect of effects) effect();
}
const reset = async () => {
  states = [];
  prior = [];
  cleanups = [];
  classes.clear();
  render();
  await new Promise((resolve) => setImmediate(resolve));
  render();
};
const nodes = (el = tree) =>
  Array.isArray(el)
    ? el.filter(Boolean).flatMap((item) => nodes(item))
    : el?.props
      ? [el, ...(el.props.children == null ? [] : nodes(el.props.children))]
      : [];
const label = (el) =>
  Array.isArray(el)
    ? el.map(label).join('')
    : el?.props
      ? label(el.props.children)
      : typeof el === 'string' || typeof el === 'number'
        ? String(el)
        : '';
const find = (predicate) => {
  const found = nodes().find(predicate);
  if (!found) throw new Error('Missing ' + predicate);
  return found;
};
const byClass = (cls) => find((el) => el.props.className?.split(' ').includes(cls));
const button = (text) =>
  find((el) => el.type === 'button' && (label(el).includes(text) || el.props['aria-label'] === text));
const click = async (el) => {
  const target = typeof el === 'string' ? button(el) : el;
  assert.ok(!target.props.disabled, 'disabled ' + label(target));
  await target.props.onClick();
  render();
};
const change = (el, value) => {
  el.props.onChange({ target: { value } });
  render();
};

export { reset, classes, render, tree, nodes, label, find, byClass, button, click, change };
