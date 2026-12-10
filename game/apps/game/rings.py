"""Zone 1 ring gates: the shared Caesar-ring model and the six gate definitions.

Ring model (per the approved design):
- A ring's state is an integer shift s (0-25): the number of counter-clockwise
  steps from home. It is the single source of truth.
- The fixed marker stands on plain A; the sealed letter beside it is what A has
  become: L(s) = chr(65 + s).
- Counter-clockwise rotation = s + 1, clockwise = s - 1 (wraps at 26).
- shift_of_pair(p, c) = (c - p) mod 26; encrypt(text, s) shifts letters forward.

The server alone owns positions, applies moves under the rules (one step per
move, ratchet rings block clockwise turns, jams freeze everything), validates
confirmations from its own stored state, and owns jam deadlines on its clock.
"""
from __future__ import annotations

MAX_MOVES_PER_REQUEST = 64
JAM_SECONDS = 3
HINT_AFTER_WRONG = 3
DIRECTIONS = {"ccw": 1, "cw": -1}


def letter(s: int) -> str:
    return chr(65 + (s % 26))


def shift_of_pair(plain: str, cipher: str) -> int:
    return (ord(cipher.upper()) - ord(plain.upper())) % 26


def encrypt(text: str, s: int) -> str:
    return "".join(letter(ord(ch) - 65 + s) if "A" <= ch <= "Z" else ch for ch in text.upper())


# ---------------------------------------------------------------- gate definitions
# Targets are DERIVED from the plain/cipher pairs (never stored as bare numbers):
# each stage lists the plain word, the sealed word, and which ring reads which
# letter position (grouped cyclically for multi-ring gates).
def _targets(plain: str, sealed: str, groups: list[list[int]]) -> list[int]:
    out = [0] * len(groups)
    for ring, positions in enumerate(groups):
        i = positions[0]
        out[ring] = shift_of_pair(plain[i], sealed[i])
    return out


def _cyclic_groups(length: int, ring_count: int) -> list[list[int]]:
    return [[i for i in range(length) if i % ring_count == ring] for ring in range(ring_count)]


def _stage(start, plain, sealed, ring_count, clue, fail, hints, ratchet_rings=(), jam=False, grouping_note=None, active=None, hint_levels=None, example=None):
    groups = _cyclic_groups(len(plain), ring_count)
    return {
        "start": list(start),
        "targets": _targets(plain, sealed, groups),
        "active": list(range(ring_count)) if active is None else list(active),
        "ratchet": list(ratchet_rings),
        "jam": jam,
        "plain": plain,
        "sealed": sealed,
        "clue": clue,
        "fail": fail,
        "hints": hints,
        "grouping_note": grouping_note,
        "hint_levels": hint_levels,
        "example": example,
    }


GATES: dict[str, dict] = {
    "echo_ring": {
        "title": "Echo Ring", "region_id": "caesar", "mandatory": False,
        "ring_count": 1,
        "lore": "The first pilgrims taught the wheel one word at a time. HELLO was always the first.",
        "stages": [_stage(
            [9], "HELLO", "KHOOR", 1,
            clue="The First Turning: every letter has moved three steps forward.",
            fail="The echo is not yet true.",
            hints=["The marker stands on A. Three steps forward from A is D.",
                   "Turn the ring until D sits beside the golden A."],
        )],
    },
    "ratchet_door": {
        "title": "Ratchet Door", "region_id": "caesar", "mandatory": False,
        "ring_count": 1,
        "lore": "The pawl was a promise: some doors in the Rotunda only ever turn one way.",
        "stages": [_stage(
            [24], "SEAL", "TFBM", 1,
            clue="The Ratchet Door: every letter has moved ONE step forward. A becomes B.",
            fail="The seal does not hold yet.",
            hints=["The ring only turns counter-clockwise. From Y, forward wraps: Z, A, B.",
                   "Three presses forward from Y."],
            ratchet_rings=(0,),
        )],
    },
    "twin_rings": {
        "title": "Twin Rings", "region_id": "caesar", "mandatory": False,
        "ring_count": 2,
        "lore": "Two gears bit the same message, one after the other, and only their sum survived.",
        "stages": [_stage(
            [14, 20], "HEART", "PMIZB", 2,
            clue="After Gear I alone, the opening letter H had become K. After both gears, the opening letter H had become P.",
            fail="The gears do not add up to the sealed message.",
            hints=["Gear I: H became K, that is a shift of 3. Ring I shows D.",
                   "The total is H to P, a shift of 8. Shifts add: Gear II is 8 minus 3."],
        )],
        # note: stage validation uses the end-to-end pair per ring (HEART->KHDUW->PMIZB);
        # overrides below keep ring I on the intermediate shift and ring II on the remainder.
        "stage_target_override": [shift_of_pair("H", "K"), shift_of_pair("H", "P") - shift_of_pair("H", "K")],
    },
    "frequency_door": {
        "title": "Frequency Door", "region_id": "caesar", "mandatory": False,
        "ring_count": 1,
        "lore": "The Chronicle counts what a tongue loves most. Six flames outgrew the rest.",
        "stages": [_stage(
            [17], "AEINOT", "HLPUVA", 1,   # s=7 maps the six common letters onto the six tall bars
            clue="The Chronicle of the Tower: in the old tongue, six letters carry most of its words: A, E, I, N, O, T. "
                 "Flames that rise above the Bright Line are the common letters of the old tongue.",
            fail="The flames do not agree.",
            hints=["The six gold stones each face one white-gold flame when the ring is true.",
                   "N and O are neighbours, and so are U and V. Try N beside U first."],
        )],
        "frequency": {
            "sample": ("AHPS ZPSLUA SVHU AHPS KVVY ABYUPUN UHAPVU VUPVU KVVY SPUL VUPVU APTL AHPS "
                       "VPUATLUA HAAHPU ULCLY OHUK DHAJOLYZ AVU AHPS VYPLUA ALTWSL DVYK HMALY"),
            "plain_set": "AEINOT",
            "tall_set": "AHLPUV",
            "bright_line_gap_min": 2,
        },
    },
    "triple_lock": {
        "title": "Triple Lock", "region_id": "caesar", "mandatory": False,
        "ring_count": 3,
        "lore": "Three tumblers, three tempers. The lock never tells you which one disagreed.",
        "stages": [_stage(
            [20, 7, 13], "OPENTHEDOORS", "TRMSVPJFWTTA", 3,
            clue="Twelve letters, three rings. Ring I: letters 1, 4, 7, 10. Ring II: letters 2, 5, 8, 11. "
                 "Ring III: letters 3, 6, 9, 12. Torn scroll: letter 3 was E (sealed: M). Letter 8 was D "
                 "(sealed: F). Letter 10 was O (sealed: T).",
            fail="The tumblers jam.",
            hints=["Letter 3 sits in Ring III: M minus E is its shift.",
                   "Letter 8 sits in Ring II, letter 10 in Ring I. Each crib fills one ring."],
            jam=True,
            grouping_note="Ring I reads letters 1/4/7/10, Ring II 2/5/8/11, Ring III 3/6/9/12.",
        )],
    },
    "grand_gate": {
        "title": "The Grand Gate", "region_id": "caesar", "mandatory": True,
        "ring_count": 1,
        "stages": [
            _stage(
                [10], "AWAKE", "DZDNH", 1,
                clue="Gate Plaque: the keeper carved one plain word and its sealed twin: SUN became VXQ. "
                     "The sealed word below was sealed the SAME way. Find the rule, then turn the ring until the word reads as real English.",
                fail="The gate does not wake yet. Check what the line reads as.",
                hints=["Compare one letter of SUN with its twin in VXQ: how many steps forward did S travel to reach V?",
                       "Every letter moved the same number of steps. Turn the ring until that step count shows on the ring."],
                hint_levels=[
                    "Look at SUN and VXQ. Count how many steps forward S moved to become V. Check U to X as well: it is the same number.",
                    "The ring shows what A became. If every letter moved N steps, the letter N steps after A sits at the top. Turn the ring to that letter and watch the 'Reads as' line.",
                    "S to V is 3 steps, so A became D. Set the ring to D: the sealed word then reads AWAKE. Then pull the lock.",
                ],
            ),
        ],
    },
}

# "Learn by example" for the Grand Gate: a plain word, then the same word sealed.
# Words are deliberately NOT the real puzzle words. shifts[i % len(shifts)] is the shift for letter i.
_GG = GATES["grand_gate"]["stages"]
_GG[0]["example"] = {
    "plain": "SUN", "shifts": [3], "hide_shift": True,
    "intro": "The keeper carved a plain word, then the same word sealed. Look at how each letter changed.",
    "foot": "Same rule for every letter. Work out how far they moved, then use it on the sealed word below.",
}

# apply the twin-rings override (intermediate gear I shift, remainder gear II shift)
GATES["twin_rings"]["stages"][0]["targets"] = [x % 26 for x in GATES["twin_rings"]["stage_target_override"]]


def get_gate(gate_id: str) -> dict | None:
    return GATES.get(gate_id)


def initial_positions(gate: dict, stage_index: int) -> list[int]:
    return list(gate["stages"][stage_index]["start"])


def stage_view(gate: dict, stage_index: int) -> dict:
    st = gate["stages"][stage_index]
    return {
        "index": stage_index,
        "total": len(gate["stages"]),
        "active": st["active"],
        "clue": st["clue"],
        "plain": st["plain"],
        "sealed": st["sealed"],
        "ratchet": st["ratchet"],
        "grouping_note": st["grouping_note"],
        "fail_text": st["fail"],
        "hint_levels": st.get("hint_levels"),
        "targets": list(st["targets"]),
        "example": st.get("example"),
    }


def apply_moves(gate: dict, stage_index: int, positions: list[int], moves: list[dict]) -> tuple[list[int], list[str]]:
    """Apply bounded move inputs to the model. Returns (new_positions, events).

    Each move is {"ring": int, "dir": "ccw"|"cw"}. Ratchet rings block "cw".
    """
    st = gate["stages"][stage_index]
    events: list[str] = []
    pos = list(positions)
    for mv in moves[:MAX_MOVES_PER_REQUEST]:
        ring = mv.get("ring")
        direction = mv.get("dir")
        if not isinstance(ring, int) or not 0 <= ring < gate["ring_count"] or direction not in DIRECTIONS:
            events.append("invalid")
            continue
        if ring not in st["active"]:
            events.append("blocked:inactive")
            continue
        if direction == "cw" and ring in st["ratchet"]:
            events.append("blocked:ratchet")
            continue
        pos[ring] = (pos[ring] + DIRECTIONS[direction]) % 26
        events.append("moved")
    return pos, events


def check_confirm(gate: dict, stage_index: int, positions: list[int]) -> bool:
    st = gate["stages"][stage_index]
    return all(positions[r] == st["targets"][r] for r in st["active"])
