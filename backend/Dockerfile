FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Ayo.sln ./
COPY src/Ayo.Domain/Ayo.Domain.csproj src/Ayo.Domain/
COPY src/Ayo.Application/Ayo.Application.csproj src/Ayo.Application/
COPY src/Ayo.Persistence/Ayo.Persistence.csproj src/Ayo.Persistence/
COPY src/Ayo.Infrastructure/Ayo.Infrastructure.csproj src/Ayo.Infrastructure/
COPY src/Ayo.Api/Ayo.Api.csproj src/Ayo.Api/
RUN dotnet restore src/Ayo.Api/Ayo.Api.csproj

COPY src/ src/
RUN dotnet publish src/Ayo.Api/Ayo.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
RUN useradd -m -u 10001 ayo
COPY --from=build /app/publish .
RUN mkdir -p /app/App_Data/dpkeys && chown -R ayo:ayo /app/App_Data
USER ayo
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "Ayo.Api.dll"]
