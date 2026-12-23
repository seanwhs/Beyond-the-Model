import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Gamepad2, GraduationCap, Library, ShieldCheck, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BASE } from "@/lib/content";

const DL = `${BASE}content/downloads/`;

const FEATURES = [
  {
    icon: BookOpen,
    title: "Two publication-grade books",
    body: "The Main Book teaches the five-layer stack through one running case study; the Companion Workbook turns every chapter into labs with complete answer keys. Read both online or download the PDFs.",
    to: "/learn",
    cta: "Open the learning hub",
  },
  {
    icon: Workflow,
    title: "A nine-part engineering series",
    body: "Build the Sentinel Gateway — guardrails, scoped identity, human approval, evidence, evals, and a red team — in TypeScript on Node 22, fully offline, every part verified.",
    to: "/tutorials",
    cta: "Start Part 0",
  },
  {
    icon: Gamepad2,
    title: "A 3D defense simulation",
    body: "Gateway Guardian makes the architecture playable: route requests, place guardrails and approval gates, and learn which control stops which attack.",
    to: "/game",
    cta: "Play the simulation",
  },
  {
    icon: Library,
    title: "Your own content library",
    body: "Upload books, documents, comics, videos, and stories. Everything persists locally in your browser and exports as a manifest you can commit back to the repo.",
    to: "/library",
    cta: "Open the library",
  },
];

const CHAPTERS = [
  "The Demo-to-Production Chasm",
  "The Five-Layer Enterprise AI Stack",
  "Deterministic Boundaries: The Proposal Engine",
  "The AI Gateway: Routing, Caching, Resilience",
  "Data & Context Engineering",
  "Guardrails: Defense in Depth",
  "Identity & Least Privilege",
  "Eval-Driven Development",
  "Observability & Evidence",
  "The Operating Model",
];

export function HomePage() {
  return (
    <div>
      <section className="relative overflow-hidden bg-ink text-white">
        <div className="pointer-events-none absolute inset-0 opacity-30" style={{ backgroundImage: "radial-gradient(circle at 20% 20%, rgba(55,220,242,0.35), transparent 45%), radial-gradient(circle at 80% 70%, rgba(232,93,38,0.35), transparent 45%)" }} />
        <div className="relative mx-auto max-w-6xl px-4 py-20 sm:py-28">
          <Badge variant="accent" className="mb-4">Draft Edition · complete and review-ready</Badge>
          <h1 className="max-w-3xl text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl" style={{ fontSize: "clamp(2.2rem, 6vw, 4rem)" }}>
            Beyond the Model
          </h1>
          <p className="mt-3 max-w-2xl text-lg text-slate-300 sm:text-xl" style={{ fontSize: "clamp(1rem, 2.5vw, 1.3rem)" }}>
            Architecting enterprise AI for production, scale, and trust — the whole curriculum in one place: two books,
            a hands-on workbook, a nine-part build-it-yourself tutorial, and a 3D simulation of the defenses in action.
          </p>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            The model is the easy part. The enterprise is the hard part — and the enterprise is where the enduring value is built.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/learn/book/ch01-the-demo-to-production-chasm">
              <Button size="lg" className="bg-accent hover:bg-accent/90">
                Start reading <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to="/tutorials">
              <Button size="lg" variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white">
                Build it yourself
              </Button>
            </Link>
            <Link to="/game">
              <Button size="lg" variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white">
                <Gamepad2 className="h-4 w-4" /> Defend the gateway
              </Button>
            </Link>
          </div>
          <p className="mt-8 text-xs text-slate-500">
            Sean Wong · Enterprise Architect · AI-Native Full-Stack Developer · ACTA-certified Technical Trainer · Singapore
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14">
        <div className="grid gap-5 sm:grid-cols-2">
          {FEATURES.map(({ icon: Icon, title, body, to, cta }) => (
            <Card key={title} className="transition-shadow hover:shadow-md">
              <CardHeader>
                <Icon className="h-6 w-6 text-primary" />
                <CardTitle className="mt-2">{title}</CardTitle>
                <CardDescription>{body}</CardDescription>
              </CardHeader>
              <CardContent>
                <Link to={to} className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:text-accent">
                  {cta} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="border-y border-border bg-card">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-bold tracking-tight text-ink">The curriculum at a glance</h2>
            <Link to="/learn" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:text-accent">
              <GraduationCap className="h-4 w-4" /> Learning hub <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <ol className="mt-6 grid gap-2 sm:grid-cols-2">
            {CHAPTERS.map((c, i) => (
              <li key={c} className="flex items-center gap-3 rounded-lg border border-border bg-background px-4 py-3 text-sm">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-white">{i + 1}</span>
                <span className="text-foreground">{c}</span>
                <ShieldCheck className="ml-auto h-4 w-4 text-emerald-600/70" />
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14">
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Download the books</CardTitle>
              <CardDescription>Publication-grade PDF editions of both books, free to share.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              <a href={`${DL}main-book.pdf`} download>
                <Button>Main Book PDF</Button>
              </a>
              <a href={`${DL}companion-workbook.pdf`} download>
                <Button variant="secondary">Companion Workbook PDF</Button>
              </a>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Everything runs offline</CardTitle>
              <CardDescription>
                The companion implementation, its 50 tests, the 12-case golden suite, and all six red-team probes run on
                a laptop with zero API keys — determinism on purpose.
              </CardDescription>
            </CardHeader>
            <CardContent className="font-mono text-xs text-muted-foreground">
              cd tutorials/sentinel-gateway<br />npm ci<br />npm run verify
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}
