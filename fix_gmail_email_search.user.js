// ==UserScript==
// @name         Fix Gmail Email Search
// @namespace    https://github.com/gserafini/fix-gmail-email-search-userscript/
// @version      1.6.0
// @description  Restore Gmail's one-click email-address search, with an optional sender/recipient-only search mode
// @author       Gabriel Serafini
// @license      MIT
// @donate       If you like this, PayPal a little love to gserafini@gmail.com (or https://paypal.me/SerafiniStudios )
// @screenshot   https://raw.githubusercontent.com/gserafini/fix-gmail-email-search-userscript/master/fix-gmail-email-search-screenshot.png
// @icon         https://raw.githubusercontent.com/gserafini/fix-gmail-email-search-userscript/master/SearchEmails_icon.png
// @downloadURL  https://github.com/gserafini/fix-gmail-email-search-userscript/raw/master/fix_gmail_email_search.user.js
// @updateURL    https://github.com/gserafini/fix-gmail-email-search-userscript/raw/master/fix_gmail_email_search.user.js
// @match        *://mail.google.com/*
// @match        *://contacts.google.com/*
// @match        *://gmail.com/*
// @grant        none
// ==/UserScript==

// Changelog:
// v1.6.0 - Restore broad address search by default; right-click or Shift-click an icon for remembered search options.
// v1.5.2 - Restore the original grouped from: or to: email search.
// v1.5.1 - Bug fix: Fixed @match directive for contacts.google.com to support
//          Google Workspace accounts with /u/1/ paths (hovercards now work on all accounts)
// v1.5.0 - Major rewrite: Removed jQuery dependency, now uses pure vanilla JavaScript
//          No longer requires separate TrustedHTML bypass script
//          Uses native DOM methods (createElement, createElementNS) instead of innerHTML
//          Smaller, faster, and bypasses TrustedTypes restrictions without workarounds

(function() {
    'use strict';

    var searchModeKey = 'fix-gmail-email-search:mode';
    var sessionSearchMode = 'all';
    var storageUnavailable = false;

    // Add styles using textContent (no TrustedTypes issues)
    var style = document.createElement('style');
    style.textContent = '.email_search_icon { outline: none; position: relative; z-index: 0; padding: 0 4px; margin: 0; top: 2px; cursor: pointer; } ' +
                        '.email_search_icon svg { fill: #600; } ' +
                        '.email_search_icon svg:hover { fill: #f00; } ' +
                        '.email_search_icon:focus-visible { outline: 2px solid #1a73e8; border-radius: 2px; } ' +
                        '#fix-gmail-email-search-options { color: #202124; background: #fff; border: 0; border-radius: 12px; padding: 24px; max-width: min(360px, calc(100vw - 80px)); box-shadow: 0 6px 24px #0003; font: 14px/1.5 Arial, sans-serif; } ' +
                        '#fix-gmail-email-search-options::backdrop { background: #0005; } ' +
                        '#fix-gmail-email-search-options h2 { font: 600 18px/1.4 Arial, sans-serif; margin: 0 0 16px; } ' +
                        '#fix-gmail-email-search-options label { display: block; cursor: pointer; margin: 12px 0; } ' +
                        '#fix-gmail-email-search-options input { margin: 0 8px 0 0; vertical-align: middle; } ' +
                        '#fix-gmail-email-search-options p { color: #5f6368; margin: 12px 0 20px; } ' +
                        '#fix-gmail-email-search-options .actions { display: flex; justify-content: flex-end; gap: 8px; } ' +
                        '#fix-gmail-email-search-options button { cursor: pointer; padding: 8px 16px; border: 1px solid #dadce0; border-radius: 6px; color: #1a73e8; background: #fff; font: inherit; } ' +
                        '#fix-gmail-email-search-options button[value="save"] { color: #fff; background: #1a73e8; border-color: #1a73e8; }';
    document.head.appendChild(style);

    // Create search icon element using DOM methods (no innerHTML)
    function createEmailSearchIcon(emailAddress) {
        var span = document.createElement('span');
        span.className = 'email_search_icon';
        span.title = 'Search for ' + emailAddress + ' (right-click or Shift-click for options)';
        span.setAttribute('role', 'button');
        span.setAttribute('aria-label', span.title);
        span.tabIndex = 0;
        span.setAttribute('email', emailAddress);

        // Create SVG using createElementNS
        var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('focusable', 'false');
        svg.setAttribute('height', '1em');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', '1em');

        var path1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path1.setAttribute('d', 'M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z');

        var path2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path2.setAttribute('d', 'M0 0h24v24H0z');
        path2.setAttribute('fill', 'none');

        svg.appendChild(path1);
        svg.appendChild(path2);
        span.appendChild(svg);

        return span;
    }

    // Check if element already has icon
    function hasIcon(element) {
        var prev = element.previousElementSibling;
        return prev && prev.classList.contains('email_search_icon');
    }

    function insertEmailSearchIcons() {
        // Find Gmail email elements (.gD class)
        var gdElements = document.querySelectorAll('.gD');
        for (var i = 0; i < gdElements.length; i++) {
            var el = gdElements[i];
            if (!hasIcon(el)) {
                var email = el.getAttribute('email');
                if (email) {
                    var gdIcon = createEmailSearchIcon(email);
                    el.parentNode.insertBefore(gdIcon, el);
                }
            }
        }

        // Find mailto links (excluding contenteditable divs)
        var mailtoLinks = document.querySelectorAll('a[href^="mailto:"]');
        for (var j = 0; j < mailtoLinks.length; j++) {
            var link = mailtoLinks[j];
            // Skip if inside contenteditable div
            var inEditable = link.closest('div[contenteditable="true"]');
            if (!inEditable && !hasIcon(link)) {
                var href = link.getAttribute('href');
                var emailAddr = href.slice('mailto:'.length).split('?')[0];
                try {
                    emailAddr = decodeURIComponent(emailAddr);
                } catch (error) {
                    // Keep the original address if the link contains invalid URL encoding.
                }
                if (emailAddr) {
                    var mailtoIcon = createEmailSearchIcon(emailAddr);
                    link.parentNode.insertBefore(mailtoIcon, link);
                }
            }
        }
    }

    // Poll periodically for newly created elements
    setInterval(insertEmailSearchIcons, 300);

    // The top Gmail window owns the preference, including searches initiated in hovercards.
    function getSearchMode() {
        if (!storageUnavailable) {
            try {
                sessionSearchMode = window.localStorage.getItem(searchModeKey) === 'correspondence' ? 'correspondence' : 'all';
            } catch (error) {
                storageUnavailable = true;
            }
        }
        return sessionSearchMode;
    }

    function setSearchMode(mode) {
        sessionSearchMode = mode;
        try {
            window.localStorage.setItem(searchModeKey, mode);
        } catch (error) {
            storageUnavailable = true;
        }
    }

    function showSearchOptions() {
        if (document.getElementById('fix-gmail-email-search-options')) return;

        var dialog = document.createElement('dialog');
        dialog.id = 'fix-gmail-email-search-options';
        dialog.setAttribute('aria-labelledby', 'fix-gmail-email-search-heading');
        var form = document.createElement('form');
        form.method = 'dialog';
        var heading = document.createElement('h2');
        heading.id = 'fix-gmail-email-search-heading';
        heading.textContent = 'Email search options';
        form.appendChild(heading);

        var mode = getSearchMode();
        var allLabel = document.createElement('label');
        var allOption = document.createElement('input');
        allOption.type = 'radio';
        allOption.name = 'search-mode';
        allOption.value = 'all';
        allOption.checked = mode === 'all';
        allLabel.appendChild(allOption);
        allLabel.appendChild(document.createTextNode('All mentions (default)'));
        form.appendChild(allLabel);

        var correspondenceLabel = document.createElement('label');
        var correspondenceOption = document.createElement('input');
        correspondenceOption.type = 'radio';
        correspondenceOption.name = 'search-mode';
        correspondenceOption.value = 'correspondence';
        correspondenceOption.checked = mode === 'correspondence';
        correspondenceLabel.appendChild(correspondenceOption);
        correspondenceLabel.appendChild(document.createTextNode('From or to this address only'));
        form.appendChild(correspondenceLabel);

        var explanation = document.createElement('p');
        explanation.textContent = 'All mentions includes addresses in message bodies. From or to searches sender and recipient fields.';
        form.appendChild(explanation);

        var actions = document.createElement('div');
        actions.className = 'actions';
        var cancel = document.createElement('button');
        cancel.value = 'cancel';
        cancel.textContent = 'Cancel';
        var save = document.createElement('button');
        save.value = 'save';
        save.textContent = 'Save';
        actions.appendChild(cancel);
        actions.appendChild(save);
        form.appendChild(actions);
        dialog.appendChild(form);

        dialog.addEventListener('close', function() {
            if (dialog.returnValue === 'save') {
                setSearchMode(correspondenceOption.checked ? 'correspondence' : 'all');
            }
            dialog.remove();
        });
        document.body.appendChild(dialog);
        dialog.showModal();
    }

    // Search using the saved mode, with the broad address search as the default.
    function searchForEmail(email) {
        if (typeof email !== 'string' || !email.trim()) return;

        email = email.trim();
        var searchInput = document.querySelector('input[name="q"]');
        var searchButton = document.querySelector('button[aria-label="Search mail"]');

        if (searchInput && searchButton) {
            searchInput.value = getSearchMode() === 'correspondence'
                ? '(from:' + email + ' OR to:' + email + ')'
                : email;
            searchButton.click();
        }
    }

    // Delegate icon clicks, keyboard activation and the options gesture.
    function handleIconAction(event, configure) {
        var icon = event.target.closest('.email_search_icon');
        if (!icon) return;

        event.stopPropagation();
        event.preventDefault();

        var email = icon.getAttribute('email');

        if (window.self === window.top) {
            if (configure) showSearchOptions();
            else searchForEmail(email);
        } else {
            window.parent.postMessage(configure ? 'configureEmailSearch' : 'searchForEmail=' + email, '*');
        }
    }

    document.addEventListener('click', function(event) {
        handleIconAction(event, event.shiftKey);
    });
    document.addEventListener('contextmenu', function(event) {
        handleIconAction(event, true);
    });
    document.addEventListener('keydown', function(event) {
        if (event.key === 'Enter' || event.key === ' ') {
            handleIconAction(event, event.shiftKey);
        }
    });

    // Listen for messages from iframe (hovercard)
    if (window.self === window.top) {
        window.addEventListener('message', function(event) {
            if (event.origin === 'https://contacts.google.com' && typeof event.data === 'string') {
                if (event.data === 'configureEmailSearch') {
                    showSearchOptions();
                } else if (event.data.indexOf('searchForEmail=') === 0) {
                    searchForEmail(event.data.slice('searchForEmail='.length));
                }
            }
        });
    }

})();
