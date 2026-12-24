import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

const GAP = 6;
const MARGIN = 8;
/** Rough height used only to decide whether to flip above the trigger. */
const ESTIMATE = 480;

/**
 * Rows DropMenu treats as keyboard-navigable. The app draws menu rows in three
 * shapes — real `[role=menuitem*]` buttons, plain `.menu-item` buttons, and
 * `.menu-swatch` colour buttons — so the selector has to cover all of them
 * rather than assume the ARIA roles are there yet.
 */
const ITEM_SELECTOR =
  '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], .menu-item, .menu-swatch';

/** Native controls inside a menu (the board-order select) must keep real mouse behaviour. */
const FORM_CONTROL = "select, input, textarea, label, option";

/**
 * A trigger plus a popover.
 *
 * The popover is portalled out of the component tree and positioned against the
 * viewport. That is not decoration: menus used to be absolutely positioned
 * children of the header row and of cards, which are separate stacking contexts
 * (`z-index: 1` on their content), so a `z-index` on the popover could not lift
 * it above the next row or the next card — Paper/Ink/Carbon rendered behind the
 * Sort field, and a card's menu behind the card below it.
 *
 * The portal target is the `.desk` element rather than `body` so the popover
 * still inherits the active skin's CSS variables (paper colour, grain, ink).
 *
 * Keyboard and focus (FB-38), following the W3C ARIA Authoring Practices for a
 * menu:
 *  - opening from the keyboard puts focus on the first enabled row;
 *  - Up/Down rove between rows, Home/End jump, one row is tabbable at a time;
 *  - Escape closes and returns focus to the trigger;
 *  - Tab closes and hands focus back to the trigger instead of walking the
 *    document (the portal is the last child of `.desk`, so a raw Tab order ran
 *    through the header, the hidden file inputs and every modal wrapper first).
 * Mouse clicks deliberately do *not* move focus: the popover swallows `mousedown`
 * outside form controls, so the editor keeps its selection and the caret line.
 */
export function DropMenu({
  label,
  items,
  align,
  className,
  ariaLabel,
  title,
  popoverClass,
  estimate,
  disabled,
}: {
  label: ReactNode;
  items: ReactNode;
  align?: "end" | "up" | "up-end";
  className?: string;
  ariaLabel?: string;
  title?: string;
  /** Extra class on the portalled popover, for menus that need their own size (FB-42). */
  popoverClass?: string;
  /** Height assumed when deciding to open upwards; pass the real measured height where it matters. */
  estimate?: number;
  /** A disabled trigger must not open a menu of dead rows (the toolbar chips need this). */
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({});
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  /** Only a keyboard-opened menu takes focus; a mouse-opened one leaves it on the editor. */
  const keyboardOpen = useRef(false);

  const place = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Measure the open popover: a card in the left column is narrower than some
    // menus, so right-aligning against it can push the left edge off-screen (and
    // under a browser's vertical sidebar). Clamp against the real size.
    const width = popoverRef.current?.offsetWidth ?? 0;
    const height = popoverRef.current?.offsetHeight ?? 0;
    const below = vh - rect.bottom - GAP - MARGIN;
    const above = rect.top - GAP - MARGIN;
    const needed = height || (estimate ?? ESTIMATE);
    const flipUp = align === "up" || align === "up-end" || (below < needed && above > below);
    const toEnd = align === "end" || align === "up-end";

    const next: CSSProperties = { position: "fixed" };
    if (flipUp) {
      const bottom = vh - rect.top + GAP;
      // Keep the top edge inside the viewport when the menu is tall.
      next.bottom = Math.min(bottom, Math.max(MARGIN, vh - MARGIN - needed));
    } else {
      // Keep the bottom edge inside the viewport when the menu is tall.
      next.top = Math.min(rect.bottom + GAP, Math.max(MARGIN, vh - MARGIN - needed));
    }

    if (width > 0) {
      const desiredLeft = toEnd ? rect.right - width : rect.left;
      next.left = Math.min(Math.max(MARGIN, desiredLeft), Math.max(MARGIN, vw - width - MARGIN));
    } else if (toEnd) {
      next.right = Math.max(MARGIN, vw - rect.right);
    } else {
      next.left = Math.max(MARGIN, rect.left);
    }
    setStyle(next);
  }, [align, estimate]);

  /** Enabled, visible rows, in DOM order. */
  const rows = useCallback(
    () =>
      Array.from(popoverRef.current?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? []).filter(
        // `offsetParent` is null for anything inside a `position: fixed` subtree,
        // which a popover is — measured rects are the portable visibility test.
        (el) => !el.hasAttribute("disabled") && el.getClientRects().length > 0,
      ),
    [],
  );

  /** Focus a row and make it the only tabbable one, so the menu is a single tab stop. */
  const focusRow = useCallback(
    (index: number) => {
      const list = rows();
      if (!list.length) return;
      const clamped = Math.min(Math.max(index, 0), list.length - 1);
      list.forEach((el, i) => {
        el.tabIndex = i === clamped ? 0 : -1;
      });
      list[clamped].focus();
    },
    [rows],
  );

  useLayoutEffect(() => {
    if (!open) return;
    place();
    // A keyboard-opened menu owns focus from the first row; a mouse-opened one
    // must not steal it from the editor (that is what drops the selection).
    if (keyboardOpen.current) focusRow(0);
    const onResize = () => place();
    // Any scroll outside the menu moves the trigger away from the fixed
    // popover, so the menu closes instead of drifting. Scrolling inside the
    // menu itself is its own business.
    const onScroll = (event: Event) => {
      if (popoverRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, place, focusRow]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      // Return focus to the control that opened the menu (APG: dismissal focus).
      buttonRef.current?.focus();
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const closeAndRestore = useCallback(() => {
    setOpen(false);
    keyboardOpen.current = false;
  }, []);

  const host =
    typeof document === "undefined" ? null : (buttonRef.current?.closest(".desk") ?? document.body);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={className ?? "tool"}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={ariaLabel}
        title={title}
        disabled={disabled}
        onMouseDown={(event) => {
          // Keep the editor's selection alive when a menu is opened by mouse,
          // the same guard `Keep` uses for the direct toolbar buttons.
          const el =
            event.target instanceof Element ? event.target : (event.target as Node | null)?.parentElement ?? null;
          if (el?.closest(FORM_CONTROL)) return;
          event.preventDefault();
        }}
        onKeyDown={(event) => {
          if (
            event.key === "ArrowDown" ||
            event.key === "ArrowUp" ||
            event.key === "Enter" ||
            event.key === " "
          ) {
            keyboardOpen.current = true;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              // Arrow opens the menu and lands on a row instead of doing nothing.
              event.preventDefault();
              setOpen(true);
            }
          }
        }}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => {
            if (value) keyboardOpen.current = false;
            return !value;
          });
        }}
      >
        {label}
      </button>
      {open &&
        host &&
        createPortal(
          <div
            ref={popoverRef}
            className={popoverClass ? `popover ${popoverClass}` : "popover"}
            style={style}
            role="menu"
            onMouseDown={(event) => {
              // Clicking a row must not move focus off the editor: `execCommand`
              // styling and the tracked selection both need the live range.
              const el =
                event.target instanceof Element ? event.target : (event.target as Node | null)?.parentElement ?? null;
              if (el?.closest(FORM_CONTROL)) return;
              event.preventDefault();
            }}
            onClick={(event) => {
              // Menu buttons close the menu by design, but a native form control in a
              // menu (the board-order select) must stay open while it is used: the
              // click that opens the option list or picks one is not a dismissal.
              const target =
                event.target instanceof Element ? event.target : (event.target as Node | null)?.parentElement ?? null;
              if (target?.closest(FORM_CONTROL)) return;
              // FB-42: a stepper is pressed repeatedly. Closing the menu on every
              // +/- click made "Text size" cost one menu-open per step, so the row
              // opts out with data-keep-open and the menu stays put.
              if (target?.closest("[data-keep-open]")) return;
              const wasKeyboard = keyboardOpen.current;
              setOpen(false);
              keyboardOpen.current = false;
              if (wasKeyboard) buttonRef.current?.focus();
            }}
            onKeyDown={(event) => {
              const list = rows();
              if (!list.length) return;
              const current = list.findIndex((el) => el === document.activeElement);
              switch (event.key) {
                case "ArrowDown":
                  event.preventDefault();
                  event.stopPropagation();
                  focusRow(current < 0 ? 0 : (current + 1) % list.length);
                  break;
                case "ArrowUp":
                  event.preventDefault();
                  event.stopPropagation();
                  focusRow(
                    current < 0 ? list.length - 1 : (current - 1 + list.length) % list.length,
                  );
                  break;
                case "Home":
                  event.preventDefault();
                  focusRow(0);
                  break;
                case "End":
                  event.preventDefault();
                  focusRow(list.length - 1);
                  break;
                case "Tab":
                  // One tab stop: leaving by Tab closes the menu and hands focus
                  // back to the trigger rather than walking the document.
                  event.stopPropagation();
                  closeAndRestore();
                  buttonRef.current?.focus();
                  break;
                default:
                  break;
              }
            }}
            onBlur={(event) => {
              // Dismiss when focus leaves for good. Mouse-driven dismissal is
              // `mousedown`; this is the keyboard half, and it is also what stops
              // two DropMenus being open at once after Enter on a second trigger.
              const next = event.relatedTarget as Node | null;
              if (
                next &&
                (popoverRef.current?.contains(next) || buttonRef.current?.contains(next))
              ) {
                return;
              }
              setOpen(false);
              keyboardOpen.current = false;
            }}
          >
            {items}
          </div>,
          host,
        )}
    </>
  );
}
