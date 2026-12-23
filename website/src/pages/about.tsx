import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight text-ink">About the Author</h1>
      <Card className="mt-6">
        <CardContent className="pt-6">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-ink text-2xl font-bold text-white">SW</div>
            <div>
              <p className="text-lg font-bold text-ink">Sean Wong</p>
              <p className="text-sm text-muted-foreground">Singapore · Enterprise Architecture · Agentic AI · Security Operations</p>
            </div>
          </div>
          <p className="mt-5 leading-relaxed text-muted-foreground">
            Sean Wong is an <strong className="text-foreground">Enterprise Architect, AI-Native Full-Stack Developer, and
            ACTA-certified Technical Trainer</strong> based in Singapore. He works at the intersection of
            <strong className="text-foreground"> agentic AI engineering and cybersecurity operations</strong>, designing
            secure, AI-augmented systems for high-stakes environments. Through training in Singapore and regulated
            industries, he helps engineers and technical leaders move from experimental AI pilots to resilient
            production systems.
          </p>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            The <em className="text-foreground">Beyond the Model</em> learning system distills that work: a main book on
            the architecture of trustworthy enterprise AI, a companion workbook with complete answer keys, a nine-part
            engineering tutorial that builds a runnable gateway offline, and this site — including a 3D simulation that
            turns the defense-in-depth chapter into something you can play.
          </p>
        </CardContent>
      </Card>

      <div className="mt-8 grid gap-5 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>About this Draft Edition</CardTitle>
            <CardDescription>Why the books say “Draft” on every page.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-muted-foreground">
            <p>
              The label marks a text designed to be revised against live deployments, not enshrined. Wherever this
              project makes a judgment call, it says so; wherever it uses numbers that depend on your context, it marks
              them as illustrative sample data. Draft does not mean unfinished — it means honest.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Sample-data disclosure</CardTitle>
            <CardDescription>Every dataset in the system is synthetic.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-muted-foreground">
            <p>
              Orders, customers, policies, and dollar amounts are invented. The AWS key, payment card, and IBAN used in
              examples are public documentation examples, chosen so security scanners match while no real secret
              exists anywhere in the repository.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
