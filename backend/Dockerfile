FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY Stash.slnx ./
COPY src/Stash.Api/Stash.Api.csproj ./src/Stash.Api/
RUN dotnet restore ./src/Stash.Api/Stash.Api.csproj

COPY src/Stash.Api/ ./src/Stash.Api/
RUN dotnet publish ./src/Stash.Api/Stash.Api.csproj -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

ENV ASPNETCORE_URLS=http://+:8080
ENV ASPNETCORE_ENVIRONMENT=Production
EXPOSE 8080

COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "Stash.Api.dll"]
