import { CONFIG } from "../config.js";
import { icon } from "./icons.js";
import { copyWithToast } from "./share.js";
import { t } from "../i18n.js";

/**
 * The contact menu of the toolbar: LinkedIn, the email address and a button copying it, from
 * CONFIG.SOCIAL. Always at hand, whatever boosters the visitor has opened: the cards with the
 * contact links are all in the same one.
 */
export class ContactMenu {
    constructor() {
        this.button = document.getElementById("contact-btn");
        this.menu = document.getElementById("contact-menu");
        this.build();

        this.button.addEventListener("click", () => this.toggle(this.menu.hidden));
        // A press anywhere else closes it.
        document.addEventListener("pointerdown", (e) => {
            if (!this.menu.hidden && !e.target.closest?.(".contact")) this.toggle(false);
        });
        // Tabbing out of it too.
        this.menu.parentElement.addEventListener("focusout", (e) => {
            if (e.relatedTarget && !e.relatedTarget.closest?.(".contact")) this.toggle(false);
        });
        // Before the binder hears it: Escape closes the menu alone.
        window.addEventListener(
            "keydown",
            (e) => {
                if (e.key !== "Escape" || this.menu.hidden) return;
                e.stopImmediatePropagation();
                this.toggle(false);
                this.button.focus();
            },
            true
        );
    }

    build() {
        const { linkedin, email } = CONFIG.SOCIAL;
        const link = (entry, text) => {
            const a = document.createElement("a");
            a.href = entry.url;
            if (/^https?:/.test(entry.url)) {
                a.target = "_blank";
                a.rel = "noopener noreferrer";
            }
            a.append(icon(entry.icon), ` ${text}`);
            return a;
        };
        const copy = document.createElement("button");
        copy.type = "button";
        copy.append(icon("copy"), ` ${t("contact.copy")}`);
        copy.addEventListener("click", () => {
            copyWithToast(email.copy, t("contact.copied"));
            this.toggle(false);
            this.button.focus();
        });
        this.menu.replaceChildren(link(linkedin, linkedin.label), link(email, email.copy), copy);
    }

    toggle(open) {
        this.menu.hidden = !open;
        this.button.setAttribute("aria-expanded", String(open));
        if (open) this.menu.querySelector("a").focus({ preventScroll: true });
    }
}
