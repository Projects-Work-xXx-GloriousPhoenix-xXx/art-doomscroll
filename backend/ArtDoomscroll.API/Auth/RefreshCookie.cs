namespace ArtDoomscroll.API.Auth;

    public static class RefreshCookie
    {
        public const string Name = "ad_refresh";

        public static void Set(HttpResponse response, string token, DateTime expiresAt) =>
            response.Cookies.Append(Name, token, Options(expiresAt));

        public static string? Read(HttpRequest request) =>
            request.Cookies.TryGetValue(Name, out var value) ? value : null;

        public static void Delete(HttpResponse response) =>
            response.Cookies.Delete(Name, Options(null));

        private static CookieOptions Options(DateTime? expiresAt) => new()
        {
            HttpOnly = true,
            Secure = true,
            SameSite = SameSiteMode.Strict,
            Path = "/api/auth",
            Expires = expiresAt,
            IsEssential = true,
        };
}
