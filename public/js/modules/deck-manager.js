import { CONFIG } from "../config.js";
import { Utils } from "./utils.js";
import { SwirlBackground } from "./swirl-background.js";
import { CardRenderer, setCards } from "./card-renderer.js";
import { Collection } from "./collection.js";

/** A dark shade of a brand's hue (#rrggbb): 22% of it over near black, as another #rrggbb. */
function darkShade(brand) {
    const channels = brand.match(/^#(..)(..)(..)$/);
    if (!channels) return "";
    const mix = (hex) => Math.round(parseInt(hex, 16) * 0.22 + 5 * 0.78);
    return `#${channels.slice(1).map((hex) => mix(hex).toString(16).padStart(2, "0")).join("")}`;
}

export class DeckManager {
    constructor() {
        this.isAnimating = false;
        this.isDragging = false;
        this.isBinderOpen = false;
        this.isDrawerOpen = false;
        // The opaque loader is over the page (setCovered): nothing animated under it shows.
        this.isCovered = false;
        // A card taken out of a binder pocket: while set, it follows the pointer and the
        // gyroscope instead of the front card (interactions.js).
        this.peekCard = null;
        this.swirlBackground = null;
        this.body = document.body;
        this.cards = [];
        // The deck is rotating by one card, and the steps asked for meanwhile (+ or -).
        this.isRotating = false;
        this.queued = 0;
        this.themeColor = document.querySelector('meta[name="theme-color"]');
        this.frontCard = null;
        this.hasAnnounced = false;
        this.deckContainer = document.getElementById("deck");
        this.renderer = new CardRenderer("deck");
        /** Sets whose booster is opened (entries of CONFIG.SETS, in config order). */
        this.opened = [];
        /** Id of the set the deck is narrowed to, or "all". */
        this.filter = "all";
        /** Card data dealt into the deck: every opened set in turn, or only the filtered one. */
        this.cardData = [];
    }

    /**
     * @param {object[]} opened Sets already in the collection. Empty while a booster intro is
     *     pending: the deck is dealt when the first pack is opened.
     * @param {{set: object, index: number, whole?: boolean}} [start] Card to show in front;
     *     `whole`: the deck narrowed to its set (a link to a set, deep-link.js).
     */
    init(opened, start = null) {
        this.opened = CONFIG.SETS.filter((set) => opened.includes(set));
        if (this.opened.length) Collection.save(this.opened);
        if (start?.whole) this.filter = start.set.id;
        this.deal(start);
        this.syncBackground();

        // A card just counted as seen loses its "new" badge.
        document.addEventListener("card-seen", (e) => {
            this.cards.find((card) => card.data.slug === e.detail.slug)?.dismissNew();
        });

        // Rotating a phone or resizing across the breakpoint must re-evaluate the background.
        Utils.mobileMql.addEventListener("change", () => this.syncBackground());
        Utils.reducedMotionMql.addEventListener("change", () =>
            this.syncBackground()
        );
    }

    /** Index in cardData of the card in front. */
    get activeIndex() {
        return Number(this.cards[0]?.dataset.index ?? 0);
    }

    /** Whether the booster of `set` has been opened. */
    has(set) {
        return this.opened.includes(set);
    }

    /** Index in cardData of the card `index` of `set`, or -1 when the filter hides it. */
    indexOf(set, index) {
        const first = this.cardData.findIndex((card) => card.setId === set.id);
        return first < 0 ? -1 : first + index;
    }

    /**
     * A booster was just opened: its cards join the collection, and the deck shows the whole
     * collection again, starting on the first new card.
     */
    addSet(set) {
        this.addSets([set]);
    }

    /** Several boosters at once, dealt in one go: the deck starts on the first card of the first. */
    addSets(sets) {
        sets.forEach((set) => this.collect(set));
        this.filter = "all";
        this.deal({ set: sets[0], index: 0 });
    }

    /** Narrow the deck to `set`, adding it to the collection if needed (a link to a set). */
    showSet(set) {
        this.collect(set);
        this.filter = set.id;
        this.deal();
    }

    collect(set) {
        if (this.has(set)) return;
        this.opened = CONFIG.SETS.filter((s) => s === set || this.opened.includes(s));
        Collection.save(this.opened);
    }

    /** Narrow the deck to one set (its id), or show them all ("all"). */
    setFilter(filter) {
        if (filter === this.filter || this.isAnimating || this.isDragging) return;
        this.filter = filter;
        this.deal();
    }

    /** Bring a card to the front, opening its set or switching the filter when needed. */
    showCard(set, index) {
        if (!this.has(set)) {
            this.addSet(set);
        } else if (this.indexOf(set, 0) < 0) {
            this.filter = set.id;
            this.deal({ set, index });
            return;
        }
        this.goTo(this.indexOf(set, index));
    }

    /**
     * Render the cards of the opened sets the filter lets through. Listeners hear
     * "deck-cards-change" before the "deck-change" of the new front card.
     */
    deal(start = null) {
        this.queued = 0;
        const sets = this.opened.filter(
            (set) => this.filter === "all" || set.id === this.filter
        );
        this.cardData = sets.flatMap((set) => setCards(set));
        const startIndex = start ? Math.max(0, this.indexOf(start.set, start.index)) : 0;
        this.renderer.render(this.cardData, startIndex);

        const cards = Array.from(this.deckContainer.querySelectorAll("tcg-card"));
        // The cards not looked at yet wear a "new" badge (seen-tracker.js takes it off).
        cards.forEach((card) => card.toggleAttribute("unseen", !Collection.hasSeen(card.data.slug)));
        this.cards = [...cards.slice(startIndex), ...cards.slice(0, startIndex)];
        this.frontCard = null;
        document.dispatchEvent(
            new CustomEvent("deck-cards-change", {
                detail: { opened: this.opened, filter: this.filter },
            })
        );
        this.updatePositions();
    }

    /** The collection drawer is over the deck, which shows through its veil. */
    setDrawerOpen(open) {
        this.isDrawerOpen = open;
        this.syncBackground();
    }

    /** Fetch the pictures still waiting: the scrubber can jump to any card. */
    loadImages() {
        this.cards.forEach((card) => card.loadImage());
    }

    setBinderOpen(open) {
        this.isBinderOpen = open;
        this.queued = 0;
        this.body.classList.toggle("binder-active", open);
        // The deck stays in the DOM behind the binder; nothing in it may take focus meanwhile.
        this.deckContainer.inert = open;
        this.syncBackground();
    }

    /** @param {{thrown?: boolean}} [options] thrown: the visitor threw the card before away. */
    updatePositions({ thrown = false } = {}) {
        this.cards.forEach((card, index) => {
            card.dataset.pos = index;
            card.style.setProperty(
                "--stack-depth",
                Math.min(index, CONFIG.MAX_STACK_DEPTH)
            );
            card.toggleAttribute("data-behind", index > CONFIG.MAX_STACK_DEPTH);
            card.style.transform = "";
            card.classList.remove("slide-out", "from-back");
            // Cards behind are drawn but out of reach: no focus, no screen reader.
            card.inert = index !== 0;
            if (index !== 0) card.flipped = false;
            // The pictures about to show, either way round.
            if (index <= CONFIG.MAX_STACK_DEPTH || index === this.cards.length - 1) card.loadImage();
        });

        const front = this.cards[0];
        if (!front) return;

        this.updateBackground(front);

        if (front !== this.frontCard) {
            const initial = !this.hasAnnounced;
            this.hasAnnounced = true;
            this.frontCard = front;
            document.dispatchEvent(
                new CustomEvent("deck-change", {
                    detail: {
                        card: front,
                        index: Number(front.dataset.index),
                        total: this.cards.length,
                        initial,
                        thrown,
                    },
                })
            );
        }
    }

    /**
     * Page background behind `card`: the colour of its rarity for a rare or gold card, else its
     * theme colour, or a dark shade of its brand hue.
     */
    updateBackground(card) {
        const theme = card.getAttribute("theme");
        const rarity = card.getAttribute("rarity");
        const brand = card.data?.brand;
        // Colours live in :root so CSS and JS cannot drift apart.
        const styles = getComputedStyle(document.documentElement);

        let color = "";
        if (rarity) color = styles.getPropertyValue(`--bg-${rarity}`).trim();
        else if (!theme && brand) color = darkShade(brand);
        else color = styles.getPropertyValue(`--bg-${theme}`).trim();
        color ||= styles.getPropertyValue("--bg-default").trim();
        this.body.style.backgroundColor = color;
        // The bars of a phone's browser follow the page.
        if (this.themeColor) this.themeColor.content = color;

        // The rarity also lights the room (base.css) and colours the swirl.
        if (rarity) this.body.dataset.rarity = rarity;
        else delete this.body.dataset.rarity;
        this.swirlBackground?.setTheme(this.backgroundTheme(card));
    }

    /** Swirl colours for `card`: its rarity's, else its theme's. */
    backgroundTheme(card) {
        return card?.getAttribute("rarity") || card?.getAttribute("theme") || "default";
    }

    /**
     * Asked again while the deck is already turning, the step is kept for right after.
     * @param {number} direction 1 sends the front card to the back, -1 brings the back one forward.
     * @param {{repeat?: boolean}} [options] repeat: from a key held down, which is not kept.
     */
    rotateCards(direction = 1, { repeat = false } = {}) {
        if (this.isRotating && !repeat) this.queued += direction >= 0 ? 1 : -1;
        if (this.isAnimating || this.isBinderOpen || this.isDragging) return;
        if (this.cards.length < 2) return;

        this.isAnimating = true;
        this.isRotating = true;

        // Both directions play the same move: the card that has to change ends drops out
        // of the stack, then climbs back in at the other end.
        const forward = direction >= 0;
        const moving = forward
            ? this.cards[0]
            : this.cards[this.cards.length - 1];

        moving.classList.add("slide-out");
        if (!forward) moving.classList.add("from-back");

        this.whenSettled(moving, () => {
            // Rotate the array instead of moving DOM elements
            if (forward) this.cards.push(this.cards.shift());
            else this.cards.unshift(this.cards.pop());
            this.updatePositions();
        });
    }

    /** The steps asked for during a rotation: one is played, several are a jump. */
    playQueue() {
        const steps = this.queued;
        this.queued = 0;
        if (!steps || this.isBinderOpen || this.isCovered) return;
        if (Math.abs(steps) === 1) {
            this.rotateCards(steps);
            return;
        }
        const total = this.cards.length;
        const at = ((steps % total) + total) % total;
        this.goTo(Number(this.cards[at].dataset.index), { instant: true });
    }

    /**
     * Bring the card at `index` (in cardData) to the front. Neighbours use the regular
     * rotation; a longer jump reorders the stack in one go and lets the CSS transitions run.
     * @param {{instant?: boolean}} [options] instant: reorder without any motion, for the
     *     scrubber, which calls this on every pointer move.
     */
    goTo(index, { instant = false } = {}) {
        if (this.isAnimating || this.isBinderOpen || this.isDragging) return;

        const pos = this.cards.findIndex(
            (card) => Number(card.dataset.index) === index
        );
        if (pos <= 0) return;
        if (instant) {
            this.cards = [...this.cards.slice(pos), ...this.cards.slice(0, pos)];
            this.cards.forEach((card) => card.classList.add("no-transition"));
            this.updatePositions();
            void this.deckContainer.offsetWidth;
            this.cards.forEach((card) => card.classList.remove("no-transition"));
            return;
        }
        if (pos === 1) return this.rotateCards(1);
        if (pos === this.cards.length - 1) return this.rotateCards(-1);

        this.isAnimating = true;
        this.cards = [...this.cards.slice(pos), ...this.cards.slice(0, pos)];
        this.updatePositions();
        setTimeout(() => {
            this.isAnimating = false;
        }, CONFIG.ANIMATION_DELAY + CONFIG.ANIMATION_BUFFER);
    }

    /**
     * Send the dragged front card flying along the drag direction, then park it at the back.
     */
    throwCard(card, dx, dy) {
        this.isAnimating = true;

        const dist = Math.hypot(dx, dy) || 1;
        const reach = Math.hypot(window.innerWidth, window.innerHeight);
        const ux = dx / dist;
        const uy = dy / dist;

        card.classList.remove("is-dragging");
        card.classList.add("thrown");
        card.style.transform = `translate3d(${ux * reach}px, ${uy * reach}px, 0) rotate(${ux * 30}deg)`;

        this.whenSettled(card, () => {
            card.classList.remove("thrown");
            card.classList.add("no-transition");
            this.cards.push(this.cards.shift());
            this.updatePositions({ thrown: true });
            void card.offsetWidth;
            card.classList.remove("no-transition");
        });
    }

    /**
     * transitionend never arrives under reduced motion or in a background tab, so the
     * fallback timer is what actually guarantees the deck never gets stuck.
     */
    whenSettled(card, done) {
        let settled = false;

        const finish = () => {
            if (settled) return;
            settled = true;
            card.removeEventListener("transitionend", onEnd);
            clearTimeout(fallback);

            done();

            setTimeout(() => {
                this.isAnimating = false;
                this.isRotating = false;
                this.playQueue();
            }, CONFIG.ANIMATION_BUFFER);
        };

        const onEnd = (e) => {
            if (e.target === card && e.propertyName === "transform") finish();
        };
        card.addEventListener("transitionend", onEnd);

        const fallback = setTimeout(
            finish,
            CONFIG.ANIMATION_DELAY + CONFIG.ANIMATION_BUFFER
        );
    }

    setCovered(covered) {
        this.isCovered = covered;
        this.syncBackground();
    }

    // Single decision point for whether the animated background should be running.
    syncBackground() {
        const wanted =
            !this.isBinderOpen &&
            !this.isCovered &&
            !Utils.isMobile() &&
            !Utils.prefersReducedMotion();

        if (wanted && !this.swirlBackground) {
            this.swirlBackground = SwirlBackground.create("canvas-background");
            this.swirlBackground?.setTheme(this.backgroundTheme(this.cards[0]));
        }

        if (!this.swirlBackground) return;

        if (wanted && this.isDrawerOpen) this.swirlBackground.freeze();
        else if (wanted) this.swirlBackground.enable();
        else this.swirlBackground.disable();
    }
}
