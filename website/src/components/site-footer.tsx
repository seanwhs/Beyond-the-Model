import { Link } from "react-router-dom";

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 text-sm sm:grid-cols-3">
        <div>
          <p className="font-bold text-ink">Beyond the Model</p>
          <p className="mt-1 text-muted-foreground">
            Architecting enterprise AI for production, scale, and trust. Draft Edition — complete and review-ready.
          </p>
        </div>
        <div>
          <p className="font-semibold text-ink">Learning system</p>
          <ul className="mt-1 space-y-1 text-muted-foreground">
            <li><Link className="hover:text-foreground" to="/learn/book">Main Book</Link></li>
            <li><Link className="hover:text-foreground" to="/learn/workbook">Companion Workbook</Link></li>
            <li><Link className="hover:text-foreground" to="/tutorials">Tutorial series</Link></li>
            <li><Link className="hover:text-foreground" to="/game">Gateway simulation</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-semibold text-ink">Author</p>
          <p className="mt-1 text-muted-foreground">
            Sean Wong — Enterprise Architect, AI-Native Full-Stack Developer, and ACTA-certified Technical Trainer,
            Singapore.
          </p>
          <p className="mt-2 text-xs text-muted-foreground/70">Sample data throughout. MIT licensed.</p>
        </div>
      </div>
    </footer>
  );
}
