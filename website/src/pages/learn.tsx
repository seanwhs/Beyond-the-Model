import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Download, GraduationCap, PencilRuler } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BASE } from "@/lib/content";

const DL = `${BASE}content/downloads/`;

export function LearnHubPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight text-ink">Learning Hub</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        The full curriculum, readable end-to-end without leaving the site. Chapters and labs carry the same content as
        the printed books — including the cartoons, diagrams, and code panels.
      </p>

      <div className="mt-8 grid gap-5 lg:grid-cols-3">
        <Link to="/learn/book" className="group">
          <Card className="h-full transition-shadow group-hover:shadow-md">
            <CardHeader>
              <BookOpen className="h-7 w-7 text-primary" />
              <CardTitle className="mt-2">Main Book</CardTitle>
              <CardDescription>
                Ten chapters from the demo-to-production chasm to the operating model, with the Meridian Mutual case
                study running through all of them.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-center gap-2 text-sm font-semibold text-primary">
              Read chapters <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5" />
            </CardContent>
          </Card>
        </Link>

        <Link to="/learn/workbook" className="group">
          <Card className="h-full transition-shadow group-hover:shadow-md">
            <CardHeader>
              <PencilRuler className="h-7 w-7 text-accent" />
              <CardTitle className="mt-2">Companion Workbook</CardTitle>
              <CardDescription>
                Ten labs, five debugging challenges, an architecture worksheet, a self-assessment rubric — and complete
                worked answer keys. Checkboxes persist your progress.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-center gap-2 text-sm font-semibold text-primary">
              Open the labs <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5" />
            </CardContent>
          </Card>
        </Link>

        <Link to="/tutorials" className="group">
          <Card className="h-full transition-shadow group-hover:shadow-md">
            <CardHeader>
              <GraduationCap className="h-7 w-7 text-emerald-600" />
              <CardTitle className="mt-2">Tutorial Series</CardTitle>
              <CardDescription>
                Nine parts that build the Sentinel Gateway from an empty folder — concept, implementation, and a
                verification you can run for every step.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-center gap-2 text-sm font-semibold text-primary">
              Start Part 0 <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5" />
            </CardContent>
          </Card>
        </Link>
      </div>

      <Card className="mt-8">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Download className="h-5 w-5 text-primary" /> PDF downloads</CardTitle>
          <CardDescription>The polished print editions of both books.</CardDescription>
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
    </div>
  );
}
