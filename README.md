# Social Media AI

Microservices foundation built with **.NET 10**, **YARP**, **PostgreSQL**, **Angular 21**, and **Docker Compose**.

## Architecture

| Component | Stack | Port (Local / Compose) | Owned Database |
| --- | --- | --- | --- |
| `web-client` | Angular 21 + Nginx | `4200` | N/A |
| `api-gateway` | .NET 10 + YARP Reverse Proxy | `5000` | N/A |
| `identity-service` | .NET 10 + EF Core / Npgsql | `5001` | `identity_db` (`localhost:5433`, schema `identity`) |
| `social-service` | .NET 10 + EF Core / Npgsql | `5002` | `social_db` (`localhost:5434`, schema `social`) |

Shared REST health, status, and initial integration contracts live in `src/BuildingBlocks/Contracts`.

### Gateway Routes

- `/api/identity/**`, `/api/auth/**`, `/api/users/**` -> `identity-cluster` (`identity-service`)
- `/api/social/**`, `/api/posts/**` -> `social-cluster` (`social-service`)
- `/health`, `/health/live`, `/api/health`, `/api/gateway/status` -> served directly by `api-gateway`

## Prerequisites

- .NET 10 SDK
- Node.js 22+ and npm
- Docker and Docker Compose (for full containerized stack)

## Environment Configuration

Copy the example environment file before customizing local values (do not commit `.env` or real secrets):

```bash
cp .env.example .env
```

`docker-compose.yml` provides local-only container defaults if `.env` is not present.

## Quick Start with Docker Compose

Build and start the databases, microservices, YARP gateway, and Angular web client:

```bash
docker compose up -d --build
```

Run the foundation smoke checks:

```bash
bash scripts/smoke-test.sh
```

Stop the stack:

```bash
docker compose down
```

## Building and Running Locally

### Backend (.NET 10)

```bash
dotnet restore SocialMedia.sln
dotnet build SocialMedia.sln --configuration Release
dotnet test SocialMedia.sln --configuration Release
```

To run services independently (with PostgreSQL instances running on ports `5433` and `5434`):

```bash
dotnet run --project src/IdentityService/IdentityService.csproj
dotnet run --project src/SocialService/SocialService.csproj
dotnet run --project src/ApiGateway/ApiGateway.csproj
```

### Frontend (Angular 21)

```bash
cd web-client
npm install
npm run build
npm test
npm start
```

During `npm start`, `web-client/proxy.conf.json` proxies `/api/*` requests to `http://localhost:5000`.

## Health and Status Endpoints

- `GET /health` — Service readiness check (includes database connectivity on domain services)
- `GET /health/live` — Process liveness check
- `GET /api/health` — Structured JSON health payload
- `GET /api/gateway/status` — Aggregated downstream service status from `api-gateway`
- `GET /api/identity/status` — `identity-service` database and configuration status (via gateway or direct)
- `GET /api/social/status` — `social-service` database and configuration status (via gateway or direct)
