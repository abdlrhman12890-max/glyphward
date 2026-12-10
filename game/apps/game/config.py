"""Single source of truth for tunable game data (player, bosses, abilities, checkpoints).

Everything here is served to the browser by /api/config/, so balance changes need
no JavaScript edits. Regions 2-4 and the final boss slot into the same dictionaries.
"""

REGION_ORDER = ["caesar", "multiplicative", "affine", "playfair"]
IMPLEMENTED_REGIONS = ["caesar", "multiplicative", "affine", "playfair"]
TOTAL_BOSS_ENCOUNTERS = 5  # four regional bosses + the final boss

PLAYER = {
    "draw_height": 62,   # on-screen height (px) of the knight sprite; hitbox is separate (20x36)
    "max_hp": 5,
    "move_speed": 250,
    "jump_velocity": 700,
    "gravity": 2300,
    "coyote_time": 0.10,
    "jump_buffer": 0.12,
    "sword": {
        "damage": 1,
        "base_range": 54,
        "height": 44,
        "windup": 0.05,
        "active": 0.12,
        "recovery": 0.21,
        "four_way": True,   # W/Up + strike = upward, S/Down + strike in the air = downward. Enabled on the parent's relay of the user's request; set False to revert.
    },
    "iframes": 1.1,
    "knockback": 230,
}

REGIONS = {
    "caesar": {"name": "The Rotunda of Turning Glyphs", "boss_id": "caesar", "gate_id": "caesar_gate", "short": "Caesar"},
    "multiplicative": {"name": "The Furnace of Products", "boss_id": "multiplicative", "gate_id": "multiplicative_gate", "short": "Multiplication"},
    "affine": {"name": "The Twin Gear Halls", "boss_id": "affine", "gate_id": "affine_gate", "short": "Affine"},
    "playfair": {"name": "The Grid Cloister", "boss_id": "playfair", "gate_id": "playfair_gate", "short": "Playfair"},
}
FINAL_REGION = {"name": "The Sovereign's Court", "boss_id": "final"}

_CP = {
    "caesar": ("The Waking Glyph", "Bronze Landing", "Threshold of Shifts"),
    "multiplicative": ("The Cold Furnace", "Factor Landing", "Threshold of Products"),
    "affine": ("The Twin Door", "Gear Landing", "Threshold of Twin Gears"),
    "playfair": ("The Grid Gate", "Matrix Landing", "Threshold of Pairs"),
}
CHECKPOINTS = {}
for _rid, (_a, _b, _c) in _CP.items():
    CHECKPOINTS[f"{_rid}_start"] = {"name": _a, "region": _rid, "requires_gate": False}
    CHECKPOINTS[f"{_rid}_mid"] = {"name": _b, "region": _rid, "requires_gate": False}
    CHECKPOINTS[f"{_rid}_threshold"] = {"name": _c, "region": _rid, "requires_gate": True}
CHECKPOINTS["final_start"] = {"name": "The Sovereign's Threshold", "region": "final", "requires_gate": False}
DEFAULT_CHECKPOINT = "caesar_start"

_COMMON = {
    "contact_damage": 1, "projectile_damage": 1, "phase2_threshold": 0.5, "notch_width": 96,
    "idle_time": [1.1, 0.7], "recover_time": [3.2, 2.6], "telegraph_scale": [1.0, 0.78],
    "slam": {"telegraph": 0.95, "speed": 520, "notches": [2, 9], "wrap_pause": 0.35, "land_near": [90, 260]},
    "volley": {"telegraph": 1.0, "orbs": 8, "orb_speed": 290, "shift_deg": 22.5, "waves": [2, 3], "wave_gap": 0.7},
    "cascade": {"warn": 0.85, "fall_speed": 900, "waves": [3, 4], "wave_gap": 1.1, "gap_columns": 2},
    "pillars": {"warn": 0.95, "fall_speed": 900, "waves": [2, 3], "wave_gap": 1.25},
    "dual": {"warn": 0.95, "fall_speed": 900, "waves": [2, 3], "wave_gap": 1.35, "orbs": 6, "orb_speed": 235},
    "pairs": {"warn": 1.05, "fall_speed": 900, "waves": [2, 3], "wave_gap": 1.3},
}


def _boss(**kw):
    d = {k: (v.copy() if isinstance(v, (dict, list)) else v) for k, v in _COMMON.items()}
    d.update(kw)
    return d


BOSSES = {
    "caesar": _boss(
        name="Aldebaran, the Turning Warden", region="caesar", look="caesar", max_hp=28, min_fight_seconds=12, max_hit_damage=1,
        attacks=["slam", "volley", "cascade"],
        # Approved rework: quicker, more agile moves and a small difficulty bump.
        idle_time=[1.0, 0.7], recover_time=[3.2, 2.6], telegraph_scale=[0.95, 0.78],
        slam={"telegraph": 0.8, "speed": 560, "notches": [2, 9], "wrap_pause": 0.3, "land_near": [90, 260]},
        volley={"telegraph": 0.95, "orbs": 8, "orb_speed": 290, "shift_deg": 22.5, "waves": [2, 3], "wave_gap": 0.7},
        cascade={"warn": 0.85, "fall_speed": 900, "waves": [3, 4], "wave_gap": 1.1, "gap_columns": 2},
        ability={"type": "reach", "id": "wandering_reach", "name": "Wandering Reach", "first_delay": [4.0, 8.0], "interval": [7.0, 12.0],
                 "duration": 4.5, "bonus_range": [22, 64]}),
    "multiplicative": _boss(
        name="Algol, the Product Engine", region="multiplicative", look="multiplicative", max_hp=64, min_fight_seconds=30, max_hit_damage=2,
        attacks=["geysers", "lob", "spiral", "hammer"], idle_time=[0.7, 0.5], recover_time=[2.2, 1.8],
        # Algol's own furnace move set (no slam/volley/cascade): vents at (a x k) lanes, lobbed shells, ember spiral, anvil drop.
        walk={"speed": [150, 210], "band": [230, 380]},          # Algol strides around the player between attacks (idle only)
        geysers={"warn": 1.0, "lanes": 3, "waves": [2, 3], "wave_gap": 1.3, "duration": 0.55, "height": 190},
        lob={"telegraph": 0.9, "shots": [3, 5], "gap": 0.5, "flight": 0.95, "gravity": 900},
        spiral={"telegraph": 0.9, "duration": [2.4, 3.0], "rate": 0.11, "speed": 240, "spin": 150},
        hammer={"telegraph": 1.3, "waves": [2, 3], "wave_gap": 0.75, "speed": 340, "height": 40},
        multiplier={"choices": [3, 5, 7, 9]},                       # fixed for the whole encounter, shown on the HUD
        escalation={"every": 14.0, "max_level": 1},                 # damage 1, then 2 after 14 s (capped at 2)
        ability={"type": "heal", "id": "restoring_tide", "name": "Restoring Tide", "first_delay": [5.0, 9.0], "interval": [9.0, 15.0],
                 "duration": 0.9, "amount": [1, 2]}),
    "affine": _boss(
        name="Mizar, the Twin Engine", region="affine", look="affine", max_hp=30, min_fight_seconds=12, max_hit_damage=1,
        attacks=["slam", "pillars", "dual"], recover_time=[3.0, 2.4],
        multiplier={"choices": [3, 5, 7]}, shift={"range": [2, 9]},  # a and b fixed for the whole encounter
        ability={"type": "freeze", "id": "time_lock", "name": "Time Lock", "first_delay": [8.0, 13.0], "interval": [12.0, 20.0],
                 "phases": [{"name": "freeze", "duration": 5.0}, {"name": "window", "duration": 10.0}]}),
    "playfair": _boss(
        name="Suhail, the Grid Weaver", region="playfair", look="playfair", max_hp=30, min_fight_seconds=8, max_hit_damage=3,
        attacks=["pairs", "volley", "cascade"],
        heal={"amount": 2, "channel": 2.2, "cooldown": 14.0, "budget": 5},   # self-healing: at most 5 heals of 2 HP, each interruptible
        ability={"type": "damage", "id": "sharpened_edge", "name": "Sharpened Edge", "first_delay": [5.0, 9.0], "interval": [9.0, 15.0],
                 "duration": 6.0, "bonus_damage": [1, 2]}),
    "final": _boss(
        name="The Cipher Sovereign", region="final", look="final", max_hp=100, min_fight_seconds=35, max_hit_damage=1, min_hits=6,
        attacks=["slam", "volley", "cascade", "pillars", "dual", "pairs"], recover_time=[2.8, 2.2], idle_time=[1.0, 0.6],
        multiplier={"choices": [3, 5, 7]}, shift={"range": [2, 9]},
        escalation={"every": 22.0, "max_level": 2},
        heal={"amount": 3, "channel": 2.4, "cooldown": 20.0, "budget": 3},
        ability={"type": "halve", "id": "sovereign_cut", "name": "Halving Strike", "first_delay": [18.0, 26.0], "interval": [16.0, 26.0], "duration": 1.0}),
}

CONTROLS = [
    {"keys": "A / D  or  \u2190 / \u2192", "action": "Move"},
    {"keys": "Space  or  W", "action": "Jump (hold for higher)"},
    {"keys": "W / \u2191  +  strike", "action": "Strike upward"},
    {"keys": "S / \u2193  +  strike (in the air)", "action": "Strike downward"},
    {"keys": "S / \u2193  +  jump (on a thin ledge)", "action": "Drop through the ledge"},
    {"keys": "J  or  Left click", "action": "Sword attack"},
    {"keys": "E", "action": "Interact (signs, dials, gates, glyph-rests)"},
    {"keys": "Esc  or  P", "action": "Pause"},
    {"keys": "Q", "action": "Re-read the puzzle clue (while striking crystals)"},
    {"keys": "M", "action": "Mute / unmute"},
    {"keys": "N  or  Tab", "action": "Map"},
    {"keys": "R", "action": "Unstick (if you wedge yourself)"},
    {"keys": "Touch", "action": "On phones: left cluster moves and aims (up / down), right buttons jump, strike and interact; tap the scene to advance dialogue"},
]
