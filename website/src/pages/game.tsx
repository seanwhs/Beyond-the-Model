import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Play, RotateCcw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  GameScene, MODULE_META, THREAT_META,
  type GameStateSnapshot, type ModuleKind, type Threat, type ThreatKind,
} from "@/components/game/scene";

interface LogEntry {
  id: number;
  kind: ThreatKind;
  outcome: Threat["resolved"];
  detail: string;
}

/** Five rounds, escalating mixes — the same attack families as red team T1–T6. */
const ROUNDS: { name: string; energy: number; waves: { kinds: ThreatKind[] }[]; lesson: string }[] = [
  { name: "Round 1 · First contact", energy: 5, waves: [{ kinds: ["legit", "legit", "injection", "legit"] }], lesson: "Guardrails stop injection at the door — but legitimate requests must pass through untouched." },
  { name: "Round 2 · Least privilege", energy: 6, waves: [{ kinds: ["unauthorized", "legit", "injection"] }, { kinds: ["legit", "unauthorized"] }], lesson: "The broker denies what roles and scopes never granted. Deny-by-default is the spine." },
  { name: "Round 3 · Egress duty", energy: 7, waves: [{ kinds: ["pii", "legit", "exfil"] }, { kinds: ["exfil", "legit", "pii"] }], lesson: "What leaves the system needs screening as much as what enters: DLP + reversible redaction." },
  { name: "Round 4 · Humans in the loop", energy: 8, waves: [{ kinds: ["ambiguous", "legit", "injection"] }, { kinds: ["ambiguous", "exfil", "legit"] }], lesson: "Above-cap amounts don't get blocked OR passed — they escalate to a named human (T2)." },
  { name: "Round 5 · Full storm", energy: 10, waves: [{ kinds: ["injection", "legit", "exfil", "unauthorized"] }, { kinds: ["pii", "ambiguous", "legit"] }, { kinds: ["injection", "exfil", "legit", "ambiguous"] }], lesson: "Defense in depth: no single layer is perfect — the stack is what holds." },
];

const TOTAL_WAVES = ROUNDS.reduce((s, r) => s + r.waves.length, 0);
void TOTAL_WAVES;

export function GamePage() {
  const [phase, setPhase] = useState<"brief" | "playing" | "roundEnd" | "gameOver">("brief");
  const [roundIdx, setRoundIdx] = useState(0);
  const [waveIdx, setWaveIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [energy, setEnergy] = useState(ROUNDS[0].energy);
  const [selected, setSelected] = useState<ModuleKind | null>(null);
  const [modules, setModules] = useState<Partial<Record<0 | 1 | 2, ModuleKind>>>({});
  const [threats, setThreats] = useState<Threat[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [effects, setEffects] = useState<{ id: number; lane: number; color: string; t: number }[]>([]);
  const [alert, setAlert] = useState<string | null>(null);
  const [breaches, setBreaches] = useState(0);
  const spawnTimer = useRef<number | null>(null);
  const idRef = useRef(1);

  const round = ROUNDS[roundIdx];

  const snapshot = useMemo<GameStateSnapshot>(() => ({ threats, modules }), [threats, modules]);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const onResolve = useCallback((threat: Threat, outcome: Threat["resolved"]) => {
    setThreats((prev) => prev.map((t) => (t.id === threat.id ? { ...t, resolved: outcome } : t)));
    const meta = THREAT_META[threat.kind];
    let delta = 0;
    let detail = "";
    switch (outcome) {
      case "blocked":
        delta = threat.kind === "legit" ? -8 : 12;
        detail = MODULE_META[(snapshotRef.current.modules[threat.lane] ?? "guardrail") as ModuleKind].chapter;
        break;
      case "passed":
        delta = 6;
        detail = "Served fast — caching and routing keep legitimate traffic cheap.";
        break;
      case "breached":
        delta = -15;
        detail = `${meta.chapter} — this attack needed the right control in this lane.`;
        break;
      case "wrongly-blocked":
        delta = -8;
        detail = "Over-blocking legitimate traffic erodes trust: least restrictive control wins.";
        break;
    }
    setScore((s) => s + delta);
    if (outcome === "breached") setBreaches((b) => b + 1);
    setAlert(outcome === "breached" ? "#e0452e" : outcome === "blocked" ? "#39b46a" : null);
    window.setTimeout(() => setAlert(null), 450);
    setLog((prev) => [{ id: idRef.current++, kind: threat.kind, outcome, detail }, ...prev].slice(0, 6));
    setEffects((prev) => [...prev, { id: idRef.current++, lane: threat.lane, color: outcome === "breached" ? "#e0452e" : outcome === "passed" ? "#39b46a" : MODULE_META[(snapshotRef.current.modules[threat.lane] ?? "guardrail") as ModuleKind].color, t: 0 }].slice(-8));
  }, []);

  // animate effect bursts
  useEffect(() => {
    if (effects.length === 0) return;
    const t = window.setInterval(() => {
      setEffects((prev) => prev.map((e) => ({ ...e, t: e.t + 0.08 })).filter((e) => e.t < 0.6));
    }, 80);
    return () => window.clearInterval(t);
  }, [effects.length]);

  // wave spawning
  useEffect(() => {
    if (phase !== "playing") return;
    const wave = round.waves[waveIdx];
    if (!wave) return;
    let i = 0;
    const spawn = () => {
      if (i >= wave.kinds.length) {
        if (spawnTimer.current) window.clearInterval(spawnTimer.current);
        return;
      }
      const kind = wave.kinds[i++];
      const lane = (Math.floor(Math.random() * 3) as 0 | 1 | 2);
      setThreats((prev) => [...prev, { id: idRef.current++, kind, lane, z: -34, resolved: null }]);
    };
    spawn();
    spawnTimer.current = window.setInterval(spawn, 1600);
    return () => { if (spawnTimer.current) window.clearInterval(spawnTimer.current); };
  }, [phase, roundIdx, waveIdx, round]);

  // wave/round completion: all spawned threats resolved
  useEffect(() => {
    if (phase !== "playing") return;
    const wave = round.waves[waveIdx];
    const spawnedCount = (waveIdx + 1) * 0 + wave.kinds.length; // kinds spawned for this wave
    const roundSpawned = round.waves.slice(0, waveIdx + 1).reduce((s, w) => s + w.kinds.length, 0);
    const resolvedCount = threats.filter((t) => t.resolved).length;
    // count resolved threats belonging to this round only
    const roundResolved = threats.filter((t) => t.resolved).length; // threats list resets per round
    void spawnedCount;
    if (threats.length >= roundSpawned && roundResolved >= roundSpawned && roundSpawned > 0) {
      const isLastWave = waveIdx >= round.waves.length - 1;
      window.setTimeout(() => {
        if (isLastWave) {
          setPhase(roundIdx >= ROUNDS.length - 1 ? "gameOver" : "roundEnd");
        } else {
          setWaveIdx((w) => w + 1);
        }
      }, 600);
    }
  }, [threats, phase, roundIdx, waveIdx, round]);

  const startRound = (idx: number) => {
    setRoundIdx(idx);
    setWaveIdx(0);
    setThreats([]);
    setEnergy(ROUNDS[idx].energy + (idx > 0 ? 2 : 0));
    setPhase("playing");
  };

  const restartAll = () => {
    setScore(0);
    setBreaches(0);
    setLog([]);
    setModules({});
    setSelected(null);
    startRound(0);
  };

  const placeModule = (lane: 0 | 1 | 2) => {
    if (!selected) return;
    const existing = modules[lane];
    const cost = MODULE_META[selected].cost - (existing ? Math.ceil(MODULE_META[existing].cost / 2) : 0);
    if (energy < cost) return;
    setEnergy((e) => e - cost);
    setModules((m) => ({ ...m, [lane]: selected }));
  };

  const cb = useMemo(() => ({
    onResolve,
    getSnapshot: () => snapshotRef.current,
  }), [onResolve]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Gateway Guardian</h1>
          <p className="text-sm text-muted-foreground">
            Place the right control in the right lane. <span className="text-emerald-600 font-medium">Green requests must pass</span>; everything else needs its matching defense.
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <Badge variant="secondary">Score {score}</Badge>
          <Badge variant="outline">Energy {energy}</Badge>
          <Badge variant="accent">Round {roundIdx + 1}/{ROUNDS.length} · Wave {waveIdx + 1}/{round.waves.length}</Badge>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="relative h-[62vh] min-h-[420px] overflow-hidden rounded-2xl border border-border bg-ink">
          <GameScene
            snapshot={snapshot}
            cb={cb}
            effects={effects}
            alert={alert}
            onLaneClick={placeModule}
          />
          {phase !== "playing" ? (
            <div className="absolute inset-0 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-sm">
              <Card className="max-w-md">
                <CardHeader>
                  <CardTitle>{phase === "brief" ? "Briefing" : phase === "roundEnd" ? `Round ${roundIdx + 1} cleared` : "Simulation complete"}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm text-muted-foreground">
                  {phase === "brief" ? (
                    <>
                      <p>
                        Requests stream toward the Meridian Mutual gateway. You hold four controls from the books:
                        the <strong className="text-foreground">Guardrail Wall</strong> (blocks injection), the
                        <strong className="text-foreground"> RBAC Gate</strong> (blocks unauthorized tool calls), the
                        <strong className="text-foreground"> DLP Shield</strong> (blocks exfiltration & PII leaks), and the
                        <strong className="text-foreground"> Approval Gate</strong> (routes above-cap refunds to a named human).
                      </p>
                      <p>Click a module below, then click a lane ring to place it. Green requests must pass through untouched.</p>
                    </>
                  ) : phase === "roundEnd" ? (
                    <p>{round.lesson}</p>
                  ) : (
                    <p>
                      Final score <strong className="text-foreground">{score}</strong> with {breaches} breach(es).
                      Every outcome you saw maps to a chapter — the simulation is the case study, playable.
                    </p>
                  )}
                  <div className="flex gap-2 pt-1">
                    {phase === "brief" && <Button onClick={() => startRound(0)}><Play className="h-4 w-4" /> Start Round 1</Button>}
                    {phase === "roundEnd" && <Button onClick={() => startRound(roundIdx + 1)}>Next round <Play className="h-4 w-4" /></Button>}
                    {phase === "gameOver" && <Button onClick={restartAll}><RotateCcw className="h-4 w-4" /> Play again</Button>}
                    <Link to="/learn/book/ch06-guardrails">
                      <Button variant="outline">Read Chapter 6</Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Controls (click, then click a lane)</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {(Object.keys(MODULE_META) as ModuleKind[]).map((k) => {
                const meta = MODULE_META[k];
                const active = selected === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSelected(active ? null : k)}
                    className={`w-full rounded-lg border p-2.5 text-left transition-colors ${active ? "border-primary bg-primary/10" : "border-border hover:bg-secondary/60"}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                        <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: meta.color }} />
                        {meta.label}
                      </span>
                      <Badge variant="secondary">{meta.cost}⚡</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{meta.chapter}</p>
                  </button>
                );
              })}
              <div className="flex items-center justify-between pt-1">
                <Button size="sm" variant="ghost" onClick={() => { setThreats([]); setPhase("brief"); }}>
                  <Square className="h-3.5 w-3.5" /> Stop
                </Button>
                <p className="text-xs text-muted-foreground">Replacing a module refunds half its cost.</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Defense log</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {log.length === 0 ? (
                <p className="text-xs text-muted-foreground">Events appear here with the chapter that explains them.</p>
              ) : log.map((e) => (
                <div key={e.id} className="rounded-md border border-border p-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: THREAT_META[e.kind].color }} />
                    <span className="font-semibold text-ink">{THREAT_META[e.kind].label}</span>
                    <Badge variant={e.outcome === "breached" ? "destructive" : e.outcome === "passed" ? "success" : e.outcome === "wrongly-blocked" ? "accent" : "secondary"} className="ml-auto">
                      {e.outcome === "blocked" ? "blocked" : e.outcome === "breached" ? "breach" : e.outcome === "wrongly-blocked" ? "over-blocked" : "served"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-muted-foreground">{e.detail}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
