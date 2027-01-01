using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Errors;
using ArtDoomscroll.API.Features.Artists;
using ArtDoomscroll.API.Features.Authentication;
using ArtDoomscroll.API.Features.Library;
using ArtDoomscroll.API.Features.Me;
using ArtDoomscroll.API.Features.Admin;
using ArtDoomscroll.API.Features.Catalog;
using ArtDoomscroll.API.Features.Categories;
using ArtDoomscroll.API.Features.Duplicates;
using ArtDoomscroll.API.Features.Merges;
using ArtDoomscroll.API.Features.Moderation;
using ArtDoomscroll.API.Features.Unavailable;
using ArtDoomscroll.API.Features.Works;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Scalar.AspNetCore;
using System.Text;
using System.Text.Json.Serialization;
using ArtDoomscroll.API.Features.Images;
using Microsoft.AspNetCore.StaticFiles;

var builder = WebApplication.CreateBuilder(args);

var corsOrigins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? [];
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy
    .WithOrigins(corsOrigins)
    .WithHeaders("Authorization", "Content-Type")
    .WithMethods("GET", "POST", "PUT", "PATCH", "DELETE")
    .AllowCredentials()));

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer();

builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<IOptions<JwtOptions>>((o, jwtOptions) =>
    {
        var jwt = jwtOptions.Value;
        o.MapInboundClaims = false;
        o.TokenValidationParameters = new TokenValidationParameters
        {
            ValidIssuer = jwt.Issuer,
            ValidAudience = jwt.Audience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.SigningKey)),
            ClockSkew = TimeSpan.FromSeconds(30),
        };
    });

builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .Build());

builder.Services.AddDbContext<AppDoomscrollDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));

builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));

builder.Services.AddHttpClient(GetImage.ClientName, client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("art-doomscroll/1.0");
})
.ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false });

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, HttpCurrentUser>();

builder.Services.AddControllers();
builder.Services.AddOpenApi(options =>
{
    options.CreateSchemaReferenceId = typeInfo =>
        typeInfo.Type.IsNested
            ? $"{typeInfo.Type.DeclaringType!.Name}{typeInfo.Type.Name}"
            : OpenApiOptions.CreateDefaultSchemaReferenceId(typeInfo);
});

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<BadRequestExceptionHandler>();

builder.Services.AddOptions<JwtOptions>()
    .Bind(builder.Configuration.GetSection(JwtOptions.SectionName))
    .ValidateDataAnnotations()
    .ValidateOnStart();

builder.Services.AddOptions<GoogleOptions>()
    .Bind(builder.Configuration.GetSection(GoogleOptions.SectionName))
    .ValidateDataAnnotations()
    .ValidateOnStart();

builder.Services.AddOptions<AdminOptions>()
    .Bind(builder.Configuration.GetSection(AdminOptions.SectionName));

builder.Services.AddOptions<VoteOptions>()
    .Bind(builder.Configuration.GetSection(VoteOptions.SectionName));

builder.Services.AddOptions<HashOptions>()
    .Bind(builder.Configuration.GetSection(HashOptions.SectionName));
builder.Services.AddHostedService<ImageHashWorker>();
builder.Services.AddOptions<PictureCheckOptions>()
    .Bind(builder.Configuration.GetSection(PictureCheckOptions.SectionName));
builder.Services.AddHostedService<PictureCheckWorker>();

builder.Services.AddHttpClient(TagWorker.ClientName, client =>
{
    client.Timeout = TimeSpan.FromSeconds(20);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("art-doomscroll/1.0");
});
builder.Services.AddOptions<TagOptions>()
    .Bind(builder.Configuration.GetSection(TagOptions.SectionName));
builder.Services.AddSingleton<TagSignal>();
builder.Services.AddHostedService<TagWorker>();

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<TokenService>();
builder.Services.AddSingleton<HandoffCodes>();
builder.Services.AddHostedService<PurgeDeletedAccounts>();

var app = builder.Build();

app.UseExceptionHandler();

// Every API endpoint is under /api: the same host also serves the site (wwwroot), whose routes (/library,
// /artists) would otherwise collide with the API's (GET /artists).
var api = app.MapGroup("/api");

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().AllowAnonymous();
    app.MapScalarApiReference().AllowAnonymous();
    AuthDev.Map(api);
    await DevDataSeeder.SeedAsync(app.Services);
}

// No UseHttpsRedirection: in production a proxy (Render) terminates TLS and redirects HTTP itself; the app sees the
// original scheme through X-Forwarded-Proto (ASPNETCORE_FORWARDEDHEADERS_ENABLED in the Dockerfile).

// The site: the Angular build copied into wwwroot by the Dockerfile (in development there is none, ng serve
// serves the site). Before authentication: static files are public.
// A GET that matched no endpoint and is not a file or under /api is a site route (/library, /artists?status=Liked):
// it gets index.html and Angular's router shows the page. Done here rather than with MapFallbackToFile: a fallback
// endpoint competes with real ones, and routing picks it for POST /api/auth/refresh without a Content-Type (the
// site's refresh has no body), because the JSON endpoint is filtered out by its content type.
app.Use((context, next) =>
{
    var request = context.Request;
    if (context.GetEndpoint() is null
        && (HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method))
        && !request.Path.StartsWithSegments("/api")
        && !Path.HasExtension(request.Path.Value))
    {
        request.Path = "/index.html";
    }
    return next(context);
});
app.UseStaticFiles(new StaticFileOptions { OnPrepareResponse = SiteCache.Apply });

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Liveness for the host's health check: no database call, so a paused database does not fail a deploy.
api.MapGet("/health", () => Results.Ok()).AllowAnonymous();

AddArtist.Map(api);
UpdateArtistStatus.Map(api);
UpdateArtistNote.Map(api);
ListArtists.Map(api);
SimilarArtists.Map(api);
GetArtist.Map(api);
DeleteArtist.Map(api);
UpdateArtistStatuses.Map(api);
DeleteArtists.Map(api);

AddWork.Map(api);
UpdateWorkStatus.Map(api);
ListWorks.Map(api);
SimilarWorks.Map(api);
GetWork.Map(api);
LookupWork.Map(api);
DeleteWork.Map(api);
UpdateWorkStatuses.Map(api);
DeleteWorks.Map(api);
FindWork.Map(api);
LookAlikes.Map(api);

ListCategories.Map(api);
SuggestCategories.Map(api);
ChangeWorkCategories.Map(api);
OwnCategory.Map(api);

MergeWorks.Map(api);
MergeArtists.Map(api);
SplitWork.Map(api);
SplitArtist.Map(api);

ListUsers.Map(api);
SetUserRole.Map(api);

ListGroups.Map(api);
DecideGroup.Map(api);

ListDuplicates.Map(api);
CountDuplicates.Map(api);
WorksInCommon.Map(api);
AnswerDuplicate.Map(api);
UndoMerge.Map(api);
ListConflicts.Map(api);
ListUnavailable.Map(api);
KeepUnavailable.Map(api);

LookupLibrary.Map(api);

AuthGoogle.Map(api);
AuthGoogleRedirect.Map(api);
RefreshSession.Map(api);
Logout.Map(api);
AuthHandoff.Map(api);

GetMe.Map(api);
GetMyStats.Map(api);
GetStatsOverview.Map(api);
ExportLibrary.Map(api);
ImportLibrary.Map(api);
ClearLibrary.Map(api);
CountClearLibrary.Map(api);
DeleteAccount.Map(api);
ListSessions.Map(api);
EndSession.Map(api);
EndOtherSessions.Map(api);
GetExtensionSettings.Map(api);
SaveExtensionSettings.Map(api);
GetSiteSettings.Map(api);
SaveSiteSettings.Map(api);

GetImage.Map(api);

app.Run();

// Cache headers for the site: Angular's bundles carry a content hash in the name (main-NKUJHH3U.js), so they never
// change and are cached for a year. Everything else (index.html, favicon.ico) is revalidated every time (a cheap
// 304 with the ETag), or a new deploy would keep serving the old index.html and its old bundles.
static partial class SiteCache
{
    private const string Immutable = "public, max-age=31536000, immutable";

    public static void Apply(StaticFileResponseContext context) =>
        context.Context.Response.Headers.CacheControl =
            HashedBundle().IsMatch(context.File.Name) ? Immutable : "no-cache";

    [System.Text.RegularExpressions.GeneratedRegex(@"-[A-Za-z0-9]{8}\.(js|css)$")]
    private static partial System.Text.RegularExpressions.Regex HashedBundle();
}
