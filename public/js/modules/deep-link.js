import { CONFIG } from "../config.js";
import { findSlug } from "./card-renderer.js";
import { Collection } from "./collection.js";
import { PageHistory } from "./page-history.js";
import { linkTo, shareLink } from "./share.js";
import { showToast } from "./toast.js";
import { t } from "../i18n.js";

const OWNER = "Antoine Kim";

/**
 * antoine.kim/#projects opens the deck on the Projects card, #kimpay on a card of After Hours
 * (adding that set to the collection if needed), #after-hours on that whole set alone, and the
 * hash follows the card in front so the address bar is always a link to what is on screen, as
 * does the title of the tab. The hash is replaced, not pushed (page-history.js): cycling five
 * cards must not take five presses of Back to leave the site. The share buttons (of a card, of
 * a set) hand out these same links.
 */
export class DeepLink {
    /**
     * The set and card named by the current hash, or null. A set's id names the set itself
     * (`whole`), from its first card. A secret set stays secret until the visitor has
     * unlocked it: a link to it, or to its cards, opens nothing.
     */
    static fromHash() {
        let slug;
        try {
            slug = decodeURIComponent(window.location.hash.slice(1));
        } catch {
            return null; // Not a valid encoding (#%): it names nothing.
        }
        if (!slug) return null;
        const set = CONFIG.SETS.find((s) => s.id === slug);
        const target = findSlug(slug) || (set && { set, index: 0, whole: true });
        return target && Collection.isAvailable(target.set) ? target : null;
    }

    /**
     * The hash names no card, or one still secret: drop it from the address, and say so rather
     * than show another card without a word.
     */
    static notFound() {
        PageHistory.setHash("");
        PageHistory.restore();
        showToast(t("link.notFound"));
    }

    constructor(deckManager) {
        const siteTitle = document.title;
        const nameTab = (card) => {
            document.title =
                card.slug === "profile" ? siteTitle : `${card.header.name} · ${OWNER}`;
        };
        document.addEventListener("deck-change", (e) => {
            if (e.detail.initial) return;
            const card = deckManager.cardData[e.detail.index];
            if (!card?.slug) return;
            PageHistory.setHash(card.slug);
            nameTab(card);
        });
        // Come by a link: the deck announced that card before this listener existed.
        const first = deckManager.cardData[deckManager.activeIndex];
        if (first?.slug && window.location.hash === `#${first.slug}`) nameTab(first);

        // A hash typed or pasted into the address bar of an open tab, or a link on a card.
        window.addEventListener("hashchange", () => {
            // Going back over a view closed by itself: the page has put the right hash back.
            if (!window.location.hash || window.location.hash === PageHistory.hash) return;
            const target = DeepLink.fromHash();
            if (!target) {
                PageHistory.restore();
                showToast(t("link.notFound"));
                return;
            }
            PageHistory.accept();
            // The deck is what the link shows: the binder makes way.
            PageHistory.closeAll();
            if (target.whole) deckManager.showSet(target.set);
            else deckManager.showCard(target.set, target.index);
        });

        // The signature points at the profile card, and does nothing by itself when the address
        // names that card already.
        document.querySelector(".signature")?.addEventListener("click", (e) => {
            if (window.location.hash !== e.currentTarget.hash) return;
            const { set, index } = DeepLink.fromHash();
            PageHistory.closeAll();
            deckManager.showCard(set, index);
        });

        // A share button: a card's (tcg-card.js), a set's (collection drawer, binder).
        document.addEventListener("share-link", (e) => {
            const { hash, title } = e.detail;
            shareLink({ url: linkTo(hash), title: `${title} · ${OWNER}` });
        });
    }
}
