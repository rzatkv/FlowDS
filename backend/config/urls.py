from django.conf import settings
from django.conf.urls.static import static
from django.http import JsonResponse
from django.urls import include, path
from django.utils import timezone


def health(request):
    # server_time/timezone let the installer (and Reza) verify at a
    # glance that the platform clock is Tehran time, not just the OS.
    return JsonResponse({
        "ok": True, "service": "FlowDS",
        "timezone": settings.TIME_ZONE,
        "server_time": timezone.localtime(timezone.now()).isoformat(),
    })


urlpatterns = [
    path("health/", health),
    path("api/v1/", include("core.urls")),
]

# Uploaded avatars in development; Nginx serves /uploads/ in production.
urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
