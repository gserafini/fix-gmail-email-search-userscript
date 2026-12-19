const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'fix_gmail_email_search.user.js'), 'utf8');

function loadUserscript(isTop = true) {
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
        });
    };
    const receive = (message, origin = 'https://contacts.google.com') => {
        listeners.message({ origin, data: message });
    };
    return { click, receive, searches, messages };
}

test('clicking a message icon searches from or to that exact address', () => {
    const main = loadUserscript();
    main.click('person+mix@example.invalid');
    assert.deepEqual(main.searches, [
        '(from:person+mix@example.invalid OR to:person+mix@example.invalid)',
    ]);
});

test('clicking a Workspace hovercard reaches the same grouped query', () => {
    const frame = loadUserscript(false);
    const main = loadUserscript();
    frame.click('contact@example.invalid');
    assert.equal(frame.messages.length, 1);
    main.receive(frame.messages[0].message);
    assert.deepEqual(main.searches, [
        '(from:contact@example.invalid OR to:contact@example.invalid)',
    ]);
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
