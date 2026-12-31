import { CONFIG } from "./config.js";
import { DeckManager } from "./modules/deck-manager.js";
import { InteractionManager } from "./modules/interactions.js";
import { CardDrag } from "./modules/card-drag.js";
import { DeckNav } from "./modules/deck-nav.js";
import { DeepLink } from "./modules/deep-link.js";
import { BinderView } from "./modules/binder-view.js";
import { BoosterIntro } from "./modules/booster-intro.js";
import { CollectionDrawer } from "./modules/collection-drawer.js";
import { Collection } from "./modules/collection.js";
import { SeenTracker } from "./modules/seen-tracker.js";
import { GestureHint } from "./modules/gesture-hint.js";
import { ContactMenu } from "./modules/contact-menu.js";
import { showToast } from "./modules/toast.js";
import { icon } from "./modules/icons.js";
import { lang, setLang, t, translatePage } from "./i18n.js";
import "./components/tcg-card.js";

const LOADER_MIN_DISPLAY = 400;
const LOADER_MAX_WAIT = 3000;
const LOADER_FADE = 500;
// Below this width the toolbar leaves no room for the signature (base.css).
const SIGNATURE_FROM = 800;
// sessionStorage key: what was on screen when the visitor switched language.
const VIEW_KEY = "tcg-view";

/** Resolved once every stylesheet of index.html is in: the deck and the packs measure themselves. */
function stylesReady() {
    if ("styled" in document.documentElement.dataset) return Promise.resolve();
    return new Promise((resolve) =>
        document.addEventListener("styles-ready", resolve, { once: true })
    );
}

/** What was on screen before the page reloaded in the other language, once. */
function takeView() {
    try {
        const view = JSON.parse(sessionStorage.getItem(VIEW_KEY));
        sessionStorage.removeItem(VIEW_KEY);
        return view;
    } catch {
        return null; // Storage blocked, or nothing kept.
    }
}

/**
 * Resolve once the front card's image is on screen. Deliberately does not wait on
 * `document.fonts.ready`: that resolves only after third-party font CDNs answer.
 */
function heroImageReady() {
    const img = document
        .querySelector('tcg-card[data-pos="0"]')
        ?.shadowRoot?.querySelector(".card-image");

    if (!img || !img.getAttribute("src") || img.complete) return Promise.resolve();

    return new Promise((resolve) => {
        img.addEventListener("load", resolve, { once: true });
        img.addEventListener("error", resolve, { once: true });
    });
}

// The loader stays in the page, hidden: a booster left sealed opens in it later.
function hideLoader(loader, deckManager) {
    loader.classList.add("is-hidden");
    deckManager.setCovered(false);
    setTimeout(
        () => loader.querySelector(".skeleton-card")?.remove(),
        LOADER_FADE + 200
    );
}

/** Skeleton loader (return visits, reduced motion, deep links): gone once the hero is ready. */
function hideSkeletonWhenReady(loader, deckManager) {
    const timeout = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    return Promise.all([
        // Counted from the start of the page: it has been on screen since the first paint.
        timeout(Math.max(0, LOADER_MIN_DISPLAY - performance.now())),
        Promise.race([heroImageReady(), timeout(LOADER_MAX_WAIT)]),
    ]).then(() => hideLoader(loader, deckManager));
}

function start() {
    // 0. Swap the static icon placeholders for their inline SVG, put the markup in the
    // visitor's language, and offer the other one.
    document.querySelectorAll("[data-icon]").forEach((placeholder) => {
        placeholder.replaceWith(icon(placeholder.dataset.icon));
    });
    translatePage();
    // The toolbar's, and the lobby's on a first visit.
    const other = lang === "fr" ? "en" : "fr";
    document.querySelectorAll("#lang-btn, #booster-lang").forEach((btn) => {
        // Its name is written in the language it switches to.
        btn.lang = other;
        btn.addEventListener("click", () => {
            // The reload brings the same card back (its hash); this, the view around it.
            try {
                sessionStorage.setItem(
                    VIEW_KEY,
                    JSON.stringify({ filter: deckManager.filter, binder: binder.place })
                );
            } catch {
                // Storage blocked: the deck comes back, on the same card.
            }
            setLang(other);
        });
    });
    // Before anything reads it: on a first visit, every set is known already.
    Collection.initKnown();

    // 1-2. Deal the collection: the sets opened this session, plus the set of a card a deep
    // link points at. Without either (reduced motion), the first set; while the booster intro
    // is pending, nothing yet.
    const link = DeepLink.fromHash();
    const lost = !link && window.location.hash.length > 1;
    const view = takeView();
    const opened = Collection.read();
    const firstVisit = !opened.length;
    if (link && !opened.includes(link.set)) opened.push(link.set);
    if (!opened.length && !BoosterIntro.isPending()) opened.push(CONFIG.SETS[0]);
    const deckManager = new DeckManager();
    if (opened.some((set) => set.id === view?.filter)) deckManager.filter = view.filter;
    deckManager.init(opened, link);

    // 3. Initialize Interactions and the controls around the deck
    new InteractionManager(deckManager);
    new CardDrag(deckManager);
    new DeckNav(deckManager);
    new CollectionDrawer(deckManager);
    new DeepLink(deckManager);
    new ContactMenu();
    const binder = new BinderView(deckManager);
    new SeenTracker(deckManager);
    const gestureHint = new GestureHint(deckManager);

    // The holo foil only shows under a moving light, so each new front card gets one sweep.
    // Leafing through the deck passes dozens of them: only the one it stops on.
    let shineTimer = null;
    const shine = (card) => {
        clearTimeout(shineTimer);
        shineTimer = setTimeout(() => {
            if (card === deckManager.cards[0]) card.playShine();
        }, CONFIG.SHINE_DELAY);
    };
    document.addEventListener("deck-change", (e) => shine(e.detail.card));

    // 4. Hide the loading overlay: once a booster is opened, or once ready for the skeleton
    const loader = document.getElementById("app-loader");

    // The swirl waits under the opaque loader: drawn there, nobody would see it.
    deckManager.setCovered(true);

    const booster = new BoosterIntro(deckManager, loader);
    const lobby = BoosterIntro.isPending();
    // A link that names nothing: said at once over the boosters, or once the deck shows.
    if (lobby && lost) DeepLink.notFound();
    const ready = lobby
        ? booster.run()
        : hideSkeletonWhenReady(loader, deckManager);
    ready.then(() => {
        shine(deckManager.cards[0]);
        if (view?.binder) binder.open(null, view.binder);
        if (!lobby && lost) DeepLink.notFound();
        // Come straight to a card on a phone: nothing on screen says whose site it is.
        else if (link && firstVisit && window.innerWidth < SIGNATURE_FROM) showToast(t("signature"));
        // Once the light has swept the card, a word on how to handle it (first visit only).
        setTimeout(() => gestureHint.show(), CONFIG.SHINE_DELAY + 900);
    });
}

// "ready" shows the page and ends the safety net of index.html; "failed" shows the plain version.
stylesReady()
    .then(start)
    .then(
        () => (document.documentElement.dataset.app = "ready"),
        (err) => {
            document.documentElement.dataset.app = "failed";
            console.error(err);
        }
    );
