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

urlpatterns = [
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
    path("i18n/languages/", views_i18n.LanguagesView.as_view()),
    path("i18n/<str:lang>/", views_i18n.TranslationOverridesView.as_view()),
    path("calendar/", views_calendar.CalendarMonthView.as_view()),
    path("calendar/convert/", views_calendar.CalendarConvertView.as_view()),
    path("dashboard/", views_main.DashboardView.as_view()),
    path("dashboard/layout/", views_main.DashboardLayoutView.as_view()),
    path("stats/cards/", views_main.StatsCardsView.as_view()),
    path("stats/charts/", views_main.StatsChartsView.as_view()),
    path("permissions/catalog/", views_main.PermissionsCatalogView.as_view()),
    path("logs/system/", views_main.LogsView.as_view(kind="system")),
    path("logs/terminal/", views_main.LogsView.as_view(kind="terminal")),
    path("logs/api/", views_main.LogsView.as_view(kind="api")),
    path("logs/admin/", views_main.LogsView.as_view(kind="admin")),
    path("reports/customers/", views_main.CustomersReportView.as_view()),
    path("reports/services/", views_main.ServicesReportView.as_view()),
    path("reports/api-docs/", views_main.ApiDocsPdfView.as_view()),
    path("api-docs/", views_main.ApiDocsView.as_view()),
    path("api-docs/postman/", views_main.ApiDocsPostmanView.as_view()),
    path("", include(router.urls)),
]

public_urlpatterns = [
    path("customers/", views_public.PublicCustomersView.as_view()),
    path("customers/<str:customer_code>/", views_public.PublicCustomerDetailView.as_view()),
    path("services/", views_public.PublicServicesView.as_view()),
    path("services/<str:service_code>/add-traffic/", views_public.PublicAddTrafficView.as_view()),
    path("services/<str:service_code>/limit/", views_public.PublicLimitServiceView.as_view()),
    path("services/<str:service_code>/block/", views_public.PublicBlockServiceView.as_view()),
    path("services/<str:service_code>/unlimit/", views_public.PublicUnlimitServiceView.as_view()),
    path("services/<str:service_code>/unblock/", views_public.PublicUnblockServiceView.as_view()),
    path("services/<str:service_code>/", views_public.PublicServiceDetailView.as_view()),
    path("charts/", views_public.PublicChartsView.as_view()),
    path("purchases/", views_public.PublicPurchasesView.as_view()),
]
