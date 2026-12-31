/**
 * The address bar and the Back button.
 *
 * The hash follows the card in front: it is replaced, not pushed, a moment after the card
 * settles, so leafing through the deck writes it once. A full-screen view opened over the deck
 * (the binder, a card out of its pocket, a booster) adds one entry to the history, so that the
 * phone's Back closes it instead of leaving the site.
 */

// Leafing through the deck with the scrubber passes dozens of cards: only the last one counts.
const WRITE_DELAY = 150;

/** Views open over the deck, the top one last, each closed by its `close`. */
const views = [];
// Entries of ours in the history: one per view, once reconcile() has run.
let entries = 0;
// A history.go() of ours is on its way.
let travelling = false;
let reconcileTimer = null;
let writeTimer = null;
// The hash the address bar should show, "#..." or "".
let current = window.location.hash;

// A reload keeps the entry's state, but no view is open any more.
if (window.history.state?.view) window.history.replaceState(null, "");

function write() {
    clearTimeout(writeTimer);
    if (travelling || window.location.hash === current) return;
    const bare = window.location.pathname + window.location.search;
    window.history.replaceState(window.history.state, "", current || bare);
}

/** As many entries of ours as there are views open. */
function reconcile() {
    if (travelling) return;
    if (entries > views.length) {
        travelling = true;
        window.history.go(views.length - entries);
        return;
    }
    // The entry left underneath must name the card in front already.
    if (entries < views.length) write();
    while (entries < views.length) {
        entries += 1;
        window.history.pushState({ view: entries }, "");
    }
}

// Once everything of this turn has run: a view closed to open another keeps its entry.
function scheduleReconcile() {
    clearTimeout(reconcileTimer);
    reconcileTimer = setTimeout(reconcile);
}

window.addEventListener("popstate", (e) => {
    entries = e.state?.view ?? 0;
    const ours = travelling;
    travelling = false;
    // The entry underneath still names the card that was in front before the view opened.
    if (ours) write();
    else while (views.length > entries) views.pop().close();
    scheduleReconcile();
});

export const PageHistory = {
    /**
     * A view opened over the deck. `close` is called when Back closes it.
     * @returns {object} The view, to hand to closed() when it closes by itself.
     */
    opened(close) {
        const view = { close };
        views.push(view);
        scheduleReconcile();
        return view;
    },

    closed(view) {
        const at = views.indexOf(view);
        if (at < 0) return;
        views.splice(at, 1);
        scheduleReconcile();
    },

    /** Close every view, for a link to a card followed from one of them. */
    closeAll() {
        while (views.length) views.pop().close();
        // Following a link has added an entry of its own over ours.
        entries = window.history.state?.view ?? 0;
        scheduleReconcile();
    },

    /** The hash the page put in the address bar itself. */
    get hash() {
        return current;
    },

    /** Name the card in front in the address bar. */
    setHash(slug) {
        current = slug ? `#${slug}` : "";
        clearTimeout(writeTimer);
        writeTimer = setTimeout(write, WRITE_DELAY);
    },

    /** A hash typed, pasted or followed from a link: it is the current one from now on. */
    accept() {
        clearTimeout(writeTimer);
        current = window.location.hash;
    },

    /** Put back the current hash at once, over one that names nothing. */
    restore() {
        write();
    },
};
