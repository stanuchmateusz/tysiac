"""Replays JSONL game-logs into per-decision player observations (no hidden information)."""

from __future__ import annotations

import glob
import json
import os
from collections import OrderedDict
from dataclasses import dataclass
from typing import Iterator

SUPPORTED_SCHEMA = 1


@dataclass
class Sample:
    game_id: str
    phase: str
    is_bot: bool
    obs: dict
    action: str
    source: str | None = None
    game_mode: str | None = None


def iter_events(log_dir: str) -> Iterator[dict]:
    for path in sorted(glob.glob(os.path.join(log_dir, "*.jsonl"))):
        with open(path, encoding="utf-8") as fh:
            for line_no, line in enumerate(fh, 1):
                line = line.strip()
                if not line:
                    continue
                try:
                    yield json.loads(line)
                except json.JSONDecodeError:
                    print(f"warn: skipping malformed line {path}:{line_no}")


def group_by_game(events: Iterator[dict]) -> "OrderedDict[str, list[dict]]":
    games: OrderedDict[str, list[dict]] = OrderedDict()
    for ev in events:
        if ev.get("schemaVersion") != SUPPORTED_SCHEMA:
            continue
        games.setdefault(ev["gameId"], []).append(ev)
    return games


def build_observation(ev: dict, played: list[dict], given: list[dict]) -> dict:
    """Actor's view at decision time. Mirrors GameService.BuildBotObservation on the server."""
    oracle = ev["oracle"]
    seat = ev["actor"]["seat"]
    seats = sorted(oracle["seats"], key=lambda s: s["seat"])
    table = oracle["cardsOnTable"]
    return {
        "phase": ev["phase"],
        "gameMode": ev["gameMode"],
        "numSeats": len(seats),
        "seat": seat,
        "seatTeams": [s.get("team") for s in seats],
        "hand": list(seats[seat]["hand"]),
        "cardsOnTable": list(table),
        "tableSeats": list(oracle["tableSeats"]),
        "playedCards": [p for p in played if p["card"] not in table],
        "givenCards": [{"card": g["card"], "targetSeat": g["targetSeat"]} for g in given if g["fromSeat"] == seat],
        "trump": oracle.get("trump"),
        "queuedTrump": oracle.get("queuedTrump"),
        "currentBet": oracle["currentBet"],
        "bidWinnerSeat": oracle.get("bidWinnerSeat"),
        "passedSeats": list(oracle["passedSeats"]),
        "teamRoundPoints": dict(oracle["teamRoundPoints"]),
        "teamTotalScores": dict(oracle["teamTotalScores"]),
        "melds": [{"suit": m["suit"], "team": m["team"]} for m in oracle["melds"]],
        "legalActions": list(ev.get("legalActions") or []),
    }


def replay_game(events: list[dict]) -> Iterator[Sample]:
    from .encoding import chosen_action_string

    played: list[dict] = []
    given: list[dict] = []
    round_idx = None
    for ev in events:
        if ev["roundIdx"] != round_idx:
            played, given = [], []
            round_idx = ev["roundIdx"]
        if ev["eventType"] != "decision" or not ev.get("oracle") or not ev.get("actor"):
            continue

        obs = build_observation(ev, played, given)
        action = chosen_action_string(ev["action"], obs)
        yield Sample(ev["gameId"], ev["phase"], ev["actor"]["isBot"], obs, action, ev.get("source"), ev.get("gameMode"))

        seat = ev["actor"]["seat"]
        if ev["action"]["type"] == "PlayCard":
            played.append({"seat": seat, "card": ev["action"]["card"]})
        elif ev["action"]["type"] == "GiveCard":
            given.append({"fromSeat": seat, "card": ev["action"]["card"], "targetSeat": ev["action"]["targetSeat"]})


def load_samples(log_dir: str) -> list[Sample]:
    samples: list[Sample] = []
    for events in group_by_game(iter_events(log_dir)).values():
        samples.extend(replay_game(events))
    return samples
