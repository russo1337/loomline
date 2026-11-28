import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type MouseEvent,
  type KeyboardEvent,
} from "react";

export type Action = {
  label: string;
  run: () => void;
  disabled?: boolean;
  danger?: boolean;
};
export type Actions = Array<Action | null>;
export type TaskActions = (id: string) => Actions;
type Trigger = HTMLElement | SVGElement;
type Popup = {
  label: string;
  items: Actions;
  x: number;
  y: number;
  trigger: Trigger;
};
const MenuContext = createContext<(value: Popup) => void>(() => {});

export function useMenu() {
  const open = useContext(MenuContext);
  return (label: string, getItems: () => Actions) => {
    function show(
      event: MouseEvent<Trigger> | KeyboardEvent<Trigger>,
      keyboard: boolean,
    ) {
      const target = event.target;
      if (
        !(target instanceof Element) ||
        target.closest('input,textarea,select,[contenteditable="true"]')
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      const trigger =
        target.closest<Trigger>("button,[tabindex]") ?? event.currentTarget;
      const bounds = trigger.getBoundingClientRect();
      const mouse = event as MouseEvent<Trigger>;
      open({
        label,
        items: getItems(),
        trigger,
        x: keyboard ? bounds.left : mouse.clientX,
        y: keyboard ? bounds.bottom : mouse.clientY,
      });
    }
    return {
      onContextMenu: (e: MouseEvent<Trigger>) => show(e, false),
      onKeyDown: (e: KeyboardEvent<Trigger>) => {
        if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))
          show(e, true);
      },
    };
  };
}
export function MenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<Popup | null>(null),
    box = useRef<HTMLDivElement>(null);
  const close = (restore: boolean) => {
    setMenu(null);
    if (restore) menu?.trigger.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (!menu || !box.current) return;
    const node = box.current;
    node.style.left =
      Math.max(4, Math.min(menu.x, innerWidth - node.offsetWidth - 4)) + "px";
    node.style.top =
      Math.max(4, Math.min(menu.y, innerHeight - node.offsetHeight - 4)) + "px";
    node
      .querySelector<HTMLButtonElement>("button:enabled")
      ?.focus({ preventScroll: true });
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setMenu(null);
    };
    const dismiss = () => setMenu(null);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("scroll", outside, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
    };
  }, [menu]);
  return (
    <MenuContext.Provider value={setMenu}>
      {children}
      {menu && (
        <div
          ref={box}
          role="menu"
          aria-label={menu.label}
          className="context-menu"
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            const buttons = Array.from(
              box.current!.querySelectorAll<HTMLButtonElement>(
                "button:enabled",
              ),
            );
            const i = buttons.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            if (e.key === "Escape" || e.key === "Tab") {
              e.preventDefault();
              close(true);
              return;
            }
            let next: number;
            switch (e.key) {
              case "ArrowDown":
                next = (i + 1) % buttons.length;
                break;
              case "ArrowUp":
                next = (i + buttons.length - 1) % buttons.length;
                break;
              case "Home":
                next = 0;
                break;
              case "End":
                next = buttons.length - 1;
                break;
              default:
                return;
            }
            e.preventDefault();
            buttons[next]?.focus();
          }}
        >
          {menu.items.map((item, i) =>
            item ? (
              <button
                key={i}
                role="menuitem"
                tabIndex={-1}
                className={item.danger ? "destructive" : undefined}
                disabled={item.disabled}
                onClick={() => {
                  close(true);
                  item.run();
                }}
              >
                {item.label}
              </button>
            ) : (
              <hr key={i} role="separator" />
            ),
          )}
        </div>
      )}
    </MenuContext.Provider>
  );
}
