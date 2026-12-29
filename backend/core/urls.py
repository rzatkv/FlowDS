from django.http import JsonResponse
from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views_auth, views_calendar, views_i18n, views_main, views_public

router = DefaultRouter()
router.register("devices", views_main.DeviceViewSet, basename="devices")
router.register(r"devices/(?P<device_pk>[0-9]+)/shells", views_main.ShellViewSet, basename="shells")
router.register(r"devices/(?P<device_pk>[0-9]+)/executions", views_main.ExecutionViewSet, basename="executions")
router.register("monitors", views_main.MonitorViewSet, basename="monitors")
router.register("customers", views_main.CustomerViewSet, basename="customers")
router.register("services", views_main.ServiceViewSet, basename="services")
router.register("traffic-purchases", views_main.TrafficPurchaseViewSet, basename="traffic-purchases")
router.register("traffic-alerts", views_main.TrafficAlertViewSet, basename="traffic-alerts")
router.register("email-templates", views_main.EmailTemplateViewSet, basename="email-templates")
router.register("api-roles", views_main.ApiRoleViewSet, basename="api-roles")
router.register("api-keys", views_main.ApiKeyViewSet, basename="api-keys")
router.register("staff", views_main.StaffViewSet, basename="staff")
router.register("staff-roles", views_main.StaffRoleViewSet, basename="staff-roles")
router.register("calendar/events", views_calendar.CalendarEventViewSet, basename="calendar-events")

def _is_api_key(request):
    header = request.headers.get("Authorization", "")
    return header[:7].lower() == "bearer " and header[7:].strip().startswith("flowds_")


def _dispatch(staff_view, public_view, code_kwarg=None):
    """Panel (JWT) and web-service (API key) share /api/v1/ paths; route by token type."""
    def view(request, *args, **kwargs):
        if _is_api_key(request):
            return public_view(request, *args, **kwargs)
        if code_kwarg and code_kwarg in kwargs:
            kwargs["pk"] = kwargs.pop(code_kwarg)
        return staff_view(request, *args, **kwargs)
    return view


_device_list = _dispatch(
    views_main.DeviceViewSet.as_view({"get": "list", "post": "create"}),
    views_public.PublicDevicesView.as_view())
_monitor_list = _dispatch(
    views_main.MonitorViewSet.as_view({"get": "list", "post": "create"}),
    views_public.PublicMonitorsView.as_view())
_customer_list = _dispatch(
    views_main.CustomerViewSet.as_view({"get": "list", "post": "create"}),
    views_public.PublicCustomersView.as_view())
_customer_detail = _dispatch(
    views_main.CustomerViewSet.as_view(
        {"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}),
    views_public.PublicCustomerDetailView.as_view(), code_kwarg="customer_code")
_service_list = _dispatch(
    views_main.ServiceViewSet.as_view({"get": "list", "post": "create"}),
    views_public.PublicServicesView.as_view())
_service_detail = _dispatch(
    views_main.ServiceViewSet.as_view(
        {"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}),
    views_public.PublicServiceDetailView.as_view(), code_kwarg="service_code")
_service_add_traffic = _dispatch(
    views_main.ServiceViewSet.as_view({"post": "add_traffic"}),
    views_public.PublicAddTrafficView.as_view(), code_kwarg="service_code")
_service_renew = _dispatch(
    views_main.ServiceViewSet.as_view({"post": "renew"}),
    views_public.PublicRenewServiceView.as_view(), code_kwarg="service_code")
_service_end = _dispatch(
    views_main.ServiceViewSet.as_view({"post": "end"}),
    views_public.PublicEndServiceView.as_view(), code_kwarg="service_code")
def _not_public(request, *args, **kwargs):
    """One side has no such method (manual reset is panel-only; the
    customer-exists check is web-service-only): a clean 404 for an
    authenticated caller, 401 when no token was sent at all."""
    if not request.headers.get("Authorization"):
        return JsonResponse({"detail": "Authentication credentials were not provided.",
                             "code": "not_authenticated", "fields": {}}, status=401)
    return JsonResponse({"detail": "Not found."}, status=404)


_service_reset_traffic = _dispatch(
    views_main.ServiceViewSet.as_view({"post": "reset_traffic"}),
    _not_public, code_kwarg="service_code")

urlpatterns = [
    # Web-service API lives under /api/v1/ too (Bearer API key).
    path("devices/", _device_list),
    path("monitors/", _monitor_list),
    # Monitor control (staff panel only): interface list/CRUD of one
    # NfSen server, proxied by the backend so its API key never
    # reaches the frontend.
    path("monitors/<int:pk>/interfaces/",
         views_main.MonitorViewSet.as_view(
             {"get": "interfaces", "post": "interface_create"})),
    path("monitors/<int:pk>/interfaces/<int:ifindex>/",
         views_main.MonitorViewSet.as_view(
             {"put": "interface_update", "patch": "interface_update",
              "delete": "interface_delete"})),
    path("customers/", _customer_list),
    path("customers/exists/",
         _dispatch(_not_public, views_public.PublicCustomerExistsView.as_view())),
    path("customers/preview-name/",
         views_main.CustomerViewSet.as_view({"post": "preview_name"})),
    path("customers/<str:customer_code>/", _customer_detail),
    path("services/", _service_list),
    path("services/<str:service_code>/usage/",
         _dispatch(_not_public, views_public.PublicServiceUsageView.as_view())),
    path("services/<str:service_code>/add-traffic/", _service_add_traffic),
    path("services/<str:service_code>/renew/", _service_renew),
    path("services/<str:service_code>/period/",
         _dispatch(_not_public, views_public.PublicPeriodServiceView.as_view())),
    path("services/<str:service_code>/end/", _service_end),
    path("services/<str:service_code>/reset-traffic/", _service_reset_traffic),
    path("services/<str:service_code>/limit/", views_public.PublicLimitServiceView.as_view()),
    path("services/<str:service_code>/block/", views_public.PublicBlockServiceView.as_view()),
    path("services/<str:service_code>/unlimit/", views_public.PublicUnlimitServiceView.as_view()),
    path("services/<str:service_code>/unblock/", views_public.PublicUnblockServiceView.as_view()),
    path("services/<str:service_code>/", _service_detail),
    path("charts/", views_public.PublicChartsView.as_view()),
    path("purchases/", views_public.PublicPurchasesView.as_view()),
    path("auth/login/", views_auth.LoginView.as_view()),
    path("auth/login/2fa/", views_auth.Login2faView.as_view()),
    path("auth/login/phone/request/", views_auth.PhoneRequestView.as_view()),
    path("auth/login/phone/verify/", views_auth.PhoneVerifyView.as_view()),
    path("auth/login/google/", views_auth.GoogleLoginView.as_view()),
    path("auth/login/telegram/", views_auth.TelegramLoginView.as_view()),
    path("auth/password/forgot/", views_auth.PasswordForgotView.as_view()),
    path("auth/password/reset/", views_auth.PasswordResetView.as_view()),
    path("auth/me/", views_auth.MeView.as_view()),
    path("auth/me/password/", views_auth.MePasswordView.as_view()),
    path("auth/me/2fa/setup/", views_auth.TotpSetupView.as_view()),
    path("auth/me/2fa/enable/", views_auth.TotpEnableView.as_view()),
    path("auth/me/2fa/disable/", views_auth.TotpDisableView.as_view()),
    path("auth/captcha/", views_auth.CaptchaView.as_view()),
    path("auth/refresh/", views_auth.RefreshView.as_view()),
    path("settings/", views_auth.SettingsView.as_view()),
    path("settings/email/test/", views_auth.EmailTestView.as_view()),
    path("i18n/languages/", views_i18n.LanguagesView.as_view()),
    path("i18n/<str:lang>/", views_i18n.TranslationOverridesView.as_view()),
    path("calendar/", views_calendar.CalendarMonthView.as_view()),
    path("calendar/convert/", views_calendar.CalendarConvertView.as_view()),
    path("dashboard/", views_main.DashboardView.as_view()),
    path("dashboard/layout/", views_main.DashboardLayoutView.as_view()),
    path("stats/cards/", views_main.StatsCardsView.as_view()),
    path("stats/charts/", views_main.StatsChartsView.as_view()),
    path("stats/db-size/", views_main.StatsDbSizeView.as_view()),
    path("permissions/catalog/", views_main.PermissionsCatalogView.as_view()),
    path("logs/system/", views_main.LogsView.as_view(kind="system")),
    path("logs/terminal/", views_main.LogsView.as_view(kind="terminal")),
    path("logs/api/", views_main.LogsView.as_view(kind="api")),
    path("logs/admin/", views_main.LogsView.as_view(kind="admin")),
    path("logs/email/", views_main.LogsView.as_view(kind="email")),
    path("logs/sms/", views_main.LogsView.as_view(kind="sms")),
    path("reports/customers/", views_main.CustomersReportView.as_view()),
    path("reports/services/", views_main.ServicesReportView.as_view()),
    path("reports/api-docs/", views_main.ApiDocsPdfView.as_view()),
    path("api-docs/", views_main.ApiDocsView.as_view()),
    path("api-docs/postman/", views_main.ApiDocsPostmanView.as_view()),
    path("", include(router.urls)),
]

