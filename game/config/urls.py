from django.urls import include, path

urlpatterns = [
    path("", include("apps.game.urls")),
]
