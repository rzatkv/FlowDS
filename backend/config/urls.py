from django.conf import settings
from django.conf.urls.static import static
from django.http import JsonResponse
from django.urls import include, path



def health(request):
    return JsonResponse({"ok": True, "service": "FlowDS"})


urlpatterns = [
    path("health/", health),
    path("api/v1/", include("core.urls")),
]

# Uploaded avatars in development; Nginx serves /uploads/ in production.
urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
