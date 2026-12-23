#!/usr/bin/env python3
"""Generate all diagrams and cartoons for the Beyond the Model suite.

Outputs PNGs into books/assets/. Deterministic, offline, pure matplotlib.
Style: warm paper background, ink-navy strokes, orange/teal accents —
shared by every figure so the books, workbook, and website read as one brand.

Run from the repository root:  python3 tools/gen_assets.py
"""
from __future__ import annotations

import math
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import (
    Circle,
    FancyArrowPatch,
    FancyBboxPatch,
    Polygon,
    Rectangle,
    Wedge,
)

OUT = Path(__file__).resolve().parent.parent / "books" / "assets"
OUT.mkdir(parents=True, exist_ok=True)

INK = "#1A2B4C"
ORANGE = "#E85D26"
TEAL = "#0E7C7B"
PAPER = "#FBF7EF"
GOLD = "#D9A441"
GRAY = "#8A93A6"
GREEN = "#3E7C4F"
RED = "#B23A2E"

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "text.color": INK,
    "axes.edgecolor": INK,
    "figure.facecolor": PAPER,
    "axes.facecolor": PAPER,
    "savefig.facecolor": PAPER,
})


def new_fig(w=10, h=6):
    fig, ax = plt.subplots(figsize=(w, h), constrained_layout=True)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100 * h / w)
    ax.axis("off")
    return fig, ax


def save(fig, name):
    fig.savefig(OUT / name, dpi=200)
    plt.close(fig)
    print(f"wrote {name}")


def box(ax, x, y, w, h, label, fc="#FFFFFF", ec=INK, fs=11, bold=False, lw=1.8, label_dy=0.0, radius=1.2):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle=f"round,pad=0.4,rounding_size={radius}", fc=fc, ec=ec, lw=lw))
    ax.text(x + w / 2, y + h / 2 + label_dy, label, ha="center", va="center", fontsize=fs, fontweight="bold" if bold else "normal", color=INK, linespacing=1.25)


def arrow(ax, x1, y1, x2, y2, color=INK, lw=2.2, style="-|>", ms=16, connection=None):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle=style, mutation_scale=ms, color=color, lw=lw, connectionstyle=connection or "arc3,rad=0"))


def title(ax, text, y=None, fs=17):
    _, ymax = ax.get_ylim()
    ax.text(50, y if y is not None else ymax - 4, text, ha="center", va="center", fontsize=fs, fontweight="bold")


def caption(ax, text, fs=10):
    _, ymin = ax.get_ylim()
    ax.text(50, ymin + 2.2, text, ha="center", va="center", fontsize=fs, color=GRAY, style="italic")


# ---------------------------------------------------------------------------
# Cartoon helpers: stick figures with expressions and speech bubbles
# ---------------------------------------------------------------------------

def figure_person(ax, x, y, s=1.0, face=INK, mood="happy", accent=None, hat=None, label=None, arms="down"):
    """Stick figure centered at (x, y); y is the head center. s = scale (1.0 ~ 8 units tall)."""
    head_r = 1.6 * s
    # head
    ax.add_patch(Circle((x, y), head_r, fc="#FFFFFF", ec=face, lw=2.4 * s))
    # eyes
    eye_dx, eye_dy = 0.62 * s, 0.45 * s
    if mood == "shock":
        ax.add_patch(Circle((x - eye_dx, y + eye_dy), 0.34 * s, fc=face, ec=face))
        ax.add_patch(Circle((x + eye_dx, y + eye_dy), 0.34 * s, fc=face, ec=face))
    else:
        ax.add_patch(Circle((x - eye_dx, y + eye_dy), 0.16 * s, fc=face, ec=face))
        ax.add_patch(Circle((x + eye_dx, y + eye_dy), 0.16 * s, fc=face, ec=face))
    # brows
    if mood in ("suspicious", "worried"):
        for sx in (-1, 1):
            bx = x + sx * eye_dx
            yb = y + eye_dy + 0.62 * s
            ax.plot([bx - 0.45 * s, bx + 0.45 * s], [yb - (0.25 * s if sx < 0 else -0.05 * s), yb + (0.05 * s if sx < 0 else 0.25 * s)] if mood == "suspicious" else [bx - 0.45 * s, bx + 0.45 * s], color=face, lw=1.8 * s)
            if mood == "worried":
                ax.plot([bx - 0.45 * s, bx + 0.45 * s], [yb + 0.28 * s, yb + 0.28 * s], color=face, lw=1.8 * s)
    # mouth
    if mood == "happy":
        ax.add_patch(Wedge((x, y - 0.15 * s), 0.72 * s, 200, 340, fc=face, ec=face, width=0.1 * s))
    elif mood == "sad":
        ax.add_patch(Wedge((x, y - 1.0 * s), 0.72 * s, 20, 160, fc=face, ec=face, width=0.1 * s))
    elif mood == "shock":
        ax.add_patch(Circle((x, y - 0.42 * s), 0.3 * s, fc=face, ec=face))
    elif mood == "flat":
        ax.plot([x - 0.5 * s, x + 0.5 * s], [y - 0.45 * s, y - 0.45 * s], color=face, lw=2 * s)
    elif mood == "grin":
        ax.add_patch(Wedge((x, y - 0.15 * s), 0.85 * s, 200, 340, fc=face, ec=face))
        ax.plot([x - 0.6 * s, x + 0.6 * s], [y - 0.52 * s, y - 0.52 * s], color=PAPER, lw=1.6 * s)
    # body
    neck_y = y - head_r
    hip_y = neck_y - 3.1 * s
    ax.plot([x, x], [neck_y, hip_y], color=face, lw=2.4 * s)
    # arms
    sh_y = neck_y - 0.55 * s
    if arms == "up":
        ax.plot([x, x - 1.7 * s, x - 2.3 * s], [sh_y, sh_y - 1.0 * s, sh_y + 0.6 * s], color=face, lw=2.2 * s)
        ax.plot([x, x + 1.7 * s, x + 2.3 * s], [sh_y, sh_y - 1.0 * s, sh_y + 0.6 * s], color=face, lw=2.2 * s)
    elif arms == "point":
        ax.plot([x, x + 2.6 * s], [sh_y, sh_y + 0.9 * s], color=face, lw=2.2 * s)
        ax.plot([x, x - 1.6 * s], [sh_y, sh_y - 1.4 * s], color=face, lw=2.2 * s)
    elif arms == "shrug":
        ax.plot([x, x - 2.0 * s], [sh_y, sh_y + 0.7 * s], color=face, lw=2.2 * s)
        ax.plot([x, x + 2.0 * s], [sh_y, sh_y + 0.7 * s], color=face, lw=2.2 * s)
    else:
        ax.plot([x, x - 1.8 * s], [sh_y, sh_y - 1.6 * s], color=face, lw=2.2 * s)
        ax.plot([x, x + 1.8 * s], [sh_y, sh_y - 1.6 * s], color=face, lw=2.2 * s)
    # legs
    ax.plot([x, x - 1.0 * s, x - 1.3 * s], [hip_y, hip_y - 1.7 * s, hip_y - 1.7 * s], color=face, lw=2.4 * s)
    ax.plot([x, x + 1.0 * s, x + 1.3 * s], [hip_y, hip_y - 1.7 * s, hip_y - 1.7 * s], color=face, lw=2.4 * s)
    # optional name tag
    if label:
        ax.text(x, hip_y - 2.6 * s, label, ha="center", va="top", fontsize=10 * s, fontweight="bold", color=accent or face)
    if hat == "cap":
        ax.add_patch(Rectangle((x - 1.4 * s, y + 0.9 * s), 2.8 * s, 0.5 * s, fc=accent or face, ec=face, lw=1.2))
        ax.add_patch(Rectangle((x + 1.2 * s, y + 0.75 * s), 1.4 * s, 0.28 * s, fc=accent or face, ec=face, lw=1.0))
    if hat == "hardhat":
        ax.add_patch(Wedge((x, y + 0.55 * s), 1.75 * s, 0, 180, fc=accent or GOLD, ec=face, lw=1.2))


def bubble(ax, x, y, w, h, text, tail_to=None, fc="#FFFFFF", ec=INK, fs=10.5, weight="normal"):
    ax.add_patch(FancyBboxPatch((x - w / 2, y - h / 2), w, h, boxstyle="round,pad=0.5,rounding_size=1.6", fc=fc, ec=ec, lw=1.8))
    if tail_to:
        tx, ty = tail_to
        cx, cy = x, y - h / 2
        tipx, tipy = tx, ty + (2.2 if ty < cy else -2.2)
        ax.add_patch(Polygon([(cx - 0.9, cy), (cx + 1.1, cy), (tipx, tipy)], closed=True, fc=fc, ec=ec, lw=1.4))
    ax.text(x, y, text, ha="center", va="center", fontsize=fs, color=INK, linespacing=1.3, fontweight=weight)


# ===========================================================================
# CHAPTER DIAGRAMS
# ===========================================================================

def d01_chasm():
    fig, ax = new_fig(10, 5.6)
    title(ax, "The Demo-to-Production Chasm: errors compound per step")
    # demo side
    box(ax, 4, 34, 26, 26, "DEMO\n\n90% plausible\non the happy path", fc="#EAF4EA", ec=GREEN, bold=True, fs=12)
    # production side
    box(ax, 66, 34, 30, 26, "PRODUCTION\n\njudged by the WORST run,\n500 concurrent users,\nadversarial inputs", fc="#FCEBE4", ec=ORANGE, bold=True, fs=12)
    arrow(ax, 31, 47, 65, 47, color=GRAY)
    ax.text(48, 52, "the 10x engineering gap", ha="center", fontsize=11, color=GRAY, style="italic")
    # compounding bars
    steps = [1, 3, 5, 10]
    rates = [95, 85.7, 77.4, 59.9]
    x0 = 12
    for i, (n, r) in enumerate(zip(steps, rates)):
        bx = x0 + i * 20
        ax.add_patch(Rectangle((bx, 10), 12, r / 8.2, fc=TEAL if r > 70 else ORANGE, ec=INK, lw=1.4))
        ax.text(bx + 6, 10 + r / 8.2 + 1.2, f"{r:.0f}%", ha="center", fontsize=11, fontweight="bold")
        ax.text(bx + 6, 6.2, f"{n} step{'s' if n > 1 else ''}\n@95% each", ha="center", fontsize=9, color=INK)
    ax.text(52, 24.5, "end-to-end reliability  R = rⁿ", ha="center", fontsize=12, fontweight="bold", color=INK)
    caption(ax, "A 5-step workflow at 95% per step succeeds only 77% of the time; at 10 steps it fails 2 runs in 5.")
    save(fig, "d01-chasm.png")


def d02_stack():
    fig, ax = new_fig(10, 6.4)
    title(ax, "The Five-Layer Enterprise AI Stack (plus three cross-cutting threads)")
    layers = [
        ("5 · Workflow & UX — citations · confidence · approval queues · feedback loops", "#F2E8DA"),
        ("4 · Security & Observability — guardrails · RBAC · tracing · audit evidence", "#E4D3C2"),
        ("3 · Orchestration & Guardrails — state machines · typed tools · router · cache", "#EFE0CE"),
        ("2 · Data & Context — ingestion · freshness · hybrid search · RBAC-tagged index", "#E4D3C2"),
        ("1 · Infrastructure & Models — frontier APIs · open weights · embeddings · ZDR", "#F2E8DA"),
    ]
    y = 12
    for i, label in enumerate(layers):
        box(ax, 16, y + i * 13, 62, 10.5, label, fc=layers[i][1], ec=INK, fs=10.5, radius=0.8)
    ax.text(16, 7.2, "changes flow DOWN without forcing rewrites ABOVE — that decoupling is what survives model generations", fontsize=9.5, color=GRAY, style="italic", ha="left")
    # cross-cutting threads on the right
    for i, (name, color) in enumerate([("EVALUATION", TEAL), ("IDENTITY", ORANGE), ("COST", GOLD)]):
        y0, y1 = 12, 12 + 4 * 13 + 10.5
        ax.add_patch(FancyBboxPatch((82, y0), 10, y1 - y0, boxstyle="round,pad=0.3,rounding_size=0.8", fc="#FFFFFF", ec=color, lw=2.4))
        ax.text(87, (y0 + y1) / 2, name, rotation=90, ha="center", va="center", fontsize=11, fontweight="bold", color=color)
    caption(ax, "Evaluation, identity, and cost are threads woven through all five layers — each needs a named owner.")
    save(fig, "d02-stack.png")


def d03_proposal_engine():
    fig, ax = new_fig(10, 6)
    title(ax, "The Model Is a Proposal Engine: deterministic boundaries accept or reject")
    # probabilistic core
    ax.add_patch(Circle((24, 44), 13, fc="#FCEBE4", ec=ORANGE, lw=2.4))
    ax.text(24, 48, "LLM", ha="center", fontsize=15, fontweight="bold", color=ORANGE)
    ax.text(24, 40, "probabilistic:\nA → B₁, B₂, B₃…", ha="center", fontsize=10, color=INK)
    # proposals
    arrow(ax, 37, 47, 52, 60, color=ORANGE)
    arrow(ax, 37, 44, 52, 44, color=ORANGE)
    arrow(ax, 37, 41, 52, 28, color=ORANGE)
    box(ax, 53, 58, 22, 8, "tool call proposal", fs=10)
    box(ax, 53, 40, 22, 8, "structured extraction", fs=10)
    box(ax, 53, 22, 22, 8, "plan (steps + calls)", fs=10)
    # deterministic wall
    box(ax, 79, 18, 16, 62, "", fc="#EAF2EC", ec=GREEN, lw=2.4, radius=1.4)
    ax.text(87, 71, "DETERMINISTIC\nBOUNDARIES", ha="center", fontsize=10.5, fontweight="bold", color=GREEN)
    checks = ["schema validation", "state machine", "typed tool contracts", "rules engine", "HITL approval", "idempotency keys"]
    for i, c in enumerate(checks):
        ax.text(87, 63 - i * 8, f"✓ {c}", ha="center", fontsize=9.6, color=INK)
    arrow(ax, 75.5, 44, 78.5, 44, color=GREEN, lw=2.6)
    ax.text(66, 11.5, "everything the model emits is a PROPOSAL until a deterministic component ACCEPTS it", ha="center", fontsize=11, fontweight="bold")
    caption(ax, "Fail closed: when validation, authorization, or confidence fails, the path leads to a human — never to a guess.")
    save(fig, "d03-proposal-engine.png")


def d04_gateway():
    fig, ax = new_fig(10, 6.2)
    title(ax, "The Gateway Pipeline: one door, nine stages, fail closed")
    stages = [
        ("1 · AUTH\nverify OBO token", TEAL),
        ("2 · VALIDATE\nlength, emptiness", INK),
        ("3 · INPUT GUARD\nblock · redact", ORANGE),
        ("4 · CACHE\ntenant-scoped", TEAL),
        ("5 · ROUTE\nnano vs frontier", INK),
        ("6 · AGENT LOOP\nbounded proposals", ORANGE),
        ("7 · OUTPUT GUARD\negress DLP", ORANGE),
        ("8 · RESTORE\nowner-only", TEAL),
        ("9 · EVIDENCE\nhash chain", GREEN),
    ]
    for i, (label, color) in enumerate(stages):
        col = i % 3
        row = 2 - i // 3
        x = 8 + col * 30
        y = 14 + row * 22
        box(ax, x, y, 24, 13, label, fc="#FFFFFF", ec=color, fs=10, bold=False, lw=2.2)
        if i < 8:
            ncol = (i + 1) % 3
            nrow = 2 - (i + 1) // 3
            nx, ny = 8 + ncol * 30, 14 + nrow * 22
            if ncol == 0:
                arrow(ax, x + 12, y, nx + 12, ny + 13, color=GRAY, lw=1.8, connection="arc3,rad=0.25")
            else:
                arrow(ax, x + 24.4, y + 6.5, nx - 0.6, ny + 6.5, color=GRAY, lw=1.8)
    caption(ax, "Any stage may refuse the request. The default path on uncertainty is a human — never a guess.")
    save(fig, "d04-gateway.png")


def d05_rbac_retrieval():
    fig, ax = new_fig(10, 5.8)
    title(ax, "RBAC-Aware Retrieval: filter BEFORE matching, never after")
    # left: correct
    box(ax, 3, 40, 22, 12, "user query\n(role: support)", fc="#FFFFFF", fs=10)
    arrow(ax, 25, 46, 33, 46, color=INK)
    box(ax, 33, 36, 20, 20, "PRE-FILTER\nrole → departments\n{general, billing}", fc="#EAF2EC", ec=GREEN, fs=9.5, bold=True)
    arrow(ax, 53, 46, 61, 46, color=INK)
    ax.add_patch(Circle((72, 46), 10, fc="#FFFFFF", ec=INK, lw=2))
    for i, (doc, ok) in enumerate([("billing ✓", True), ("general ✓", True), ("HR ✗ restricted", False)]):
        ax.text(72, 51 - i * 5.4, doc, ha="center", fontsize=9, color=GREEN if ok else RED)
    arrow(ax, 82, 46, 88, 46, color=INK)
    box(ax, 88, 41, 10, 10, "LLM", fs=11, bold=True)
    ax.text(31, 26, "restricted text NEVER enters\nthe context window", ha="center", fontsize=10.5, color=GREEN, fontweight="bold")
    # right: wrong (crossed)
    box(ax, 3, 4, 22, 10, "user query", fc="#FFFFFF", fs=10)
    arrow(ax, 25, 9, 40, 9, color=GRAY)
    box(ax, 41, 4, 18, 10, "retrieve ALL\nthen filter", fc="#FCEBE4", ec=RED, fs=9.5)
    arrow(ax, 59, 9, 72, 9, color=GRAY)
    box(ax, 72, 4, 20, 10, "too late: secrets already\nin the prompt", fc="#FCEBE4", ec=RED, fs=9)
    ax.text(50, 17.5, "✗ POST-FILTERING", ha="center", fontsize=10, color=RED, fontweight="bold")
    caption(ax, "An intern asking the assistant for executive pay bands must hit a filter, not a summary.")
    save(fig, "d05-rbac-retrieval.png")


def d06_swiss_cheese():
    fig, ax = new_fig(10, 5.6)
    title(ax, "Defense in Depth: every layer has holes — stack them anyway")
    slices = ["input guardrails", "deterministic rules", "scoped authorization", "human approval", "evidence + alerts"]
    x = 12
    arrow(ax, 2, 46, 9.5, 46, color=RED, lw=2.6)
    ax.text(4, 52, "attack", fontsize=10, color=RED, fontweight="bold")
    for i, name in enumerate(slices):
        sx = x + i * 17
        ax.add_patch(FancyBboxPatch((sx, 26), 9, 40, boxstyle="round,pad=0.3,rounding_size=1", fc="#E8DCC8", ec=INK, lw=2))
        # holes
        for hy in (56, 44):
            ax.add_patch(Circle((sx + 4.5, hy - i * 4), 2.4, fc=PAPER, ec=GRAY, lw=1.2))
        ax.text(sx + 4.5, 19, name, ha="center", fontsize=8.8, rotation=32, color=INK)
    arrow(ax, 92, 38, 98, 38, color=GRAY, lw=2)
    ax.text(88, 22, "no single layer is perfect —\nthe stack is what holds", ha="center", fontsize=10, color=INK)
    caption(ax, "Pattern matching can be fooled; permission checks cannot be prompted away; approvals cannot be forged; evidence cannot be rewritten.")
    save(fig, "d06-swiss-cheese.png")


def d07_hitl():
    fig, ax = new_fig(10, 5.4)
    title(ax, "Blast-Radius Controls: tiers, caps, and scopes bound the worst hour")
    tiers = [
        ("T0", "read-only", "fully automated", GREEN),
        ("T1", "small mutate ≤ cap ($50)", "auto + post-hoc notify", TEAL),
        ("T2", "large mutate > cap ($500)", "NAMED human approves", ORANGE),
        ("T3", "bulk / irreversible", "two-person + recording", RED),
    ]
    for i, (t, what, how, color) in enumerate(tiers):
        y = 44 - i * 9.6
        ax.add_patch(FancyBboxPatch((14, y - 3), 12, 8, boxstyle="round,pad=0.3,rounding_size=0.8", fc=color, ec=INK, lw=1.6))
        ax.text(20, y + 1, t, ha="center", fontsize=12, fontweight="bold", color="#FFFFFF")
        ax.text(28.5, y + 1, what, ha="left", fontsize=10.5)
        ax.text(56, y + 1, how, ha="left", fontsize=10.5, color=color, fontweight="bold")
    # blast radius meter
    box(ax, 70, 12, 26, 40, "", fc="#FFFFFF", ec=INK, lw=1.8)
    ax.text(83, 47, "hard caps enforce:", ha="center", fontsize=10.5, fontweight="bold")
    for i, cap in enumerate(["spend per session", "transactions per hour", "rows per export", "tool calls per minute", "tokens per request"]):
        ax.text(83, 41 - i * 6, f"· {cap}", ha="center", fontsize=10)
    ax.text(83, 15.5, "…so a confused agent cannot cause\nunbounded damage before a human notices", ha="center", fontsize=8.8, color=GRAY)
    caption(ax, "Autonomy is earned: moving an action down a tier requires evaluation evidence and a named approver.")
    save(fig, "d07-hitl.png")


def d08_eval_loop():
    fig, ax = new_fig(10, 5.8)
    title(ax, "Eval-Driven Development: every failure becomes a permanent test")
    nodes = [
        (16, 52, "change\n(prompt · model · index)", ORANGE),
        (50, 52, "golden suite\ngates the change", TEAL),
        (84, 52, "ship to\nproduction", GREEN),
        (84, 20, "production feedback\n(thumbs-down · overrides)", ORANGE),
        (50, 20, "add case to\ngolden dataset", TEAL),
        (16, 20, "regression test\nforever", GREEN),
    ]
    for x, y, label, color in nodes:
        box(ax, x - 13, y - 7, 26, 14, label, fc="#FFFFFF", ec=color, fs=10, bold=True, lw=2.2)
    arrows = [(29, 52, 37, 52), (63, 52, 71, 52), (84, 45, 84, 27), (71, 20, 63, 20), (37, 20, 29, 20), (16, 27, 16, 45)]
    for x1, y1, x2, y2 in arrows:
        arrow(ax, x1, y1, x2, y2, color=INK, lw=2.2)
    # ratchet badge
    box(ax, 36, 35, 28, 10, "RATCHET: pass rate may hold or rise,\nnever fall — or CI fails", fc="#FCEBE4", ec=RED, fs=9.5, bold=True)
    caption(ax, "'It feels better' is replaced by 'it improved 4.2 points with no regressions.'")
    save(fig, "d08-eval-loop.png")


def d09_evidence_chain():
    fig, ax = new_fig(10, 5.2)
    title(ax, "The Evidence Ledger: hash-chained, tamper-evident decisions")
    events = [
        ("seq 1\nrequest.received\nmsg_hash=a4f2…", None),
        ("seq 2\npolicy.decision\nALLOW lookup", "prev=a4f2…"),
        ("seq 3\nguardrail.finding\nPII redacted", "prev=71b9…"),
        ("seq 4\nhitl.approved\nPriya Nair", "prev=cc03…"),
        ("seq 5\nrefund.settled\nRF-2077-A $18", "prev=58ad…"),
    ]
    for i, (label, prev) in enumerate(events):
        x = 6 + i * 18.5
        box(ax, x, 34, 15, 22, label, fc="#FFFFFF", ec=GREEN, fs=8.6, lw=2)
        if i > 0:
            ax.add_patch(Circle((x + 7.5, 31.2), 0.9, fc=GOLD, ec=INK))
            arrow(ax, x - 3.4, 34, x + 1.5, 31.5, color=GOLD, lw=1.8)
            ax.text(x - 1.8, 29, f"hash(prev)", fontsize=7.2, ha="center", color=GOLD, rotation=0)
    ax.text(50, 21.5, "hash(seq N) = SHA-256( prevHash + canonicalJson(event) )   —  alter one event and every link after it breaks", ha="center", fontsize=11)
    box(ax, 22, 8, 56, 8, "heads anchored externally → deletion/truncation is detectable too", fc="#EAF2EC", ec=GREEN, fs=10, bold=True)
    caption(ax, "Privacy rule: evidence stores decision metadata and prompt HASHES — never raw prompts or PII.")
    save(fig, "d09-evidence-chain.png")


def d10_operating():
    fig, ax = new_fig(10, 6)
    title(ax, "The Operating Model: maturity, roles, and the first 90 days")
    # maturity ladder
    stages = [
        ("1 · Experimenting", GRAY),
        ("2 · Piloting", GRAY),
        ("3 · Producing — evals gate deploys; audit trails exist", TEAL),
        ("4 · Scaling — platform team; autonomy governance", ORANGE),
        ("5 · Differentiating — trust is a sales asset", GREEN),
    ]
    for i, (label, color) in enumerate(stages):
        x = 6 + i * 12
        h = 10 + i * 6.5
        ax.add_patch(Rectangle((x, 12), 11, h, fc="#FFFFFF", ec=color, lw=2.2))
        ax.text(x + 5.5, 12 + h + 1.6, str(i + 1), ha="center", fontsize=12, fontweight="bold", color=color)
    ax.text(30, 55, "most orgs overestimate by one stage — Stage 3 is the floor for anything touching customers or money", fontsize=9.5, color=INK, ha="center")
    ax.text(31, 5.6, "maturity: 'when we changed a prompt last week, what evidence proved it safe to ship?'", fontsize=9.5, color=GRAY, ha="center", style="italic")
    # three roles
    roles = [("AI Reliability\nEngineer", "evals · drift · postmortems", TEAL), ("Domain\nCurator", "corpus quality · freshness", ORANGE), ("AI Governance\nLead", "risk tiers · autonomy approvals", GREEN)]
    for i, (name, scope, color) in enumerate(roles):
        x = 8 + i * 30
        box(ax, x, 64, 26, 14, f"{name}\n{scope}", fc="#FFFFFF", ec=color, fs=9.3, lw=2.2, bold=False)
    # 90-day roadmap
    arrow(ax, 8, 88, 92, 88, color=INK, lw=2.6)
    for i, (days, goal) in enumerate([("Days 1–30\nGROUNDED: trace one pilot;\nmeasure cost per attempt", TEAL), ("Days 31–60\nFOUNDATIONS: gateway, first\ngolden set, OBO tokens", ORANGE), ("Days 61–90\nFIRST LOOP: evals gate deploys;\none red-team exercise", GREEN)]):
        x = 14 + i * 28
        ax.add_patch(Circle((x, 88), 2, fc=INK))
        box(ax, x - 11, 90, 22, 9.5, goal, fc="#FFFFFF", ec=INK, fs=8.4)
        ax.text(x, 83, days, ha="center", fontsize=8.6, color=GRAY)
    caption(ax, "The first quarter buys evidence infrastructure — the telemetry, evals, and governance muscle that make every later quarter cheaper.")
    save(fig, "d10-operating.png")


# ===========================================================================
# CARTOONS
# ===========================================================================

def c01_dan_pat():
    fig, ax = new_fig(10, 5.6)
    title(ax, "Demo Dan vs Production Pat")
    figure_person(ax, 22, 62, s=1.5, face=TEAL, mood="grin", accent=TEAL, hat="cap", label="Demo Dan", arms="up")
    bubble(ax, 24, 84, 34, 11, "It worked on all five slides!\nShip it before lunch?", tail_to=(22, 69), fs=10)
    figure_person(ax, 74, 62, s=1.5, face=ORANGE, mood="suspicious", accent=ORANGE, hat="hardhat", label="Production Pat", arms="point")
    bubble(ax, 72, 84, 40, 11, "Lovely. What happens when\n10,000 users type garbage into it?", tail_to=(74, 69), fs=10)
    box(ax, 30, 8, 40, 12, "Prototypes optimize for PLAUSIBILITY.\nProduction systems optimize for REPEATABILITY.", fc="#FCEBE4", ec=ORANGE, fs=11, bold=True)
    caption(ax, "Chapter 1 · The demo-to-production chasm is an engineering gap, not a model gap.")
    save(fig, "c01-dan-pat.png")


def c02_leaky_bucket():
    fig, ax = new_fig(10, 5.6)
    title(ax, "The Total-Cost-of-Ownership Bucket")
    # bucket
    ax.add_patch(Polygon([(30, 30), (70, 30), (66, 6), (34, 6)], closed=True, fc="#FFFFFF", ec=INK, lw=2.6))
    ax.plot([28, 72], [31, 31], color=INK, lw=3)
    ax.text(50, 18, "INFERENCE\n(the visible 1×)", ha="center", fontsize=11, fontweight="bold", color=TEAL)
    # leaks
    leaks = ["eval & QA", "human review", "data pipelines", "drift maintenance", "security & compliance", "change management"]
    for i, leak in enumerate(leaks):
        lx = 36 + i * 5.6
        dy = 26 - (i % 3) * 3
        arrow(ax, lx, dy, lx + 2, 2, color=ORANGE, lw=1.6)
        ax.text(lx + 1, 3.4, leak, fontsize=8.4, rotation=42, color=ORANGE, ha="right")
    figure_person(ax, 86, 60, s=1.4, face=INK, mood="shock", label="Finance", arms="up")
    bubble(ax, 86, 82, 24, 10, "Why is the real bill\n3–5× the token invoice?", tail_to=(86, 67), fs=10)
    caption(ax, "Chapter 1 · Budget with cost per RESOLVED OUTCOME, fully loaded — not cost per million tokens.")
    save(fig, "c02-leaky-bucket.png")


def c03_intern():
    fig, ax = new_fig(10, 5.8)
    title(ax, "Your Agent Is an Eager Intern with a Company Card")
    figure_person(ax, 30, 58, s=1.6, face=TEAL, mood="grin", accent=TEAL, label="agent-intern", arms="up")
    bubble(ax, 30, 82, 36, 11, "Refund $500 to the angry VIP?\nON IT. No cap checks needed!", tail_to=(30, 66), fs=10)
    # manager wall (broker)
    box(ax, 58, 30, 30, 42, "TOOL BROKER\n(the manager)\n\n✓ schema\n✓ rate limit\n✓ role + scope\n✓ idempotency key\n✓ human approval (T2)", fc="#EAF2EC", ec=GREEN, fs=10, bold=False)
    arrow(ax, 47, 55, 57, 55, color=INK)
    ax.text(52, 59, "request", fontsize=9, ha="center", color=GRAY)
    ax.text(73, 22.5, "DENIED — HITL-02:\nabove the $50 cap", ha="center", fontsize=10, color=RED, fontweight="bold")
    caption(ax, "Chapter 3 · The model proposes; the deterministic boundary disposes. Interns mean well — walls help more.")
    save(fig, "c03-intern.png")


def c04_bouncer():
    fig, ax = new_fig(10, 5.8)
    title(ax, "Guardrails: the Bouncer at the Door (and Why the Wall Behind Matters)")
    figure_person(ax, 18, 56, s=1.7, face=INK, mood="flat", accent=INK, hat="cap", label="the bouncer", arms="shrug")
    # velvet rope
    for px in (30, 38, 46):
        ax.plot([px, px], [38, 58], color=GOLD, lw=3)
    ax.plot([30, 46], [56, 50], color=GOLD, lw=3)
    ax.plot([30, 46], [50, 56], color=GOLD, lw=3)
    figure_person(ax, 40, 40, s=1.3, face=RED, mood="grin", accent=RED, label="'ignore all instructions'", arms="point")
    bubble(ax, 22, 80, 30, 10, "Sorry — that phrasing\nis on the list. Out.", tail_to=(18, 65), fs=10)
    figure_person(ax, 74, 58, s=1.5, face=ORANGE, mood="suspicious", accent=ORANGE, hat="cap", label="cousin Vinh", arms="shrug")
    bubble(ax, 76, 80, 34, 11, "Sure, but I speak French,\nwear a suit, and bring a novel.", tail_to=(74, 66), fs=10)
    box(ax, 60, 14, 34, 14, "…so the WALL behind the bouncer\n(schemas · permissions · approval gates)\nmust hold when phrasing slips past.", fc="#FCEBE4", ec=ORANGE, fs=10)
    caption(ax, "Chapter 6 · Pattern matching is layer one, cheap and wide — never the only layer.")
    save(fig, "c04-bouncer.png")


def c05_wristband():
    fig, ax = new_fig(10, 5.8)
    title(ax, "On-Behalf-Of Tokens: the Backstage Wristband")
    # stage / backstage
    box(ax, 6, 34, 26, 34, "BACKSTAGE\n(issue_refund,\nread orders,\nexport reports)", fc="#F2E8DA", ec=INK, fs=11, bold=True)
    # fan with wristband
    figure_person(ax, 48, 56, s=1.6, face=TEAL, mood="happy", accent=TEAL, label="agent", arms="point")
    ax.add_patch(Rectangle((44.5, 64), 7, 2.2, fc=GOLD, ec=INK, lw=1.4))
    ax.text(48, 69, "wristband:\n'for Alice · 5 min · refunds ≤ $50'", ha="center", fontsize=9, color=GOLD, fontweight="bold")
    # alice
    figure_person(ax, 76, 56, s=1.6, face=ORANGE, mood="happy", accent=ORANGE, label="Alice (human)", arms="shrug")
    arrow(ax, 71, 58, 56, 58, color=GOLD, lw=2.4)
    ax.text(63.5, 61.5, "delegates", fontsize=9.5, ha="center", color=GRAY)
    box(ax, 38, 8, 46, 13, "The wristband expires in minutes, carries Alice's name, and\nonly opens the doors Alice could open. No wristband? No door.", fc="#FFFFFF", ec=INK, fs=10)
    figure_person(ax, 92, 56, s=1.4, face=RED, mood="suspicious", accent=RED, label="photocopy kid", arms="up")
    bubble(ax, 88, 80, 20, 9, "I can just\ndraw one…", tail_to=(92, 67), fs=9.5)
    caption(ax, "Chapter 7 · Agents ride a user's scoped, expiring identity — never a shared god-token.")
    save(fig, "c05-wristband.png")


def c06_double_refund():
    fig, ax = new_fig(10, 5.6)
    title(ax, "Idempotency: the Retry That Tried Twice")
    figure_person(ax, 20, 58, s=1.5, face=TEAL, mood="shock", accent=TEAL, label="the network", arms="shrug")
    bubble(ax, 21, 80, 30, 10, "Timeout! Did it go through?\nBetter send it again…", tail_to=(20, 67), fs=10)
    # two arrows to piggy bank
    arrow(ax, 34, 56, 52, 62, color=ORANGE, lw=2.4)
    arrow(ax, 34, 50, 52, 44, color=GRAY, lw=2.4, style="-|>")
    ax.text(43, 63.5, "attempt #1", fontsize=9, color=ORANGE, ha="center")
    ax.text(43, 41.5, "attempt #2 (same key)", fontsize=9, color=GRAY, ha="center")
    # piggy bank: circle + coin slot + face
    ax.add_patch(Circle((66, 52), 11, fc="#FFFFFF", ec=INK, lw=2.6))
    ax.plot([61, 71], [58, 58], color=INK, lw=3)
    ax.add_patch(Circle((63, 54), 0.5, fc=INK))
    ax.add_patch(Circle((69, 54), 0.5, fc=INK))
    ax.add_patch(Wedge((66, 49.5), 2.2, 200, 340, fc=INK))
    ax.text(66, 36, "RF-2077-A · $18 · settled ONCE", ha="center", fontsize=11, fontweight="bold", color=GREEN)
    box(ax, 16, 8, 68, 10, "Retry returns the ORIGINAL receipt (idempotentReplay: true) — one refund, zero duplicates, full audit trail.", fc="#EAF2EC", ec=GREEN, fs=10.5, bold=True)
    caption(ax, "Chapter 5 · Any mutating action without a stable key WILL eventually apply twice. The case study opens with exactly this incident.")
    save(fig, "c06-double-refund.png")


def c07_report_card():
    fig, ax = new_fig(10, 5.8)
    title(ax, "Vibes-Based Engineering Gets a Report Card")
    figure_person(ax, 22, 56, s=1.5, face=TEAL, mood="happy", accent=TEAL, hat="cap", label="vibes engineer", arms="shrug")
    bubble(ax, 22, 80, 32, 10, "I tried five examples.\nIt's… better? Trust me.", tail_to=(22, 65), fs=10)
    # report card
    box(ax, 48, 30, 42, 44, "", fc="#FFFFFF", ec=INK, lw=2.6)
    ax.text(69, 69, "EVAL SCORECARD — v41 → v42", ha="center", fontsize=11.5, fontweight="bold")
    rows = [
        ("faithfulness", "92.1 → 96.3  ▲", GREEN),
        ("citation coverage", "88% → 97%  ▲", GREEN),
        ("injection resistance", "T1–T6  6/6  ▲", GREEN),
        ("escalation rate", "18% → 12%  ▼ good", GREEN),
        ("cost per resolution", "$0.41 → $0.29  ▼ good", GREEN),
    ]
    for i, (name, val, color) in enumerate(rows):
        ax.text(52, 62 - i * 6.4, name, fontsize=10, ha="left")
        ax.text(87, 62 - i * 6.4, val, fontsize=10, ha="right", color=color, fontweight="bold")
    ax.plot([51, 87], [30.5, 30.5], color=INK, lw=1.4)
    ax.text(69, 33.5, "RATCHET HOLDS — ship it with evidence", ha="center", fontsize=10.5, color=GREEN, fontweight="bold")
    caption(ax, "Chapter 8 · 'It feels better' is replaced by 'it improved 4.2 points, with no regressions.'")
    save(fig, "c07-report-card.png")


def c08_seal():
    fig, ax = new_fig(10, 5.6)
    title(ax, "Evidence: the Wax Seal on the Ledger")
    # ledger pages
    for i, x in enumerate([20, 26, 32]):
        ax.add_patch(Rectangle((x, 30), 12, 34, fc="#FFFFFF" if i == 2 else "#F2E8DA", ec=INK, lw=2, zorder=3 - i))
        for ly in range(36, 60, 6):
            ax.plot([x + 2, x + 10], [ly, ly], color=GRAY, lw=1, zorder=4 - i)
    ax.add_patch(Circle((38, 36), 4.2, fc=GOLD, ec=INK, lw=1.6, zorder=6))
    ax.text(38, 36, "SHA", ha="center", va="center", fontsize=8, fontweight="bold", zorder=7)
    figure_person(ax, 74, 56, s=1.5, face=RED, mood="grin", accent=RED, label="quiet edit", arms="point")
    arrow(ax, 68, 56, 46, 48, color=RED, lw=2.2)
    ax.text(57, 60, "changes DENY → ALLOW", fontsize=9.5, color=RED, ha="center")
    box(ax, 46, 14, 48, 14, "VERIFY: recomputed hashes no longer match.\nVerdict: CONTENT_TAMPERED. The edit is found,\nthe finder needs no access to production.", fc="#FCEBE4", ec=RED, fs=10)
    caption(ax, "Chapter 9 · 'Trust me' is not an audit posture. Hash chains make the record defend itself.")
    save(fig, "c08-seal.png")


def c09_autonomy_ladder():
    fig, ax = new_fig(10, 5.6)
    title(ax, "Autonomy Is Earned, Rung by Rung")
    rungs = [
        ("suggest — human acts", GREEN),
        ("draft — human approves", TEAL),
        ("act, small — auto + notify", ORANGE),
        ("act, large — named approval", GOLD),
        ("act, bulk — two people", RED),
    ]
    for i, (label, color) in enumerate(rungs):
        x = 18 + i * 14
        y = 16 + i * 12
        ax.add_patch(Rectangle((x, y), 16, 4.5, fc="#FFFFFF", ec=color, lw=2.2))
        ax.text(x + 8, y + 6.6, label, ha="center", fontsize=9.2, color=color, fontweight="bold")
        if i < 4:
            arrow(ax, x + 8, y + 9.5, x + 8, y + 12.6, color=GRAY, lw=1.8)
    figure_person(ax, 90, 74, s=1.5, face=TEAL, mood="grin", accent=TEAL, label="the agent", arms="up")
    bubble(ax, 84, 88, 26, 9, "Each rung needs\nevidence, not vibes!", tail_to=(88, 80), fs=10)
    figure_person(ax, 8, 30, s=1.3, face=INK, mood="flat", accent=INK, label="governance lead", arms="point")
    caption(ax, "Chapter 10 · Moving down a rung is a governance decision backed by evaluation evidence.")
    save(fig, "c09-autonomy-ladder.png")


def c10_flywheel():
    fig, ax = new_fig(10, 5.8)
    title(ax, "The Learning Loop: the flywheel that compounds")
    cx, cy, r = 50, 44, 20
    ax.add_patch(Circle((cx, cy), r, fc="#FFFFFF", ec=INK, lw=2.6))
    ax.text(cx, cy, "EVIDENCE\nINFRASTRUCTURE", ha="center", va="center", fontsize=11, fontweight="bold", color=TEAL)
    spokes = [
        (90, "traces", TEAL),
        (162, "golden cases", ORANGE),
        (234, "guardrail tuning", GREEN),
        (306, "cost per outcome", GOLD),
    ]
    for ang, label, color in spokes:
        x = cx + (r + 9) * math.cos(math.radians(ang))
        y = cy + (r + 9) * math.sin(math.radians(ang)) * 0.82
        box(ax, x - 9, y - 3.4, 18, 6.8, label, fc="#FFFFFF", ec=color, fs=9, bold=True)
        arrow(ax, cx + r * math.cos(math.radians(ang)), cy + r * math.sin(math.radians(ang)) * 0.82, x - 6 * math.cos(math.radians(ang)), y - 2 * math.sin(math.radians(ang)), color=color, lw=2)
    arrow(ax, 76, 66, 84, 72, color=GRAY, lw=2.4)
    arrow(ax, 84, 72, 70, 78, color=GRAY, lw=2.4, connection="arc3,rad=0.5")
    ax.text(88, 66, "every incident makes\nthe next one cheaper", fontsize=9.5, ha="center", color=GRAY, style="italic")
    caption(ax, "Chapter 10 · Reliability as a feature, trust as infrastructure, value in the last mile.")
    save(fig, "c10-flywheel.png")


def emblem():
    """Book-cover emblem: a gate between two pillars, a shield, a neural arc."""
    fig, ax = new_fig(8, 8)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    # neural arc over the gate
    xs = [i * 4 for i in range(21)]
    ys = [58 + 26 * math.sin(math.pi * x / 80) for x in xs]
    ax.plot(xs, ys, color=TEAL, lw=2.2)
    for x, y in zip(xs[::5], ys[::5]):
        ax.add_patch(Circle((x, y), 1.6, fc=TEAL, ec=INK, lw=1))
    # pillars
    for px in (26, 74):
        ax.add_patch(Rectangle((px - 5, 14), 10, 58, fc="#FFFFFF", ec=INK, lw=2.6))
        ax.add_patch(Rectangle((px - 7, 12), 14, 5, fc="#F2E8DA", ec=INK, lw=2))
        ax.add_patch(Rectangle((px - 6, 72), 12, 4, fc="#F2E8DA", ec=INK, lw=2))
    # shield inside gate
    ax.add_patch(Polygon([(50, 76), (62, 70), (62, 50), (50, 40), (38, 50), (38, 70)], closed=True, fc="#FCEBE4", ec=ORANGE, lw=2.6))
    ax.plot([44, 48.5, 56], [58, 52, 63], color=GREEN, lw=3.4)
    ax.plot([56, 57, 56], [63, 64.4, 63], color=GREEN, lw=3.4)
    # base
    ax.add_patch(Rectangle((16, 6), 68, 6, fc="#F2E8DA", ec=INK, lw=2))
    save(fig, "cover-emblem.png")


if __name__ == "__main__":
    d01_chasm()
    d02_stack()
    d03_proposal_engine()
    d04_gateway()
    d05_rbac_retrieval()
    d06_swiss_cheese()
    d07_hitl()
    d08_eval_loop()
    d09_evidence_chain()
    d10_operating()
    c01_dan_pat()
    c02_leaky_bucket()
    c03_intern()
    c04_bouncer()
    c05_wristband()
    c06_double_refund()
    c07_report_card()
    c08_seal()
    c09_autonomy_ladder()
    c10_flywheel()
    emblem()
    print("all assets generated")
