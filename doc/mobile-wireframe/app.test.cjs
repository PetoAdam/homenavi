const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('../../frontend/node_modules/jsdom');

function prototype() {
  const dom = new JSDOM(readFileSync(join(__dirname, 'index.html'), 'utf8'), {
    runScripts: 'outside-only',
    url: 'http://localhost/',
  });
  dom.window.eval(readFileSync(join(__dirname, 'app.js'), 'utf8'));
  const document = dom.window.document;
  const click = selector => {
    const element = document.querySelector(selector);
    assert.ok(element, `Missing ${selector}`);
    element.click();
  };
  const scenario = value => {
    click('[data-action="tab"][data-id="more"]');
    const select = document.querySelector('#preview-scenario');
    select.value = value;
    select.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  };
  return { dom, document, click, scenario };
}

test('device command shows pending then preserves state on failure', async () => {
  const { dom, document, click, scenario } = prototype();
  try {
    scenario('failure');
    click('[data-action="tab"][data-id="devices"]');
    click('[data-action="toggle-device"][data-id="lamp"]');
    let toggle = document.querySelector('[data-action="toggle-device"][data-id="lamp"]');
    assert.equal(toggle.disabled, true);
    assert.equal(toggle.getAttribute('aria-checked'), 'true');
    assert.equal(document.activeElement.dataset.action, 'device-detail');
    assert.match(document.body.textContent, /Updating…/);
    await new Promise(resolve => setTimeout(resolve, 1000));
    toggle = document.querySelector('[data-action="toggle-device"][data-id="lamp"]');
    assert.equal(toggle.disabled, false);
    assert.equal(toggle.getAttribute('aria-checked'), 'true');
    assert.match(document.body.textContent, /Command failed/);
    assert.equal(document.querySelector('#toast').dataset.kind, 'error');
    click('.device-error [data-action="toggle-device"][data-id="lamp"]');
    assert.equal(document.querySelector('[data-action="toggle-device"][data-id="lamp"]').disabled, true);
    assert.equal(document.activeElement.dataset.action, 'device-detail');
    scenario('normal');
    await new Promise(resolve => setTimeout(resolve, 1000));
    click('[data-action="tab"][data-id="devices"]');
    assert.doesNotMatch(document.body.textContent, /Update failed|Command failed/);
    assert.equal(document.querySelector('[data-action="toggle-device"][data-id="lamp"]').getAttribute('aria-checked'), 'true');
  } finally {
    dom.window.close();
  }
});

test('permission screen and offline banner return to preview settings', () => {
  const { dom, document, click, scenario } = prototype();
  try {
    for (const value of ['offline', 'permission']) {
      scenario(value);
      click('[data-action="tab"][data-id="devices"]');
      click('[data-action="preview-settings"]');
      assert.equal(document.querySelector('#preview-scenario').value, value);
      assert.equal(document.activeElement.id, 'preview-scenario');
    }
  } finally {
    dom.window.close();
  }
});

test('offline, unavailable and permission states do not present working controls', () => {
  const { dom, document, click, scenario } = prototype();
  try {
    click('[data-action="tab"][data-id="devices"]');
    assert.equal(document.querySelector('[data-action="toggle-device"][data-id="speaker"]').disabled, true);
    assert.match(document.querySelector('[data-id="speaker"].card-open').textContent, /Unavailable/);
    scenario('offline');
    click('[data-action="tab"][data-id="devices"]');
    assert.match(document.body.textContent, /Showing last known sample data/);
    assert.match(document.body.textContent, /Updated 5 min ago/);
    assert.equal(document.querySelector('[data-action="toggle-device"][data-id="lamp"]').disabled, true);
    click('[data-action="tab"][data-id="automations"]');
    assert.equal(document.querySelector('[data-action="run"]').disabled, true);
    scenario('permission');
    click('[data-action="tab"][data-id="devices"]');
    assert.match(document.body.textContent, /Access unavailable/);
    assert.equal(document.activeElement.textContent, 'Access unavailable');
    assert.equal(document.querySelector('#tabs').hidden, true);
    assert.equal(document.querySelector('.device-card'), null);
    click('[data-action="preview-settings"]');
    scenario('loading');
    click('[data-action="tab"][data-id="home"]');
    assert.match(document.body.textContent, /Loading your home/);
    assert.ok(document.querySelector('.skeleton-weather'));
    assert.equal(document.querySelector('.dashboard-widgets'), null);
    click('[data-action="tab"][data-id="devices"]');
    assert.match(document.body.textContent, /Loading Devices/);
    assert.ok(document.querySelector('.skeleton-search'));
    assert.equal(document.querySelector('.device-card'), null);
    click('[data-action="tab"][data-id="map"]');
    assert.ok(document.querySelector('.skeleton-map'));
  } finally {
    dom.window.close();
  }
});

test('connection preview supports sample discovery and mock sign-in', () => {
  const { dom, document, click } = prototype();
  try {
    click('[data-action="tab"][data-id="more"]');
    click('[data-action="setup-server"]');
    assert.equal(document.querySelector('#tabs').hidden, true);
    click('[data-action="discover-server"]');
    assert.match(document.body.textContent, /not a real scan/);
    click('[data-action="use-discovered"]');
    assert.equal(document.querySelector('#server-address').value, 'https://home.example.com');
    document.querySelector('#server-form').requestSubmit();
    assert.match(document.body.textContent, /Welcome back/);
    assert.match(document.body.textContent, /Credentials are not sent or saved/);
    document.querySelector('#login-user').value = 'demo';
    document.querySelector('#login-password').value = 'example';
    document.querySelector('#login-form').requestSubmit();
    assert.equal(document.querySelector('#tabs').hidden, false);
    assert.match(document.body.textContent, /Welcome back, Alex/);
    assert.equal(document.querySelector('#login-password'), null);
  } finally {
    dom.window.close();
  }
});

test('manual connection rejects addresses containing credentials', () => {
  const { dom, document, click } = prototype();
  try {
    click('[data-action="tab"][data-id="more"]');
    click('[data-action="setup-server"]');
    document.querySelector('#server-address').value = 'not a url';
    document.querySelector('#server-form').requestSubmit();
    assert.match(document.querySelector('#server-error').textContent, /valid server address/);
    document.querySelector('#server-address').value = 'https://user:pass@example.com';
    document.querySelector('#server-form').requestSubmit();
    assert.match(document.querySelector('#server-error').textContent, /without credentials/);
    document.querySelector('#server-address').value = 'http://home.local:8080';
    document.querySelector('#server-form').requestSubmit();
    assert.match(document.querySelector('.auth-server').textContent, /http:\/\/home.local:8080/);
    click('[data-action="preview-settings"]');
    assert.equal(document.querySelector('#tabs').hidden, false);
  } finally {
    dom.window.close();
  }
});

test('light controls update favorites and unavailable lights stay disabled', () => {
  const { dom, document, click } = prototype();
  try {
    click('[data-action="tab"][data-id="devices"]');
    click('[data-action="device-detail"][data-id="lamp"]');
    for (const [id, value] of [['brightness', '50'], ['color-temp', '3500']]) {
      const input = document.querySelector(`#${id}`);
      input.value = value;
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    }
    click('#sheet [data-action="close-sheet"]');
    assert.match(document.querySelector('[data-action="device-detail"][data-id="lamp"]').textContent, /50%.*3500 K/s);
    click('[data-action="device-detail"][data-id="pendant"]');
    assert.equal(document.querySelector('#brightness').disabled, true);
    assert.equal(document.querySelector('#color-temp').disabled, true);
  } finally { dom.window.close(); }
});

test('groups show mixed state and group details update members', () => {
  const { dom, document, click } = prototype();
  try {
    click('[data-action="tab"][data-id="devices"]');
    click('[data-action="collection"][data-id="groups"]');
    assert.equal(document.querySelector('[data-action="toggle-group"][data-id="living"]').getAttribute('aria-pressed'), 'mixed');
    click('[data-action="group-detail"][data-id="living"]');
    assert.match(document.querySelector('#sheet').textContent, /1 of 2 on/);
    click('#sheet [data-action="toggle-group"]');
    assert.match(document.querySelector('#sheet').textContent, /2 of 2 on/);
    click('#sheet [data-action="close-sheet"]');
    assert.equal(document.querySelector('[data-action="toggle-group"][data-id="living"]').getAttribute('aria-pressed'), 'true');
    click('[data-action="tab"][data-id="home"]');
    click('[data-action="tab"][data-id="devices"]');
    assert.equal(document.querySelector('[data-action="collection"][data-id="devices"]').getAttribute('aria-pressed'), 'true');
  } finally { dom.window.close(); }
});

test('dashboard editing pauses controls and exposes catalog and arrow reordering', () => {
  const { dom, document, click } = prototype();
  try {
    click('[data-action="edit-dashboard"]');
    assert.ok(document.querySelector('.widget-body[inert]'));
    click('.quick-controls [data-action="toggle-device"][data-id="lamp"]');
    assert.equal(document.querySelector('.quick-controls [data-id="lamp"]').getAttribute('aria-checked'), 'true');
    click('[data-action="add-widget-toggle"]');
    assert.equal(document.querySelectorAll('.add-widget-panel button').length, 6);
    assert.equal(document.querySelector('.add-widget-panel [data-id="weather"]').disabled, true);
    click('[data-action="move-widget-down"][data-id="weather"]');
    assert.equal(document.querySelector('.dashboard-widget').dataset.widget, 'controls');
    click('[data-action="remove-widget"][data-id="weather"]');
    assert.equal(document.querySelector('.add-widget-panel [data-id="weather"]').disabled, false);
    click('.add-widget-panel [data-id="weather"]');
    assert.ok(document.querySelector('[data-widget="weather"]'));
  } finally { dom.window.close(); }
});

test('automation details, map, and filter panel navigation work', () => {
  const { dom, document, click } = prototype();
  try {
    click('[data-action="tab"][data-id="automations"]');
    assert.equal(document.querySelector('[data-action="run"][data-id="away"]').disabled, true);
    assert.equal(document.querySelector('[data-action="run"][data-id="evening"]').disabled, true);
    click('[data-action="automation-detail"][data-id="morning"]');
    assert.match(document.querySelector('#sheet').textContent, /Turn on living room lights/);
    click('#sheet [data-action="run"]');
    assert.match(document.querySelector('#sheet').textContent, /Last ran just now/);
    click('#sheet [data-action="close-sheet"]');
    click('[data-action="toggle-filters"]');
    assert.ok(document.querySelector('#more-filters'));
    click('[data-action="tab"][data-id="map"]');
    assert.match(document.querySelector('[data-action="select-room"][data-id="Living room"]').textContent, /21.5°.*1 light on/s);
    assert.match(document.querySelector('[data-action="select-room"][data-id="Kitchen"]').textContent, /20.8°/);
    click('[data-action="select-room"][data-id="Kitchen"]');
    assert.match(document.querySelector('#content').textContent, /Kitchen pendant/);
    assert.doesNotMatch(document.querySelector('.card-grid').textContent, /Living room lamp/);
    click('[data-action="tab"][data-id="automations"]');
    assert.equal(document.querySelector('#more-filters'), null);
    assert.match(document.querySelector('#content').textContent, /Last ran just now/);
  } finally { dom.window.close(); }
});

test('home summary shows on and unavailable device counts', () => {
  const { dom, document } = prototype();
  try {
    assert.match(document.querySelector('.dashboard-toolbar').textContent, /2 on · 1 unavailable/);
    assert.match(document.querySelector('.mini-map').textContent, /21.5°.*20.8°/s);
  } finally { dom.window.close(); }
});

test('sign-in preview reveals password and explains recovery and passkeys', () => {
  const { dom, document, click } = prototype();
  try {
    click('[data-action="tab"][data-id="more"]');
    click('[data-action="setup-server"]');
    document.querySelector('#server-address').value = 'https://home.example.com';
    document.querySelector('#server-form').requestSubmit();
    document.querySelector('#login-password').value = 'example';
    click('[data-action="show-password"]');
    assert.equal(document.querySelector('#login-password').type, 'text');
    assert.equal(document.querySelector('#login-password').value, 'example');
    click('[data-action="passkey-preview"]');
    assert.match(document.querySelector('#toast').textContent, /not available in this preview/);
    click('[data-action="forgot-password"]');
    assert.match(document.querySelector('#content').textContent, /No reset request is sent/);
  } finally { dom.window.close(); }
});
