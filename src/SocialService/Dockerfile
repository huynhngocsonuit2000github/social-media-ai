FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY ["src/BuildingBlocks/Contracts/Contracts.csproj", "src/BuildingBlocks/Contracts/"]
COPY ["src/SocialService/SocialService.csproj", "src/SocialService/"]
RUN dotnet restore "src/SocialService/SocialService.csproj"

COPY src/BuildingBlocks/Contracts/ src/BuildingBlocks/Contracts/
COPY src/SocialService/ src/SocialService/
RUN dotnet publish "src/SocialService/SocialService.csproj" -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "SocialService.dll"]
