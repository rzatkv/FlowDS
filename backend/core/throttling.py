from rest_framework.throttling import SimpleRateThrottle

class AuthRateThrottle(SimpleRateThrottle):
    scope = "auth"
    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}

class PublicApiRateThrottle(SimpleRateThrottle):
    scope = "public_api"
    def get_cache_key(self, request, view):
        key = getattr(request, "api_key", None)
        ident = f"key:{key.id}" if key else self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}
