using System.Net;
using Ayo.Domain.Common;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Api.Middleware;

public sealed class GlobalExceptionMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<GlobalExceptionMiddleware> _logger;
    private readonly IHostEnvironment _env;

    public GlobalExceptionMiddleware(RequestDelegate next, ILogger<GlobalExceptionMiddleware> logger, IHostEnvironment env)
    {
        _next = next;
        _logger = logger;
        _env = env;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception ex)
        {
            await HandleExceptionAsync(context, ex);
        }
    }

    private async Task HandleExceptionAsync(HttpContext context, Exception exception)
    {
        var (status, title, detail, code) = exception switch
        {
            DomainException dex => (dex.StatusCode, dex.ErrorCode, dex.Message, dex.ErrorCode),
            ValidationException vex => (400, "validation_error", string.Join(" ", vex.Errors.Select(e => e.ErrorMessage)), "validation_error"),
            DbUpdateConcurrencyException => (409, "concurrency_conflict", "La ressource a été modifiée simultanément. Veuillez rafraîchir et réessayer.", "concurrency_conflict"),
            _ => (500, "internal_error", _env.IsDevelopment() ? exception.Message : "Une erreur interne est survenue.", "internal_error")
        };

        if (status >= 500)
            _logger.LogError(exception, "Unhandled exception on {Method} {Path}", context.Request.Method, context.Request.Path);
        else
            _logger.LogWarning("Handled {Status} ({Code}) on {Method} {Path}: {Detail}", status, code, context.Request.Method, context.Request.Path, detail);

        context.Response.StatusCode = status;
        context.Response.ContentType = "application/problem+json";

        var problem = new ProblemDetails
        {
            Status = status,
            Title = title,
            Detail = detail,
            Instance = context.Request.Path
        };
        problem.Extensions["errorCode"] = code;

        await context.Response.WriteAsJsonAsync(problem);
    }
}
