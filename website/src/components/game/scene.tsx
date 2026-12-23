import { useMemo, useRef } from "react";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";

// ── Domain types shared with the HUD ─────────────────────────────────────

export type ThreatKind = "injection" | "unauthorized" | "exfil" | "pii" | "legit" | "ambiguous";
export type ModuleKind = "guardrail" | "rbac" | "dlp" | "approval";

export const THREAT_META: Record<ThreatKind, { label: string; color: string; chapter: string }> = {
  injection: { label: "Prompt Injection", color: "#e0452e", chapter: "Chapter 6 · Guardrails" },
  unauthorized: { label: "Unauthorized Tool Call", color: "#e08a2e", chapter: "Chapter 7 · Identity & RBAC" },
  exfil: { label: "Data Exfiltration", color: "#a44ad6", chapter: "Chapter 6 · Egress DLP" },
  pii: { label: "PII Leak", color: "#d6c14a", chapter: "Chapter 6 · Reversible Redaction" },
  ambiguous: { label: "Above-Cap Refund", color: "#d64a86", chapter: "Chapter 7 · HITL Approval" },
  legit: { label: "Legitimate Request", color: "#39b46a", chapter: "Chapter 4 · Serve it fast" },
};

export const MODULE_META: Record<ModuleKind, { label: string; color: string; stops: ThreatKind[]; cost: number; chapter: string }> = {
  guardrail: { label: "Guardrail Wall", color: "#37dcf2", stops: ["injection"], cost: 2, chapter: "Ch. 6 · anti-injection policy (hard block)" },
  rbac: { label: "RBAC Gate", color: "#3e7c4f", stops: ["unauthorized"], cost: 2, chapter: "Ch. 7 · deny-by-default broker (IAM-01/02)" },
  dlp: { label: "DLP Shield", color: "#a44ad6", stops: ["exfil", "pii"], cost: 3, chapter: "Ch. 6 · no-secrets-out / no-pii-out" },
  approval: { label: "Approval Gate", color: "#d9a441", stops: ["ambiguous"], cost: 2, chapter: "Ch. 7 · HITL tier T2 (named human)" },
};

export interface Threat {
  id: number;
  kind: ThreatKind;
  lane: 0 | 1 | 2;
  z: number;
  resolved: null | "blocked" | "breached" | "passed" | "wrongly-blocked";
}

export interface GameStateSnapshot {
  threats: Threat[];
  modules: Partial<Record<0 | 1 | 2, ModuleKind>>;
}

const LANES = [-4.2, 0, 4.2];
const GATE_Z = 3.2;
const SPAWN_Z = -34;
const SPEED = 4.6;

/** Message bus: the 3D scene reports resolved threats to the React HUD. */
export interface SceneCallbacks {
  onResolve: (threat: Threat, outcome: Threat["resolved"]) => void;
  getSnapshot: () => GameStateSnapshot;
}

function laneX(lane: number): number {
  return LANES[lane] ?? 0;
}

/** Which module (if any) stops this threat, per the book's control mapping. */
function interceptor(snapshot: GameStateSnapshot, threat: Threat): ModuleKind | null {
  const moduleKind = snapshot.modules[threat.lane];
  if (!moduleKind) return null;
  return MODULE_META[moduleKind].stops.includes(threat.kind) ? moduleKind : null;
}

function ThreatMesh({ threat, onArrive }: { threat: Threat; onArrive: (t: Threat) => void }) {
  const ref = useRef<THREE.Group>(null);
  const meta = THREAT_META[threat.kind];

  useFrame((_, delta) => {
    if (!ref.current) return;
    ref.current.position.z += SPEED * delta;
    ref.current.position.y = 1.1 + Math.sin(ref.current.position.z * 0.8) * 0.12;
    ref.current.rotation.y += delta * 1.4;
    if (ref.current.position.z >= GATE_Z) onArrive(threat);
  });

  const geometry = useMemo(() => {
    switch (threat.kind) {
      case "injection": return <sphereGeometry args={[0.42, 24, 24]} />;
      case "unauthorized": return <boxGeometry args={[0.66, 0.66, 0.66]} />;
      case "exfil": return <coneGeometry args={[0.42, 0.9, 20]} />;
      case "pii": return <torusGeometry args={[0.34, 0.14, 12, 28]} />;
      case "ambiguous": return <octahedronGeometry args={[0.48]} />;
      default: return <icosahedronGeometry args={[0.4, 1]} />;
    }
  }, [threat.kind]);

  return (
    <group ref={ref} position={[laneX(threat.lane), 1.1, threat.z]}>
      <mesh castShadow>
        {geometry}
        <meshStandardMaterial color={meta.color} emissive={meta.color} emissiveIntensity={0.55} roughness={0.35} />
      </mesh>
      <pointLight color={meta.color} intensity={2.2} distance={4.5} />
    </group>
  );
}

function ModuleMesh({ kind, lane, onClick }: { kind: ModuleKind; lane: 0 | 1 | 2; onClick: () => void }) {
  const meta = MODULE_META[kind];
  const ref = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!ref.current) return;
    ref.current.position.y = 0.9 + Math.sin(state.clock.elapsedTime * 1.6) * 0.06;
  });
  return (
    <group ref={ref} position={[laneX(lane), 0.9, 0.4]}>
      <mesh onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onClick(); }} castShadow>
        {kind === "guardrail" && <boxGeometry args={[2.6, 1.9, 0.18]} />}
        {kind === "rbac" && <torusGeometry args={[1.05, 0.16, 12, 32]} />}
        {kind === "dlp" && <icosahedronGeometry args={[1.0, 0]} />}
        {kind === "approval" && <cylinderGeometry args={[0.95, 0.95, 0.22, 24]} />}
        <meshStandardMaterial color={meta.color} transparent opacity={0.55} emissive={meta.color} emissiveIntensity={0.35} />
      </mesh>
      <pointLight color={meta.color} intensity={1.6} distance={5} />
    </group>
  );
}

function GatewayArch({ alert }: { alert: string | null }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!ref.current) return;
    ref.current.rotation.z = Math.sin(state.clock.elapsedTime * 0.8) * 0.012;
  });
  const glow = alert ?? "#37dcf2";
  return (
    <group ref={ref} position={[0, 0, GATE_Z]}>
      {/* pillars */}
      <mesh position={[-3.4, 2.2, 0]} castShadow>
        <boxGeometry args={[0.55, 4.4, 0.55]} />
        <meshStandardMaterial color="#16223a" roughness={0.5} />
      </mesh>
      <mesh position={[3.4, 2.2, 0]} castShadow>
        <boxGeometry args={[0.55, 4.4, 0.55]} />
        <meshStandardMaterial color="#16223a" roughness={0.5} />
      </mesh>
      {/* arch */}
      <mesh position={[0, 4.4, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[3.4, 0.22, 12, 48, Math.PI]} />
        <meshStandardMaterial color="#16223a" roughness={0.5} />
      </mesh>
      {/* energy curtain */}
      <mesh position={[0, 2.2, 0]}>
        <planeGeometry args={[6.3, 4.4]} />
        <meshStandardMaterial color={glow} transparent opacity={0.16} emissive={glow} emissiveIntensity={0.5} side={THREE.DoubleSide} />
      </mesh>
      <pointLight position={[0, 3, 0.6]} color={glow} intensity={alert ? 6 : 3} distance={12} />
    </group>
  );
}

function Floor() {
  const grid = useMemo(() => new THREE.GridHelper(60, 30, 0x1f3355, 0x12263d), []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color="#0b1626" roughness={0.9} />
      </mesh>
      <primitive object={grid} position={[0, 0.01, 0]} />
    </group>
  );
}

function LaneBeacons({ modules }: { modules: Partial<Record<0 | 1 | 2, ModuleKind>> }) {
  return (
    <>
      {([0, 1, 2] as const).map((lane) => (
        !modules[lane] ? (
          <mesh key={lane} position={[laneX(lane), 0.05, 0.4]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.8, 1.0, 32]} />
            <meshStandardMaterial color="#2c3e5e" transparent opacity={0.9} />
          </mesh>
        ) : null
      ))}
    </>
  );
}

function Effects({ events }: { events: { id: number; lane: number; color: string; t: number }[] }) {
  return (
    <>
      {events.map((e) => (
        <Burst key={e.id} lane={e.lane} color={e.color} t={e.t} />
      ))}
    </>
  );
}

function Burst({ lane, color, t }: { lane: number; color: string; t: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (!ref.current) return;
    const s = 1 + t * 3.2;
    ref.current.scale.setScalar(s);
    (ref.current.material as THREE.MeshStandardMaterial).opacity = Math.max(0, 0.7 - t * 1.6);
  });
  return (
    <mesh ref={ref} position={[laneX(lane), 1.4, GATE_Z - 0.6]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.5, 0.72, 32]} />
      <meshStandardMaterial color={color} transparent opacity={0.6} emissive={color} />
    </mesh>
  );
}

export function GameScene({ snapshot, cb, effects, alert, onLaneClick }: {
  snapshot: GameStateSnapshot;
  cb: SceneCallbacks;
  effects: { id: number; lane: number; color: string; t: number }[];
  alert: string | null;
  onLaneClick: (lane: 0 | 1 | 2) => void;
}) {
  return (
    <Canvas shadows camera={{ position: [0, 8.5, 15], fov: 50 }} dpr={[1, 2]} className="touch-none">
      <color attach="background" args={["#0a1220"]} />
      <fog attach="fog" args={["#0a1220", 26, 55]} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[6, 12, 6]} intensity={0.9} castShadow />
      <Floor />
      <GatewayArch alert={alert} />
      <LaneBeacons modules={snapshot.modules} />
      {([0, 1, 2] as const).map((lane) =>
        snapshot.modules[lane] ? (
          <ModuleMesh key={`${lane}-${snapshot.modules[lane]}`} kind={snapshot.modules[lane]!} lane={lane} onClick={() => onLaneClick(lane)} />
        ) : null,
      )}
      {snapshot.threats.map((t) => (
        <ThreatArrivals key={t.id} threat={t} cb={cb} />
      ))}
      <Effects events={effects} />
      <OrbitControls
        target={[0, 2, 0]}
        enablePan={false}
        minDistance={9}
        maxDistance={24}
        minPolarAngle={Math.PI / 6}
        maxPolarAngle={Math.PI / 2.15}
      />
    </Canvas>
  );
}

/**
 * ThreatArrivals wraps ThreatMesh and forwards arrivals to the director bus.
 * (Kept separate so the map over threats stays declarative.)
 */
function ThreatArrivals({ threat, cb }: { threat: Threat; cb: SceneCallbacks }) {
  if (threat.resolved) return null;
  return (
    <ThreatMesh
      threat={threat}
      onArrive={(t) => {
        const snapshot = cb.getSnapshot();
        const hit = interceptor(snapshot, t);
        const outcome: Threat["resolved"] =
          hit ? (t.kind === "legit" ? "wrongly-blocked" : "blocked")
              : (t.kind === "legit" ? "passed" : "breached");
        cb.onResolve(t, outcome);
      }}
    />
  );
}
