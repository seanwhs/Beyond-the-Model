import { useEffect, useState } from "react";
import { DocSection } from "@/components/doc-section";
import { Progress } from "@/components/ui/progress";
import { loadManifest } from "@/lib/content";

/** Reading + self-check progress for the workbook, from localStorage. */
function WorkbookProgress() {
  const [pct, setPct] = useState(0);
  const [seen, setSeen] = useState(0);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    loadManifest().then((m) => {
      setTotal(m.workbook.length);
      try {
        setSeen(new Set<string>(JSON.parse(localStorage.getItem("btm:seen:workbook") ?? "[]")).size);
      } catch { setSeen(0); }
      const keys = Object.keys(localStorage).filter((k) => k.startsWith("btm:task:workbook:"));
      if (keys.length === 0) return;
      const done = keys.filter((k) => localStorage.getItem(k) === "done").length;
      const labPct = total > 0 ? (seen / total) * 70 : 0;
      const taskPct = keys.length > 0 ? (done / keys.length) * 30 : 0;
      setPct(Math.round(labPct + taskPct));
    }).catch(() => undefined);
  }, [total]);

  if (total === 0) return null;
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6">
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="font-semibold text-ink">Your workbook progress</span>
          <span className="text-muted-foreground">{seen}/{total} labs opened · {pct}%</span>
        </div>
        <Progress value={pct} />
        <p className="mt-2 text-xs text-muted-foreground">
          Progress is stored locally: opened labs count for 70%, completed self-check boxes for 30%.
        </p>
      </div>
    </div>
  );
}

export function WorkbookPage() {
  return (
    <>
      <WorkbookProgress />
      <DocSection
        kind="workbook"
        basePath="/learn/workbook"
        heading="Companion Workbook — Labs, Drills, and Answer Keys"
        intro="Work each lab with the book open, then check yourself against the complete answer keys. Tick the self-check boxes as you go — they persist in your browser."
      />
    </>
  );
}
