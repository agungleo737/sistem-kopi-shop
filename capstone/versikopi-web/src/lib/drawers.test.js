import test from 'node:test';
import assert from 'node:assert/strict';
import { watchDrawer } from './drawers.js';

for (const [name, limit] of [['sidebar', 900], ['cart', 1060]]) {
  test(name + ' closes only when leaving its compact layout and stops listening on unmount', (t) => {
    const media = new EventTarget();
    const change = (matches) => media.dispatchEvent(Object.assign(new Event('change'), { matches }));
    const previous = globalThis.window;
    t.after(() => {
      if (previous === undefined) delete globalThis.window;
      else globalThis.window = previous;
    });
    globalThis.window = {
      matchMedia(query) {
        assert.equal(query, '(max-width: ' + limit + 'px)');
        return media;
      },
    };

    const updates = [];
    const stop = watchDrawer(name, (value) => updates.push(value));
    change(true);
    assert.deepEqual(updates, []);
    change(false);
    assert.deepEqual(updates, [false]);
    stop();
    change(true);
    change(false);
    assert.deepEqual(updates, [false]);
  });
}
