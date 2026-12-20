const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'fix_gmail_email_search.user.js'), 'utf8');

function loadUserscript(isTop = true, searchMode = null, storageBlocked = false) {
    const listeners = {};
    const input = { value: '' };
    const searches = [];
    const messages = [];
    const document = {
        createElement: () => ({}),
        head: { appendChild() {} },
        querySelector(selector) {
            if (selector === 'input[name="q"]') return input;
            if (selector === 'button[aria-label="Search mail"]') {
                return { click: () => searches.push(input.value) };
            }
            return null;
        },
        addEventListener(event, listener) {
            listeners[event] = listener;
        },
    };
    const window = {
        localStorage: {
            getItem(key) {
                assert.equal(key, 'fix-gmail-email-search:mode');
                if (storageBlocked) throw new Error('Storage unavailable');
                return searchMode;
            },
        },
        addEventListener(event, listener) {
            listeners[event] = listener;
        },
        parent: {
            postMessage(message, targetOrigin) {
                messages.push({ message, targetOrigin });
            },
        },
    };
    window.self = window;
    window.top = isTop ? window : {};
    vm.runInNewContext(source, { document, window, setInterval() {} });

    const click = email => {
        listeners.click({
            target: { closest: () => ({ getAttribute: () => email }) },
            stopPropagation() {},
            preventDefault() {},
        });
    };
    const receive = (message, origin = 'https://contacts.google.com') => {
        listeners.message({ origin, data: message });
    };
    return { click, receive, searches, messages };
}

test('message icon searches all mentions by default', () => {
    const main = loadUserscript();
    main.click('person+mix@example.invalid');
    assert.deepEqual(main.searches, ['person+mix@example.invalid']);
});

test('saved correspondence mode uses the grouped sender-or-recipient query', () => {
    const main = loadUserscript(true, 'correspondence');
    main.click('person+mix@example.invalid');
    assert.deepEqual(main.searches, [
        '(from:person+mix@example.invalid OR to:person+mix@example.invalid)',
    ]);
});

test('Workspace hovercard uses the parent Gmail search preference', () => {
    const frame = loadUserscript(false, 'correspondence');
    const broad = loadUserscript();
    const narrow = loadUserscript(true, 'correspondence');
    frame.click('contact@example.invalid');
    assert.equal(frame.messages.length, 1);
    broad.receive(frame.messages[0].message);
    narrow.receive(frame.messages[0].message);
    assert.deepEqual(broad.searches, ['contact@example.invalid']);
    assert.deepEqual(narrow.searches, [
        '(from:contact@example.invalid OR to:contact@example.invalid)',
    ]);
});

test('invalid or unavailable stored preferences keep the broad default', () => {
    for (const main of [loadUserscript(true, 'unknown'), loadUserscript(true, null, true)]) {
        main.click('contact@example.invalid');
        assert.deepEqual(main.searches, ['contact@example.invalid']);
    }
});

test('ignores messages from origins other than the Gmail contact frame', () => {
    const main = loadUserscript();
    main.receive('searchForEmail=contact@example.invalid', 'https://example.invalid');
    assert.deepEqual(main.searches, []);
});

test('ignores malformed messages and empty contact addresses', () => {
    const main = loadUserscript();
    main.receive('prefix-searchForEmail=contact@example.invalid');
    main.receive('searchForEmail=');
    main.click(' ');
    assert.deepEqual(main.searches, []);
});
