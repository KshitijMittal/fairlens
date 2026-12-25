import Link from "next/link";

/* Shared frame for the /login, /signup and /reset routes. The branded side
   panel reuses claims already made on the landing page; the form sits on the
   right so the dialog and the routes still share one AuthForm. */
export default function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth">
      <aside className="auth__aside">
        <Link href="/" className="auth__brand">
          <svg className="auth__mark" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="16" cy="16" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.45" />
            <path d="M16 3v6M16 23v6M3 16h6M23 16h6" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="16" cy="16" r="2.2" fill="currentColor" />
          </svg>
          FairLens
          <span className="auth__tag">pre-flight</span>
        </Link>
        <div className="auth__aside-copy">
          <p className="label">Pre-flight analysis</p>
          <p className="auth__pitch">Know what your data teaches before a model learns it.</p>
        </div>
        <ul className="auth__points">
          <li>Read in memory, never kept</li>
          <li>Five checks, one verdict, every figure explained</li>
          <li>Samples need no account</li>
        </ul>
      </aside>
      <div className="auth__panel">{children}</div>
    </main>
  );
}
