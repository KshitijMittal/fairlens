"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

import { useAuth, type User } from "@/components/AuthProvider";

// Matches the --ease-out token in globals.css.
const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

function HistoryIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2.5 8a5.5 5.5 0 1 0 1.7-4M2.5 2.8V5h2.2" />
      <path d="M8 5.2V8l2 1.3" />
    </svg>
  );
}

function AccountIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="5.4" r="2.6" />
      <path d="M2.8 13.6c.6-2.4 2.6-3.7 5.2-3.7s4.6 1.3 5.2 3.7" />
    </svg>
  );
}

function SignOutIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6.2 2.5H3.4a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h2.8" />
      <path d="M10.4 5.2 13.2 8l-2.8 2.8M13 8H6.4" />
    </svg>
  );
}

export default function AccountMenu({ user }: { user: User }) {
  const { refresh } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef(false);

  const initial = ((user.display_name?.trim() || user.email.trim()).charAt(0) || "?").toUpperCase();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open || !focusOnOpen.current) return;
    focusOnOpen.current = false;
    panelRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);

  // WebKit does not focus a button on click, so Escape must close the menu
  // from a document listener rather than only from the trigger or panel.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setError(null);
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const close = () => {
    setError(null);
    setOpen(false);
  };

  function onTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      focusOnOpen.current = true;
      if (open) {
        panelRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
      } else {
        setOpen(true);
      }
    }
  }

  function onPanelKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [],
    );
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (event.key === "ArrowDown") next = (current + 1) % items.length;
    else if (event.key === "ArrowUp") next = (current - 1 + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else if (event.key === "Tab") {
      // Close once focus leaves the menu so the panel does not trail behind the page.
      window.setTimeout(() => {
        if (!rootRef.current?.contains(document.activeElement)) setOpen(false);
      }, 0);
      return;
    }
    if (next !== null) {
      event.preventDefault();
      items[next]?.focus();
    }
  }

  async function signOut() {
    setSigningOut(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/auth/logout", {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error("logout failed");
      setOpen(false);
      await refresh();
      router.push("/");
      router.refresh();
    } catch {
      setError("Could not sign out. Check your connection and try again.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="account-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="account-menu__trigger"
        data-testid="account-menu-trigger"
        aria-label={`Account menu for ${user.email}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="account-menu-panel"
        onClick={() => {
          setError(null);
          setOpen((value) => !value);
        }}
        onKeyDown={onTriggerKeyDown}
      >
        <span aria-hidden="true">{initial}</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={panelRef}
            id="account-menu-panel"
            className="account-menu__panel"
            data-testid="account-menu"
            role="menu"
            aria-label="Account menu"
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: -6 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: -4 }}
            transition={{ duration: reduce ? 0.12 : 0.18, ease: EASE }}
            onKeyDown={onPanelKeyDown}
          >
            <div className="account-menu__id">
              <span className="account-menu__avatar" aria-hidden="true">{initial}</span>
              <span className="account-menu__who">
                <span className="account-menu__name">{user.display_name || user.email}</span>
              </span>
            </div>

            <div className="account-menu__rule" />

            <Link
              href="/history"
              role="menuitem"
              className="account-menu__item"
              onClick={close}
            >
              <HistoryIcon />
              History
            </Link>
            <Link
              href="/account"
              role="menuitem"
              className="account-menu__item"
              onClick={close}
            >
              <AccountIcon />
              Account
            </Link>

            <div className="account-menu__rule" />

            {error && (
              <p className="account-menu__error" role="alert">{error}</p>
            )}
            <button
              type="button"
              role="menuitem"
              className="account-menu__item account-menu__item--danger"
              data-testid="account-signout"
              onClick={signOut}
              disabled={signingOut}
            >
              <SignOutIcon />
              {signingOut ? "Signing out..." : "Sign out"}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
