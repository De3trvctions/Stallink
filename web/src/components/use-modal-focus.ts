"use client";

import { useEffect, useEffectEvent, useRef } from "react";

const focusable = [
  "a[href]",
  "button:not(:disabled)",
  "input:not(:disabled)",
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  "summary",
  "[tabindex]",
].join(",");

export function useModalFocus<T extends HTMLElement>(open: boolean, onClose: () => void) {
  const ref = useRef<T>(null);
  const close = useEffectEvent(onClose);

  useEffect(() => {
    if (!open || !ref.current) return;
    const dialog = ref.current;

    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const background: HTMLElement[] = [];
    for (let node: HTMLElement = dialog; node.parentElement; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling !== node && sibling instanceof HTMLElement && !sibling.inert) {
          sibling.inert = true;
          background.push(sibling);
        }
      }
      if (node.parentElement === document.body) break;
    }
    document.body.style.overflow = "hidden";

    function getFocusable() {
      return Array.from(dialog.querySelectorAll<HTMLElement>(focusable)).filter(
        (element) => element.tabIndex >= 0 && element.getClientRects().length > 0 &&
          getComputedStyle(element).visibility !== "hidden" && !element.matches(":disabled"),
      );
    }

    const hadTabIndex = dialog.hasAttribute("tabindex");
    if (!hadTabIndex) dialog.tabIndex = -1;
    const fields = getFocusable();
    const initial = fields.find((element) => element.hasAttribute("data-modal-autofocus")) ?? fields[0] ?? dialog;
    initial.focus({ preventScroll: true });

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab") return;
      const fields = getFocusable();
      const first = fields[0];
      const last = fields.at(-1);
      const focused = document.activeElement;
      if (!first || !last) {
        event.preventDefault();
        dialog.focus();
      } else if (focused === dialog || !dialog.contains(focused) ||
        (event.shiftKey ? focused === first : focused === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (!hadTabIndex) dialog.removeAttribute("tabindex");
      for (const sibling of background) sibling.inert = false;
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [open]);

  return ref;
}
