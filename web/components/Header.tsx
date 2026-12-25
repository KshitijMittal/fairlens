"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import AccountMenu from "@/components/AccountMenu";
import AnalyseLink from "@/components/AnalyseLink";
import { useAuth } from "@/components/AuthProvider";
import HomeLink from "@/components/HomeLink";

export default function Header() {
  const { user, loading, openAuth } = useAuth();
  const pathname = usePathname();
  // A share link is a standalone document: no app navigation at all.
  if (pathname?.startsWith("/shared/")) return null;

  return (
    <header className="appbar">
      <div className="appbar__inner">
        <HomeLink className="brand">
          <svg className="brand__mark" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="16" cy="16" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.45" />
            <path d="M16 3v6M16 23v6M3 16h6M23 16h6" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="16" cy="16" r="2.2" fill="currentColor" />
          </svg>
          <span className="brand__word">FairLens</span>
          <span className="brand__tag">pre-flight</span>
        </HomeLink>
        {pathname === "/" && (
          <nav className="appbar__links" aria-label="Page sections">
            <a href="#how-it-works">How it works</a>
            <a href="#report">Inside the report</a>
            <a href="#checks">Five checks</a>
            <a href="#samples">Samples</a>
          </nav>
        )}
        {!loading && (
          <div className="appbar__tail">
            {user ? (
              <>
                <AnalyseLink className="btn btn--primary">Analyse a file</AnalyseLink>
                <AccountMenu user={user} />
              </>
            ) : (
              <>
                <button
                  onClick={() => openAuth("signin")}
                  className="btn btn--ghost appbar__signin"
                >
                  Sign in
                </button>
                <button onClick={() => openAuth("signin")} className="btn btn--primary">
                  Analyse a file
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
