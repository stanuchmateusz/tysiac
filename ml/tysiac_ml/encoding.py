"""Observation -> feature vector and action <-> index mapping.

Must stay byte-for-byte equivalent to GameServer/Services/Bot/BotEncoding.cs.
Bump FEATURE_VERSION whenever the layout changes; the server refuses models
trained with a different version.
"""

from __future__ import annotations

FEATURE_VERSION = 1

SUITS = ["Spades", "Clubs", "Hearts", "Diamonds"]
SUIT_LETTERS = ["S", "C", "H", "D"]
RANKS = ["9", "J", "Q", "K", "10", "A"]
RANK_POINTS = {"9": 0, "J": 2, "Q": 3, "K": 4, "10": 10, "A": 11}
PHASES = ["Auction", "IncreaseBet", "CardDistribution", "Playing"]
MODES = ["Siadany", "Standard"]
SEAT_COUNTS = [2, 3, 4]
MAX_SEATS = 4
NUM_CARDS = 24

PLAY_OFFSET = 0
GIVE_OFFSET = PLAY_OFFSET + NUM_CARDS
BID_OFFSET = GIVE_OFFSET + NUM_CARDS * MAX_SEATS
MIN_BID = 100
BID_STEP = 10
MAX_BID = 400
ACTION_SIZE = BID_OFFSET + 1 + (MAX_BID - MIN_BID) // BID_STEP


def card_index(card: str) -> int:
    return SUIT_LETTERS.index(card[-1]) * len(RANKS) + RANKS.index(card[:-1])


def card_suit(card: str) -> int:
    return SUIT_LETTERS.index(card[-1])


def rel_seat(seat: int, me: int, num_seats: int) -> int:
    return (seat - me + num_seats) % num_seats


def action_index(action: str, obs: dict) -> int:
    """Maps a legal-action string ("play:QH", "give:9S:2", "pass", "bid:120") to an output index."""
    parts = action.split(":")
    kind = parts[0]
    if kind == "play":
        return PLAY_OFFSET + card_index(parts[1])
    if kind == "give":
        rel = rel_seat(int(parts[2]), obs["seat"], obs["numSeats"])
        return GIVE_OFFSET + card_index(parts[1]) * MAX_SEATS + rel
    if kind == "pass":
        return BID_OFFSET
    if kind == "bid":
        bid = int(parts[1])
        if bid <= MIN_BID or bid > MAX_BID or bid % BID_STEP != 0:
            return -1
        return BID_OFFSET + (bid - MIN_BID) // BID_STEP
    return -1


def chosen_action_string(decision_action: dict, obs: dict) -> str:
    """Converts a logged `action` object into the same string format as `legalActions`."""
    t = decision_action["type"]
    if t == "PlayCard":
        return f"play:{decision_action['card']}"
    if t == "GiveCard":
        return f"give:{decision_action['card']}:{decision_action['targetSeat']}"
    if t == "Pass":
        return "pass"
    if t == "Bid":
        return f"bid:{decision_action['bid']}"
    raise ValueError(f"Unknown action type {t}")


def _one_hot(vec: list[float], offset: int, idx: int) -> None:
    if idx >= 0:
        vec[offset + idx] = 1.0


def encode(obs: dict) -> list[float]:
    n = obs["numSeats"]
    me = obs["seat"]
    teams = obs["seatTeams"]
    my_team = teams[me]
    hand = obs["hand"]
    f: list[float] = []

    def block(size: int) -> int:
        start = len(f)
        f.extend([0.0] * size)
        return start

    o = block(len(PHASES))
    _one_hot(f, o, PHASES.index(obs["phase"]) if obs["phase"] in PHASES else -1)
    o = block(len(MODES))
    _one_hot(f, o, MODES.index(obs["gameMode"]) if obs["gameMode"] in MODES else -1)
    o = block(len(SEAT_COUNTS))
    _one_hot(f, o, SEAT_COUNTS.index(n) if n in SEAT_COUNTS else -1)

    o = block(NUM_CARDS)
    for c in hand:
        f[o + card_index(c)] = 1.0

    o = block(MAX_SEATS * NUM_CARDS)
    for c, s in zip(obs["cardsOnTable"], obs["tableSeats"]):
        f[o + rel_seat(s, me, n) * NUM_CARDS + card_index(c)] = 1.0

    o = block(len(SUITS))
    if obs["cardsOnTable"]:
        f[o + card_suit(obs["cardsOnTable"][0])] = 1.0

    o = block(MAX_SEATS * NUM_CARDS)
    for p in obs["playedCards"]:
        f[o + rel_seat(p["seat"], me, n) * NUM_CARDS + card_index(p["card"])] = 1.0

    o = block(MAX_SEATS * NUM_CARDS)
    for g in obs["givenCards"]:
        f[o + rel_seat(g["targetSeat"], me, n) * NUM_CARDS + card_index(g["card"])] = 1.0

    for key in ("trump", "queuedTrump"):
        o = block(len(SUITS) + 1)
        val = obs.get(key)
        f[o + (SUITS.index(val) if val in SUITS else len(SUITS))] = 1.0

    o_mine = block(len(SUITS))
    o_opp = block(len(SUITS))
    for m in obs["melds"]:
        if m["suit"] in SUITS:
            f[(o_mine if m["team"] == my_team else o_opp) + SUITS.index(m["suit"])] = 1.0

    o = block(MAX_SEATS)
    for s in range(n):
        if s != me and teams[s] == my_team:
            f[o + rel_seat(s, me, n)] = 1.0

    o = block(MAX_SEATS)
    for s in obs["passedSeats"]:
        f[o + rel_seat(s, me, n)] = 1.0

    o = block(MAX_SEATS + 1)
    bw = obs.get("bidWinnerSeat")
    f[o + (rel_seat(bw, me, n) if bw is not None else MAX_SEATS)] = 1.0

    round_pts = obs["teamRoundPoints"]
    totals = obs["teamTotalScores"]
    opp_totals = [v for k, v in totals.items() if k != my_team]
    bet = obs["currentBet"]
    f.append(bet / MAX_BID)
    f.append((bet - MIN_BID) / (MAX_BID - MIN_BID))
    f.append(round_pts.get(my_team, 0) / 120.0)
    f.append(sum(v for k, v in round_pts.items() if k != my_team) / 120.0)
    f.append(totals.get(my_team, 0) / 1000.0)
    f.append((max(opp_totals) if opp_totals else 0) / 1000.0)
    f.append(len(hand) / 12.0)
    f.append(len(obs["playedCards"]) / NUM_CARDS)
    f.append(sum(RANK_POINTS[c[:-1]] for c in hand) / 120.0)

    o_marriage = block(len(SUITS))
    o_count = block(len(SUITS))
    for si, letter in enumerate(SUIT_LETTERS):
        suited = [c[:-1] for c in hand if c[-1] == letter]
        if "Q" in suited and "K" in suited:
            f[o_marriage + si] = 1.0
        f[o_count + si] = len(suited) / 6.0

    return f


FEATURE_SIZE = 373
