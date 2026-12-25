// Run with node --test tests/update_forms.test.cjs. No browser dependencies.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const js = fs.readFileSync(path.join(__dirname, '../app/static/admin.js'), 'utf8');
for (const action of ['check', 'install', 'rollback']) {
  test(action + ' ignores DOM action shadowing and reports a failed POST', async () => {
    const url = '/connect/admin/updates';
    const button = {};
    let submit;
    const form = {
      action: {name: 'action', value: action},
      getAttribute: name => name === 'action' ? url : null,
      addEventListener: (_, listener) => { submit = listener; },
    };
    const release = {
      dataset: {busy: 'no'},
      querySelectorAll: selector => selector === 'form' ? [form] : [button],
    };
    const progress = {};
    let request;
    vm.runInNewContext(js, {
      document: {
        getElementById: id => ({release, progress})[id],
        querySelectorAll: () => [],
      },
      FormData: class { constructor(f) { this.action = f.action.value; } },
      fetch: async (target, options) => {
        request = {target, options};
        return {ok: false, status: 404};
      },
    });
    await submit({preventDefault() {}});
    assert.equal(request.target, url);
    assert.equal(request.options.method, 'POST');
    assert.equal(request.options.body.action, action);
    assert.equal(button.disabled, false);
    assert.match(progress.textContent, /404/);
  });
}
