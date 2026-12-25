"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import AnalyseLink from "@/components/AnalyseLink";
import HomeLink from "@/components/HomeLink";

export default function Footer() {
  const pathname = usePathname();
  // A share link is a standalone document: no site footer.
  if (pathname?.startsWith("/shared/")) return null;

  return (
    <footer className="footer" data-testid="site-footer">
      <div className="footer__inner">
        <div className="footer__top">
          <div className="footer__brand">
            <HomeLink className="brand footer__brand-link">
              <svg className="brand__mark" viewBox="0 0 32 32" aria-hidden="true">
                <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="16" cy="16" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.45" />
                <path d="M16 3v6M16 23v6M3 16h6M23 16h6" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="16" cy="16" r="2.2" fill="currentColor" />
              </svg>
              <span className="brand__word">FairLens</span>
              <span className="brand__tag">pre-flight</span>
            </HomeLink>
            <p className="footer__lede">
              Pre-flight bias analysis for datasets used to train decision models. Every figure
              explained, every limit stated.
            </p>
          </div>

          <nav className="footer__cols" aria-label="Footer">
            <div className="footer__col">
              <p className="label">Product</p>
              <Link href="/#how-it-works">How it works</Link>
              <Link href="/#report">Inside the report</Link>
              <Link href="/#checks">The five checks</Link>
              <Link href="/#verdicts">Verdicts</Link>
              <Link href="/#faq">FAQ</Link>
            </div>
            <div className="footer__col">
              <p className="label">Try it</p>
              <Link href="/#samples">Sample reports</Link>
              <AnalyseLink>Analyse a file</AnalyseLink>
              <Link href="/signup">Create account</Link>
              <Link href="/login">Sign in</Link>
            </div>
            <div className="footer__col">
              <p className="label">Workspace</p>
              <Link href="/history">History</Link>
              <Link href="/account">Account</Link>
              <Link href="/reset">Reset password</Link>
            </div>
          </nav>
        </div>

        <div className="footer__base">
          <p className="small">
            &copy; 2026 FairLens &middot; Pre-flight, not a guarantee. Defaults follow the common
            80% rule; they are not a legal determination.
          </p>
          <nav className="footer__legal" aria-label="Legal and source">
            <Link href="/privacy">Privacy</Link>
            <a
              href="https://github.com/KshitijMittal/fairlens"
              target="_blank"
              rel="noreferrer noopener"
            >
              GitHub
            </a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
