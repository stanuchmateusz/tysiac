"""Behaviour cloning: trains a policy network on decisions from game-logs and exports it for GameServer.

Usage:
    python train.py --logs ../game-logs --out models/bot.json
"""

from __future__ import annotations

import argparse
import os
import random
from collections import defaultdict

import numpy as np
import torch
from torch import nn

from tysiac_ml.encoding import ACTION_SIZE, FEATURE_SIZE, action_index, encode
from tysiac_ml.logs import Sample, load_samples
from tysiac_ml.model import PolicyNet, export_json, masked_logits


def to_tensors(samples: list[Sample]):
    x = np.zeros((len(samples), FEATURE_SIZE), dtype=np.float32)
    mask = np.zeros((len(samples), ACTION_SIZE), dtype=bool)
    y = np.zeros(len(samples), dtype=np.int64)
    for i, s in enumerate(samples):
        x[i] = encode(s.obs)
        for a in s.obs["legalActions"]:
            idx = action_index(a, s.obs)
            if idx >= 0:
                mask[i, idx] = True
        y[i] = action_index(s.action, s.obs)
    return torch.from_numpy(x), torch.from_numpy(mask), torch.from_numpy(y)


def split_by_game(samples: list[Sample], val_frac: float, seed: int):
    games = sorted({s.game_id for s in samples})
    random.Random(seed).shuffle(games)
    n_val = max(1, int(round(len(games) * val_frac))) if len(games) > 1 else 0
    val_games = set(games[:n_val])
    train = [s for s in samples if s.game_id not in val_games]
    val = [s for s in samples if s.game_id in val_games]
    return train, val


@torch.no_grad()
def evaluate(model: PolicyNet, samples: list[Sample], tensors) -> dict:
    if not samples:
        return {}
    model.eval()
    x, mask, y = tensors
    logits = masked_logits(model(x), mask)
    loss = nn.functional.cross_entropy(logits, y).item()
    pred = logits.argmax(dim=1)
    hits: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    chance: dict[str, float] = defaultdict(float)
    for i, s in enumerate(samples):
        h = hits[s.phase]
        h[0] += int(pred[i] == y[i])
        h[1] += 1
        chance[s.phase] += 1.0 / max(1, int(mask[i].sum()))
    report = {"loss": loss, "acc": float((pred == y).float().mean())}
    for phase, (ok, total) in hits.items():
        report[f"acc/{phase}"] = ok / total
        report[f"random/{phase}"] = chance[phase] / total
        report[f"n/{phase}"] = total
    return report


def parse_mode(raw: str) -> str:
    key = raw.strip().lower()
    if key == "siadany":
        return "Siadany"
    if key in ("standard", "klasyczny"):
        return "Standard"
    raise argparse.ArgumentTypeError("mode must be Siadany or Standard")


def main() -> None:
    here = os.path.dirname(os.path.abspath(__file__))
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--logs", default=os.path.join(here, "..", "game-logs"))
    p.add_argument("--out", default=os.path.join(here, "models", "bot.json"))
    p.add_argument("--include-bots", action="store_true",
                   help="also imitate decisions of bots (required for self-play logs)")
    p.add_argument("--source", default=None,
                   help="keep only decisions with this source, e.g. search (self-play teacher). "
                        "Events with no source are dropped when this is set")
    p.add_argument("--mode", default=None, type=parse_mode,
                   help="Siadany or Standard. Writes models/bot-siadany.json or bot-standard.json unless --out is set")
    p.add_argument("--phases", default="Auction,IncreaseBet,CardDistribution,Playing")
    p.add_argument("--hidden", default="256,256", help="comma separated hidden layer sizes")
    p.add_argument("--dropout", type=float, default=0.3)
    p.add_argument("--lr", type=float, default=1e-3)
    p.add_argument("--weight-decay", type=float, default=1e-4)
    p.add_argument("--batch-size", type=int, default=256)
    p.add_argument("--epochs", type=int, default=200)
    p.add_argument("--patience", type=int, default=20, help="early stopping on validation loss")
    p.add_argument("--val-frac", type=float, default=0.15, help="fraction of whole games held out")
    p.add_argument("--seed", type=int, default=42)
    args = p.parse_args()
    default_out = os.path.join(here, "models", "bot.json")
    if args.mode and os.path.abspath(args.out) == os.path.abspath(default_out):
        args.out = os.path.join(here, "models", f"bot-{args.mode.lower()}.json")

    torch.manual_seed(args.seed)
    phases = set(args.phases.split(","))

    samples = [s for s in load_samples(args.logs)
               if s.phase in phases and (args.include_bots or not s.is_bot)
               and (args.source is None or s.source == args.source)
               and (args.mode is None or s.game_mode == args.mode)]
    if not samples:
        raise SystemExit(f"No samples found in {args.logs}")
    train, val = split_by_game(samples, args.val_frac, args.seed)
    mode_note = f" mode={args.mode}" if args.mode else ""
    print(f"samples: {len(samples)} (train {len(train)}, val {len(val)}) "
          f"from {len({s.game_id for s in samples})} games{mode_note}")

    train_t = to_tensors(train)
    val_t = to_tensors(val)

    model = PolicyNet([int(h) for h in args.hidden.split(",") if h], args.dropout)
    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=args.weight_decay)

    best_loss, best_state, best_epoch, bad_epochs = float("inf"), None, 0, 0
    x, mask, y = train_t
    for epoch in range(1, args.epochs + 1):
        model.train()
        perm = torch.randperm(len(train))
        total = 0.0
        for i in range(0, len(train), args.batch_size):
            b = perm[i:i + args.batch_size]
            loss = nn.functional.cross_entropy(masked_logits(model(x[b]), mask[b]), y[b])
            opt.zero_grad()
            loss.backward()
            opt.step()
            total += loss.item() * len(b)

        rep = evaluate(model, val, val_t) or {"loss": total / len(train), "acc": float("nan")}
        if epoch == 1 or epoch % 10 == 0:
            print(f"epoch {epoch:3d}  train_loss {total / len(train):.4f}  "
                  f"val_loss {rep['loss']:.4f}  val_acc {rep['acc']:.3f}")
        if rep["loss"] < best_loss - 1e-4:
            best_loss, best_epoch, bad_epochs = rep["loss"], epoch, 0
            best_state = {k: v.clone() for k, v in model.state_dict().items()}
        else:
            bad_epochs += 1
            if bad_epochs >= args.patience:
                print(f"early stop at epoch {epoch}")
                break

    model.load_state_dict(best_state)
    final = evaluate(model, val, val_t)
    print(f"\nbest epoch {best_epoch}, validation:")
    for k in sorted(final):
        print(f"  {k:28s} {final[k]:.4f}" if isinstance(final[k], float) else f"  {k:28s} {final[k]}")

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    export_json(model, args.out, {
        "samples": len(samples),
        "trainSamples": len(train),
        "valSamples": len(val),
        "includeBots": args.include_bots,
        "phases": sorted(phases),
        "hidden": args.hidden,
        "bestEpoch": best_epoch,
        "validation": final,
    })
    print(f"\nexported -> {args.out} ({os.path.getsize(args.out) / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
