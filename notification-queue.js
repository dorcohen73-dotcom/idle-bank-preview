// Central coordinator for automatic (non-user-initiated) pop-ups: language modal,
// offline earnings, daily login reward, weekly reward, random events.
// Ensures they show one at a time instead of stacking on first load.
(function () {
    const PRIORITY = { CRITICAL: 0, IMPORTANT: 1, CASUAL: 2 };
    const POLL_MS = 1200;
    const BREATHE_MS = 15000;

    const queue = [];
    let activeId = null;
    let quietUntil = 0; // timestamp before which no new pop-up may be shown, even if one is requested
    let pollTimer = null;
    // Named holds: while any hold is active, nothing is shown (requests still queue up).
    // Used by the first-time experience so the offline / daily-login / weekly pop-ups
    // wait until the welcome screen and tutorial are finished instead of covering them.
    const holds = new Set();

    function isAnyModalOpen() {
        return !!document.querySelector('.modal-overlay.active');
    }

    function schedulePoll(delay) {
        if (pollTimer) return;
        pollTimer = setTimeout(() => {
            pollTimer = null;
            tryProcessNext();
        }, delay || POLL_MS);
    }

    function tryProcessNext() {
        if (activeId) return;
        if (queue.length === 0) return;
        if (holds.size > 0) return; // release() re-triggers processing

        const remainingQuiet = quietUntil - Date.now();
        if (remainingQuiet > 0) { schedulePoll(remainingQuiet); return; }
        if (isAnyModalOpen()) { schedulePoll(POLL_MS); return; }

        queue.sort((a, b) => a.priority - b.priority);
        const next = queue.shift();
        activeId = next.id;
        next.showFn();
    }

    // Request to show a pop-up identified by `id`. `showFn` must itself add the
    // 'active' class to the relevant .modal-overlay once it's this item's turn.
    // opts.dropIfBusy: silently drop instead of queueing (for low-value/casual pop-ups
    // whose content would go stale if shown minutes later, e.g. random events).
    function request(id, priority, showFn, opts) {
        opts = opts || {};
        if (activeId === id) return false;
        if (queue.some(q => q.id === id)) return false;
        if (opts.dropIfBusy && (holds.size > 0 || activeId !== null || queue.length > 0 || isAnyModalOpen() || Date.now() < quietUntil)) return false;

        queue.push({ id, priority, showFn });
        tryProcessNext();
        return true;
    }

    // Called whenever a tracked modal-overlay loses its 'active' class, so the
    // queue can move on to the next item. Wired generically via MutationObserver
    // in ui-events.js — no need to call this manually from individual close handlers.
    // Sets a quiet window that applies to ANY subsequent request (even ones that
    // arrive fresh during the window), not just whatever was already queued.
    function notifyClosed(id) {
        if (activeId !== id) return;
        activeId = null;
        quietUntil = Date.now() + BREATHE_MS;
        schedulePoll(BREATHE_MS);
    }

    function hold(key) {
        holds.add(key);
    }

    function release(key) {
        if (!holds.delete(key)) return;
        if (holds.size === 0) schedulePoll(600);
    }

    function isHeld() {
        return holds.size > 0;
    }

    window.NotificationQueue = { PRIORITY, request, notifyClosed, hold, release, isHeld };
})();
