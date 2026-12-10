"""Test helper: the correct answer for every stage of every puzzle (reads the stored secret params)."""
from apps.cryptolib import affine_encrypt, caesar_encrypt, multiplicative_decrypt, multiplicative_encrypt, playfair_decrypt


def solve_ring(save, pid):
    """Solve a ring gate through the real service layer: seat the rings, then confirm each stage."""
    from apps.game import rings, services
    gate = rings.GATES[pid]
    services.open_puzzle(save, pid)
    out = None
    for _ in gate["stages"]:
        pp = save.puzzles.get(puzzle_id=pid)
        st = gate["stages"][pp.stage_index]
        full = list(st["start"])
        for r in st["active"]:
            full[r] = st["targets"][r]
        pp.ring_state = {"positions": full}
        pp.save(update_fields=["ring_state"])
        out = services.ring_confirm(save, pid, pp.move_seq)
        assert out["correct"], (pid, out)
    return out


def correct_answers(pid, prm):
    if pid == "dial_of_turning": return ["caesar", prm["phrase"]]
    if pid == "bronze_tablet": return [prm["shift"], caesar_encrypt(prm["phrase"], prm["shift"])]
    if pid == "pilgrims_wheel": return [prm["phrase"]]
    if pid == "product_plate": return ["multiplicative", multiplicative_decrypt(prm["cipher"], prm["a"])]
    if pid == "factor_altar": return [prm["a"], multiplicative_encrypt(prm["word"], prm["a"])]
    if pid == "furnace_gate": return ["FIRE"]
    if pid == "zero_trap": return ["collide"]
    if pid == "twin_gears": return ["affine", prm["word"]]
    if pid == "key_forge": return [f"{prm['a']},{prm['b']}", affine_encrypt(prm["word"], prm["a"], prm["b"])]
    if pid == "order_matters": return ["rev"]
    if pid == "grid_oracle": return ["playfair", prm["answer"]]
    if pid == "pair_seal":
        return [prm["rule"], "".join(playfair_decrypt(prm["cipher"][k:k + 2], prm["key"]) for k in range(0, len(prm["cipher"]), 2))]
    if pid == "repeat_rule": return ["a"]
    raise KeyError(pid)
