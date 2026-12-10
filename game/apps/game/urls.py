from django.urls import path

from . import views

urlpatterns = [
    path("", views.index, name="index"),
    path("api/config/", views.game_config),
    path("api/state/", views.state),
    path("api/new/", views.new_game),
    path("api/puzzle/<str:puzzle_id>/open/", views.puzzle_open),
    path("api/puzzle/<str:puzzle_id>/answer/", views.puzzle_answer),
    path("api/puzzle/<str:puzzle_id>/move/", views.puzzle_move),
    path("api/puzzle/<str:puzzle_id>/reset/", views.puzzle_reset),
    path("api/puzzle/<str:puzzle_id>/confirm/", views.puzzle_confirm),
    path("api/checkpoint/", views.checkpoint),
    path("api/boss/<str:boss_id>/start/", views.boss_start),
    path("api/boss/<str:boss_id>/abort/", views.boss_abort),
    path("api/boss/<str:boss_id>/victory/", views.boss_victory),
    path("api/final/start/", views.final_start),
    path("api/final/death/", views.final_death),
    path("api/final/victory/", views.final_victory),
]
