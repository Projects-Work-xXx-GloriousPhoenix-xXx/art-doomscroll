# One image for Render: the API serves the Angular site from wwwroot, so the site and the API share an origin
# (the refresh cookie is SameSite=Strict and needs that without a domain of our own).
# Build: docker build -t art-doomscroll .   Run: see docs/deployment.md.

# ---- Site: Angular production build (environment.ts, apiUrl '/api') ----
FROM node:24-alpine AS site
WORKDIR /src/site
COPY site/package.json site/package-lock.json ./
RUN npm ci
COPY site/ ./
RUN npx ng build

# ---- API: publish ----
FROM mcr.microsoft.com/dotnet/sdk:11.0 AS api
WORKDIR /src
COPY backend/ArtDoomscroll.API/ArtDoomscroll.API.csproj backend/ArtDoomscroll.API/
RUN dotnet restore backend/ArtDoomscroll.API/ArtDoomscroll.API.csproj
COPY backend/ArtDoomscroll.API/ backend/ArtDoomscroll.API/
RUN dotnet publish backend/ArtDoomscroll.API/ArtDoomscroll.API.csproj -c Release -o /app --no-restore

# ---- Runtime ----
FROM mcr.microsoft.com/dotnet/aspnet:11.0
WORKDIR /app
COPY --from=api /app ./
COPY --from=site /src/site/dist/site/browser ./wwwroot

# Render sends traffic to $PORT (set to 8080 in render.yaml) and terminates TLS in front of the app;
# forwarded headers let the app see the original https scheme and client IP.
ENV ASPNETCORE_HTTP_PORTS=8080 \
    ASPNETCORE_FORWARDEDHEADERS_ENABLED=true
EXPOSE 8080

# Non-root user provided by the .NET images.
USER $APP_UID
ENTRYPOINT ["dotnet", "ArtDoomscroll.API.dll"]
