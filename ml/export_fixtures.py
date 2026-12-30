"""Writes ml/fixtures/bot_parity.json used by GameServer/tests/bots.rs to verify the Rust encoder and forward pass.

Run after changing tysiac_ml/encoding.py (and update GameServer/src/bot/encoding.rs accordingly).
"""

from __future__ import annotations

import argparse
import json
import os
import random
import tempfile

import torch

from tysiac_ml.encoding import FEATURE_VERSION, action_index, encode
from tysiac_ml.logs import load_samples
from tysiac_ml.model import PolicyNet, export_json, masked_logits


def main() -> None:
    here = os.path.dirname(os.path.abspath(__file__))
    p = argparse.ArgumentParser()
    p.add_argument("--logs", default=os.path.join(here, "..", "game-logs"))
    p.add_argument("--out", default=os.path.join(here, "fixtures", "bot_parity.json"))
    p.add_argument("--per-phase", type=int, default=8)
    args = p.parse_args()

    rng = random.Random(7)
    by_phase: dict[str, list] = {}
    for s in load_samples(args.logs):
        by_phase.setdefault(s.phase, []).append(s)
    picked = []
    for phase in sorted(by_phase):
        pool = by_phase[phase]
        picked += rng.sample(pool, min(args.per_phase, len(pool)))

    torch.manual_seed(7)
    model = PolicyNet([16, 8])
    with tempfile.NamedTemporaryFile("r", suffix=".json", delete=False) as tmp:
        export_json(model, tmp.name, {"fixture": True})
        model_doc = json.load(open(tmp.name, encoding="utf-8"))
    os.unlink(tmp.name)
    # Reload the rounded weights so expected logits match what Rust will compute.
    with torch.no_grad():
        for lin, layer in zip(model.linear_layers(), model_doc["layers"]):
            lin.weight.copy_(torch.tensor(layer["weights"]).view(layer["rows"], layer["cols"]))
            lin.bias.copy_(torch.tensor(layer["bias"]))
    model.eval()

    cases = []
    for s in picked:
        feats = encode(s.obs)
        legal = sorted({action_index(a, s.obs) for a in s.obs["legalActions"]} - {-1})
        with torch.no_grad():
            logits = model(torch.tensor([feats]))[0]
            mask = torch.zeros_like(logits, dtype=torch.bool)
            mask[legal] = True
            best = int(masked_logits(logits, mask).argmax())
        best_action = next(a for a in s.obs["legalActions"] if action_index(a, s.obs) == best)
        cases.append({
            "observation": s.obs,
            "features": feats,
            "legalIndices": legal,
            "logits": [round(v, 5) for v in logits.tolist()],
            "bestAction": best_action,
        })

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump({"featureVersion": FEATURE_VERSION, "model": model_doc, "cases": cases}, fh)
    print(f"wrote {len(cases)} cases -> {args.out}")


if __name__ == "__main__":
    main()
