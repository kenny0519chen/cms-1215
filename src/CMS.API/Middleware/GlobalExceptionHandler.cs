using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Middleware;

/// <summary>
/// Last stop for any exception no controller or repository handled: logs it in full on the server
/// and answers with one generic 500, so no stack trace, SQL text or connection detail reaches the client.
/// </summary>
public class GlobalExceptionHandler(ILogger<GlobalExceptionHandler> logger) : IExceptionHandler
{
    /// <summary>Shown to users, so Chinese like the other <c>detail</c> values.</summary>
    public const string SafeMessage = "發生未預期的錯誤，請稍後再試。";

    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken cancellationToken)
    {
        // A client that hung up is not a server error.
        if (exception is OperationCanceledException && context.RequestAborted.IsCancellationRequested)
            return true;

        logger.LogError(exception, "Unhandled exception for {Method} {Path}", context.Request.Method, context.Request.Path);

        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        await context.Response.WriteAsJsonAsync(new ProblemDetails
        {
            Status = StatusCodes.Status500InternalServerError,
            Title = "Internal Server Error",
            Detail = SafeMessage,
            Extensions = { ["traceId"] = context.TraceIdentifier },
        }, options: null, contentType: "application/problem+json", cancellationToken);
        return true;
    }
}
