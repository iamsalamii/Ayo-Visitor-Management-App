using System.Security.Cryptography;
using Ayo.Application.Abstractions;
using Microsoft.AspNetCore.DataProtection;

namespace Ayo.Infrastructure.Security;

public sealed class DataProtectionSecretProtector : ISecretProtector
{
    public const string Prefix = "enc:v1:";
    private readonly IDataProtector _protector;

    public DataProtectionSecretProtector(IDataProtectionProvider provider)
    {
        _protector = provider.CreateProtector("Ayo.Mfa.TotpSecret.v1");
    }

    public string Protect(string plaintext) => $"{Prefix}{_protector.Protect(plaintext)}";

    public bool IsProtected(string? storedValue) =>
        !string.IsNullOrEmpty(storedValue) && storedValue.StartsWith(Prefix, StringComparison.Ordinal);

    public string Unprotect(string protectedValue)
    {
        if (string.IsNullOrEmpty(protectedValue) || !protectedValue.StartsWith(Prefix, StringComparison.Ordinal))
            throw new CryptographicException("Secret TOTP non chiffré ou format invalide.");

        return _protector.Unprotect(protectedValue[Prefix.Length..]);
    }

    public string MigrateToProtected(string storedValue)
    {
        if (string.IsNullOrEmpty(storedValue))
            throw new CryptographicException("Secret TOTP vide.");

        if (IsProtected(storedValue))
            return storedValue;

        try
        {
            // Legacy unprefixed DataProtection ciphertext -> re-wrap with enc:v1:
            var plaintext = _protector.Unprotect(storedValue);
            return Protect(plaintext);
        }
        catch (CryptographicException)
        {
            // Legacy plaintext Base32 secret -> encrypt with enc:v1:
            return Protect(storedValue);
        }
    }
}
