// How long the toast stays up.
const TOAST_DURATION = 4500;
// The time for a screen reader to notice the status emptied, before the new text.
const ANNOUNCE_DELAY = 60;

/**
 * A short message at the top of the screen. It is read out by screen readers from a status of
 * its own, always in the page: one shown already filled would often be missed.
 */
export function showToast(text) {
    const toast = document.getElementById("toast");
    const status = document.getElementById("toast-status");
    if (!toast || !status) return;

    // Everything outside an open modal dialog is inert, and under its backdrop: the message
    // moves into the dialog, and back out when it closes.
    const dialog = document.querySelector("dialog[open]");
    const host = dialog ?? document.body;
    if (toast.parentElement !== host) host.append(toast, status);
    dialog?.addEventListener("close", () => document.body.append(toast, status), { once: true });

    status.textContent = "";
    clearTimeout(showToast.statusTimer);
    showToast.statusTimer = setTimeout(() => (status.textContent = text), ANNOUNCE_DELAY);

    toast.textContent = text;
    toast.hidden = false;
    toast.classList.remove("is-leaving");
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => {
        toast.classList.add("is-leaving");
        showToast.timer = setTimeout(() => (toast.hidden = true), 400);
    }, TOAST_DURATION);
}
