import json

from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

from . import config, services
from .models import SaveGame
from .puzzles import PUZZLES


def _json_body(request) -> dict:
    if not request.body:
        return {}
    try:
        data = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        raise services.GameError("bad_json", "Request body must be valid JSON.", 400)
    if not isinstance(data, dict):
        raise services.GameError("bad_json", "Request body must be a JSON object.", 400)
    return data


def _current_save(request):
    save_id = request.session.get("save_id")
    if not save_id:
        return None
    try:
        return SaveGame.objects.filter(pk=save_id).first()
    except (ValueError, TypeError):
        return None


def _require_save(request) -> SaveGame:
    save = _current_save(request)
    if save is None:
        raise services.GameError("no_save", "No game in progress. Start a new game first.", 404)
    return save


def api(view):
    """Wrap a view so GameError becomes a clean JSON error response."""
    def wrapper(request, *args, **kwargs):
        try:
            return view(request, *args, **kwargs)
        except services.GameError as err:
            return JsonResponse({"error": err.code, "message": err.message}, status=err.status)
    wrapper.__name__ = view.__name__
    return wrapper


def _build_info():
    """Version stamp + import map so a phone never runs a stale cached JS/CSS file.
    The stamp is the newest mtime among the game's static js/css; every module URL gets ?v=stamp."""
    from pathlib import Path
    from django.conf import settings
    from django.templatetags.static import static
    root = Path(__file__).resolve().parent / "static" / "game"
    files = sorted((root / "js").rglob("*.js")) + sorted((root / "css").rglob("*.css"))
    stamp = str(max((int(f.stat().st_mtime) for f in files), default=0))
    imap = {}
    for f in (root / "js").rglob("*.js"):
        url = static("game/js/" + f.relative_to(root / "js").as_posix())
        imap[url] = url + "?v=" + stamp
    return stamp, json.dumps({"imports": imap})


@never_cache
@ensure_csrf_cookie
def index(request):
    stamp, imap = _build_info()
    return render(request, "game/index.html", {"has_save": _current_save(request) is not None, "build": stamp, "importmap": imap})


@never_cache
@require_GET
def game_config(request):
    return JsonResponse({
        "player": config.PLAYER,
        "bosses": config.BOSSES,
        "regions": config.REGIONS,
        "checkpoints": config.CHECKPOINTS,
        "final_region": config.FINAL_REGION,
        "controls": config.CONTROLS,
        "puzzles": [p.meta() for p in PUZZLES.values()],
    })


@require_GET
@api
def state(request):
    save = _current_save(request)
    if save is None:
        return JsonResponse({"exists": False})
    return JsonResponse({"exists": True, "progress": services.build_progress(save)})


@require_POST
@api
def new_game(request):
    save = SaveGame.objects.create(checkpoint_id=config.DEFAULT_CHECKPOINT)
    request.session["save_id"] = str(save.id)
    return JsonResponse({"progress": services.build_progress(save)})


@require_POST
@api
def puzzle_open(request, puzzle_id):
    return JsonResponse(services.open_puzzle(_require_save(request), puzzle_id))


@require_POST
@api
def puzzle_answer(request, puzzle_id):
    body = _json_body(request)
    if "answer" not in body:
        raise services.GameError("missing_answer", "An answer is required.", 400)
    save = _require_save(request)
    result = services.submit_answer(save, puzzle_id, body["answer"])
    result["progress"] = services.build_progress(save)
    return JsonResponse(result)


@require_POST
@api
def puzzle_move(request, puzzle_id):
    body = _json_body(request)
    save = _require_save(request)
    result = services.ring_move(save, puzzle_id, body.get("seq"), body.get("moves") or [])
    return JsonResponse(result)


@require_POST
@api
def puzzle_reset(request, puzzle_id):
    body = _json_body(request)
    save = _require_save(request)
    return JsonResponse(services.ring_reset(save, puzzle_id, body.get("seq")))


@require_POST
@api
def puzzle_confirm(request, puzzle_id):
    body = _json_body(request)
    save = _require_save(request)
    result = services.ring_confirm(save, puzzle_id, body.get("seq"))
    result["progress"] = services.build_progress(save)
    return JsonResponse(result)


@require_POST
@api
def checkpoint(request):
    body = _json_body(request)
    save = _require_save(request)
    services.set_checkpoint(save, str(body.get("id", "")))
    return JsonResponse({"progress": services.build_progress(save)})


@require_POST
@api
def boss_start(request, boss_id):
    return JsonResponse(services.start_boss_fight(_require_save(request), boss_id))


@require_POST
@api
def boss_abort(request, boss_id):
    body = _json_body(request)
    services.abort_boss_fight(_require_save(request), str(body.get("token", "")))
    return JsonResponse({"ok": True})


@require_POST
@api
def boss_victory(request, boss_id):
    body = _json_body(request)
    save = _require_save(request)
    progress = services.report_boss_victory(save, boss_id, str(body.get("token", "")), body.get("stats") or {})
    return JsonResponse({"progress": progress})


@require_POST
@api
def final_start(request):
    return JsonResponse(services.start_final_fight(_require_save(request)))


@require_POST
@api
def final_death(request):
    body = _json_body(request)
    return JsonResponse({"progress": services.final_death(_require_save(request), str(body.get("token", "")))})


@require_POST
@api
def final_victory(request):
    body = _json_body(request)
    save = _require_save(request)
    return JsonResponse({"progress": services.final_victory(save, str(body.get("token", "")), body.get("stats") or {})})
