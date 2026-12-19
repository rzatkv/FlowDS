API_PERMISSIONS = ["customers.read", "customers.write", "services.read", "services.write",
                   "services.add_traffic", "services.control", "traffic.read", "charts.read", "purchases.read"]

def _crud(prefix, label):
    return [(f"{prefix}.view", f"{label} view"), (f"{prefix}.create", f"{label} create"),
            (f"{prefix}.edit", f"{label} edit"), (f"{prefix}.delete", f"{label} delete")]

STAFF_PERMISSION_GROUPS = {
    "dashboard": [("dashboard.view", "Dashboard view")],
    "devices": _crud("devices", "Devices") + [("devices.test", "Devices test connection"),
                                              ("devices.manage", "Devices manage")],
    "shells": _crud("shells", "Shells"),
    "monitors": _crud("monitors", "Traffic monitors") + [("monitors.test", "Monitors test connection")],
    "customers": _crud("customers", "Customers"),
    "services": _crud("services", "Services") + [("services.add_traffic", "Services add traffic"), ("services.control", "Services limit/block control")],
    "purchases": [("purchases.view", "Traffic purchases view")],
    "stats": [("stats.view", "Statistics view")],
    "alerts": _crud("alerts", "Traffic alerts"),
    "email_templates": _crud("email_templates", "Email templates"),
    "api_keys": _crud("api_keys", "API keys"),
    "api_roles": _crud("api_roles", "API roles"),
    "logs": [("logs.view", "Logs view")],
    "staff": _crud("staff", "Staff"),
    "staff_roles": _crud("staff_roles", "Staff roles"),
    "settings": [("settings.view", "Settings view"), ("settings.edit", "Settings edit")],
    "reports": [("reports.view", "Reports view")],
    "calendar": [("calendar.read", "Calendar read"), ("calendar.write", "Calendar write")],
    "i18n": [("i18n.read", "Translations read"), ("i18n.write", "Translations edit")],
}
ALL_STAFF_CODES = [code for group in STAFF_PERMISSION_GROUPS.values() for code, _ in group]

def catalog():
    return [{"group": g, "permissions": [{"code": c, "label": label} for c, label in items]}
            for g, items in STAFF_PERMISSION_GROUPS.items()]
