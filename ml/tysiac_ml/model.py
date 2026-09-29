from __future__ import annotations

import json
from datetime import datetime, timezone

import torch
from torch import nn

from .encoding import ACTION_SIZE, FEATURE_SIZE, FEATURE_VERSION

MODEL_FORMAT = "tysiac-mlp"


class PolicyNet(nn.Module):
    def __init__(self, hidden: list[int], dropout: float = 0.0):
        super().__init__()
        layers: list[nn.Module] = []
        prev = FEATURE_SIZE
        for h in hidden:
            layers += [nn.Linear(prev, h), nn.ReLU(), nn.Dropout(dropout)]
            prev = h
        layers.append(nn.Linear(prev, ACTION_SIZE))
        self.net = nn.Sequential(*layers)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)

    def linear_layers(self) -> list[nn.Linear]:
        return [m for m in self.net if isinstance(m, nn.Linear)]


def masked_logits(logits: torch.Tensor, mask: torch.Tensor) -> torch.Tensor:
    return logits.masked_fill(~mask, -1e9)


def export_json(model: PolicyNet, path: str, meta: dict) -> None:
    """Writes weights in the format read by GameServer/Services/Bot/NeuralBotModel.cs."""
    linears = model.linear_layers()
    layers = []
    for i, lin in enumerate(linears):
        w = lin.weight.detach().cpu()
        layers.append({
            "rows": w.shape[0],
            "cols": w.shape[1],
            "weights": [round(v, 6) for v in w.flatten().tolist()],
            "bias": [round(v, 6) for v in lin.bias.detach().cpu().tolist()],
            "activation": "linear" if i == len(linears) - 1 else "relu",
        })
    doc = {
        "format": MODEL_FORMAT,
        "featureVersion": FEATURE_VERSION,
        "inputSize": FEATURE_SIZE,
        "actionSize": ACTION_SIZE,
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "meta": meta,
        "layers": layers,
    }
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, separators=(",", ":"))
