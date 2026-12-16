# PROJECT CONTEXT — AYO VISITOR MANAGEMENT PLATFORM

- **Référentiel d'orchestration :** `C:\Users\DELL\Desktop\ANTIGRAVITY-ORCHESTRATION`
- **Backend :** ASP.NET Core 9.0 (C#), EF Core 9, PostgreSQL (`postgresql-x64-18`), FluentValidation, Swashbuckle/OpenAPI
- **Frontend :** React 19, TypeScript, Vite 8, Tailwind CSS v4, Zustand 5
- **Architecture :** Monolithe modulaire (`Ayo.Domain`, `Ayo.Application`, `Ayo.Infrastructure`, `Ayo.Persistence`, `Ayo.Api`)
- **Sécurité :** JWT Access Token (15 min) + Refresh Token Cookie HttpOnly/SameSite avec rotation & révocation, RBAC 23 permissions, isolation multi-tenant `OrganizationId`, QR codes HMAC/SHA-256.
