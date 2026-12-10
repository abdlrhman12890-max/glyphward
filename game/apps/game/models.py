import uuid

from django.db import models


class SaveGame(models.Model):
    """One anonymous playthrough. The id is stored in the player's session cookie."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    checkpoint_id = models.CharField(max_length=40, default="caesar_start")
    # Reserved for the final-boss system (Regions 2-4 / endings come later).
    final_attempts_used = models.PositiveIntegerField(default=0)
    final_boss_defeated = models.BooleanField(default=False)

    def __str__(self):
        return f"Save {self.id}"


class PuzzleProgress(models.Model):
    """A puzzle the player has opened. ``params`` holds the secret key/answers (server-side only)."""
    game = models.ForeignKey(SaveGame, on_delete=models.CASCADE, related_name="puzzles")
    puzzle_id = models.CharField(max_length=40)
    params = models.JSONField()
    stage_index = models.PositiveSmallIntegerField(default=0)
    wrong_answers = models.PositiveIntegerField(default=0)
    solved_at = models.DateTimeField(null=True, blank=True)
    # Zone 1 ring gates: server-owned ring positions, input sequencing, jam deadline
    ring_state = models.JSONField(default=dict, blank=True)
    move_seq = models.PositiveIntegerField(default=0)
    jam_until = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["game", "puzzle_id"], name="one_progress_per_puzzle")]


class BossRecord(models.Model):
    """Permanent record of a defeated boss. Unique per save: a boss can only be defeated once."""
    game = models.ForeignKey(SaveGame, on_delete=models.CASCADE, related_name="boss_records")
    boss_id = models.CharField(max_length=40)
    defeated_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["game", "boss_id"], name="one_record_per_boss")]


class BossFight(models.Model):
    """A fight the server agreed to start. Victory can only be claimed with its token."""
    ACTIVE, VICTORY, ABORTED = "active", "victory", "aborted"
    game = models.ForeignKey(SaveGame, on_delete=models.CASCADE, related_name="fights")
    boss_id = models.CharField(max_length=40)
    token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    started_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    outcome = models.CharField(max_length=10, default=ACTIVE)
