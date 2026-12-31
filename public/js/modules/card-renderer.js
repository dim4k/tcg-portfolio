import { CONFIG } from "../config.js";
import { Utils } from "./utils.js";
import { localizeCard, localizeProject, localizeSet, t } from "../i18n.js";

const pad = (n, width) => String(n).padStart(width, "0");

/** Collector number as printed on a real card: 003/005. */
export function setLabel(index, total, code = "") {
    const width = Math.max(String(total).length, code ? 2 : 3);
    const number = `${pad(index + 1, width)}/${pad(total, width)}`;
    return code ? `${code} ${number}` : number;
}

/** `card` with the {years} of its main text counted from the start of the career. */
function withYears(card) {
    const row1 = card.body?.row1;
    if (!row1?.desc?.includes("{years}")) return card;
    const years = Utils.calculateYearsSince(CONFIG.CAREER_START_DATE);
    const desc = row1.desc.replace("{years}", years);
    return { ...card, body: { ...card.body, row1: { ...row1, desc } } };
}

/**
 * Card data for every card of a set, in the visitor's language; projects are printed in the
 * same shape as `cards`. Each card also carries `setId`, since the deck mixes the cards of
 * several sets.
 */
export function setCards(set) {
    if (set.cards) {
        return set.cards.map((data, index) => ({
            ...withYears(localizeCard(set, data)),
            setId: set.id,
            setLabel: setLabel(index, set.cards.length, set.code),
        }));
    }

    const projects = Object.entries(set.projects);
    const total = projects.length;

    return projects.map(([key, entry], index) => {
        const project = localizeProject(set, key, entry);
        const links = [];
        if (project.demo) {
            links.push({
                url: project.demo,
                icon: "up-right-from-square",
                label: t("card.demo"),
                brand: project.brand,
            });
        }
        if (project.source) {
            links.push({
                url: project.source,
                icon: "code",
                label: t("card.source"),
                brand: project.brand,
            });
        }

        return {
            id: `${set.code}-${key}`,
            setId: set.id,
            slug: project.slug,
            brand: project.brand,
            rarity: project.rarity,
            // The year it started in the corner; its number is in the footer already.
            header: {
                stage: localizeSet(set).name,
                name: project.label,
                hpLabel: project.year ? t("card.since") : "",
                hpValue: project.year ? String(project.year) : "",
            },
            ...(project.image ? { image: project.image } : { art: { icon: project.icon } }),
            body: {
                row1: {
                    title: project.desc,
                    desc: project.about || "",
                    icon: project.icon,
                },
                row2: { title: t(project.demo ? "card.tryIt" : "card.seeCode"), links },
            },
            footer: {
                text: project.language
                    ? t("card.builtWith", { language: project.language })
                    : t("card.privateSource"),
            },
            setLabel: setLabel(index, total, set.code),
        };
    });
}

/** The set and card a URL hash names, e.g. #kimpay, or null. */
export function findSlug(slug) {
    for (const set of CONFIG.SETS) {
        const index = setCards(set).findIndex((card) => card.slug === slug);
        if (index >= 0) return { set, index };
    }
    return null;
}

export class CardRenderer {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
    }

    /**
     * @param {object[]} cards Card data, from setCards().
     * @param {number} startIndex Card shown in front first (a deep link may ask for one).
     */
    render(cards, startIndex = 0) {
        if (!this.container) return;

        this.container
            .querySelectorAll("tcg-card")
            .forEach((card) => card.remove());

        const total = cards.length;
        const fragment = document.createDocumentFragment();
        cards.forEach((cardData, index) => {
            const cardElement = document.createElement("tcg-card");
            // Position first: rendering reads it to decide the image loading priority.
            cardElement.dataset.pos = (index - startIndex + total) % total;
            cardElement.dataset.index = index;
            // Its picture waits until the card comes near the front (DeckManager.updatePositions).
            cardElement.deferImage = true;
            cardElement.data = cardData;
            fragment.appendChild(cardElement);
        });
        this.container.appendChild(fragment);
    }
}
