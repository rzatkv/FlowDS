"""Shamsi calendar endpoints: month grid, conversion, custom events CRUD."""
import jdatetime
from django.db.models import Q
from rest_framework import status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from .calendar_fa import convert, month_grid, today_jalali
from .common import AdminLogMixin, StaffPermission
from .messages import error_response
from .models import CalendarEvent
from .serializers import CalendarEventSerializer


def _error(request, field, code="validation_error"):
    return error_response(request, code, status.HTTP_400_BAD_REQUEST, field=field)


def _custom_events_for_month(year, month):
    """Custom events falling in the Jalali month (incl. yearly repeats)."""
    first = jdatetime.date(year, month, 1).togregorian()
    if month == 12:
        nxt = jdatetime.date(year + 1, 1, 1).togregorian()
    else:
        nxt = jdatetime.date(year, month + 1, 1).togregorian()
    events = CalendarEvent.objects.filter(
        Q(date__gte=first, date__lt=nxt) | Q(repeat_yearly=True)).order_by("date", "id")
    by_day = {}
    for event in events:
        jd = jdatetime.date.fromgregorian(date=event.date)
        if event.repeat_yearly:
            if jd.month != month:
                continue
            day = jd.day
            try:
                jdatetime.date(year, month, day)
            except ValueError:
                continue  # e.g. Esfand 30 in a non-leap year
        else:
            if (jd.year, jd.month) != (year, month):
                continue
            day = jd.day
        by_day.setdefault(day, []).append({
            "title_fa": event.title_fa,
            "title_en": event.title_en,
            "description": event.description,
            "is_holiday": event.is_holiday,
            "approximate": False,
            "custom": True,
            "event_id": event.id,
            "repeat_yearly": event.repeat_yearly,
        })
    return by_day


class CalendarMonthView(APIView):
    required_permission = "calendar.read"
    permission_classes = [StaffPermission]

    def get(self, request):
        today = today_jalali()
        try:
            year = int(request.query_params.get("year", today.year))
            month = int(request.query_params.get("month", today.month))
        except (TypeError, ValueError):
            return _error(request, "year")
        if not 1 <= month <= 12 or not 1300 <= year <= 1500:
            return _error(request, "month")
        grid = month_grid(year, month)
        custom = _custom_events_for_month(year, month)
        for day in grid["days"]:
            for occasion in day["occasions"]:
                occasion.setdefault("custom", False)
            day["occasions"].extend(custom.get(day["day"], []))
        return Response(grid)


class CalendarConvertView(APIView):
    required_permission = "calendar.read"
    permission_classes = [StaffPermission]

    def get(self, request):
        jalali = request.query_params.get("jalali")
        gregorian = request.query_params.get("gregorian")
        if bool(jalali) == bool(gregorian):
            return _error(request, "jalali")
        try:
            return Response(convert(jalali=jalali, gregorian=gregorian))
        except (ValueError, TypeError):
            field = "jalali" if jalali else "gregorian"
            return _error(request, field, "invalid_date")


class CalendarEventViewSet(AdminLogMixin, viewsets.ModelViewSet):
    queryset = CalendarEvent.objects.select_related("created_by").all()
    serializer_class = CalendarEventSerializer
    permission_classes = [StaffPermission]
    permission_map = {"list": "calendar.read", "retrieve": "calendar.read",
                      "create": "calendar.write", "update": "calendar.write",
                      "partial_update": "calendar.write", "destroy": "calendar.write"}

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        search = params.get("search")
        if search:
            qs = qs.filter(Q(title_fa__icontains=search) | Q(title_en__icontains=search)
                           | Q(description__icontains=search))
        year, month = params.get("year"), params.get("month")
        if year or month:
            today = today_jalali()
            try:
                year_i = int(year) if year else today.year
                month_i = int(month) if month else None
            except (TypeError, ValueError):
                return qs.none()
            if month_i is not None and not 1 <= month_i <= 12:
                return qs.none()
            first_j = jdatetime.date(year_i, month_i or 1, 1)
            if month_i:
                last_j = (jdatetime.date(year_i + 1, 1, 1) if month_i == 12
                          else jdatetime.date(year_i, month_i + 1, 1))
            else:
                last_j = jdatetime.date(year_i + 1, 1, 1)
            qs = qs.filter(
                Q(date__gte=first_j.togregorian(), date__lt=last_j.togregorian())
                | Q(repeat_yearly=True))
            # Yearly repeats outside the requested Jalali month/year are
            # filtered in Python by month (year repeats every year).
            if month_i:
                ids = [e.id for e in qs
                       if not e.repeat_yearly
                       or jdatetime.date.fromgregorian(date=e.date).month == month_i]
                qs = qs.filter(id__in=ids)
        return qs

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)
        AdminLogMixin.perform_create(self, serializer)
