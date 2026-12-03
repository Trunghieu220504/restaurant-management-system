using System.Net;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Restaurant.Modules.Catalog.Application;
using Restaurant.Modules.Catalog.Domain;
using Restaurant.Modules.Catalog.Infrastructure.Persistence;

namespace Restaurant.Modules.Catalog.Infrastructure;

internal sealed class MenuImages(CatalogDbContext db, IConfiguration configuration) : IMenuImages
{
    private const int MaxBytes = 1024 * 1024;
    private const string LocalPrefix = "db/menu/";
    private string? Bucket => configuration["MenuImages:Bucket"];

    private AmazonS3Client? Client()
    {
        var section = configuration.GetSection("MenuImages");
        if (!Regex.IsMatch(section["AccountId"] ?? "", "^[0-9a-f]{32}$") ||
            string.IsNullOrWhiteSpace(Bucket) || string.IsNullOrEmpty(section["AccessKeyId"]) ||
            string.IsNullOrEmpty(section["SecretAccessKey"]) ||
            !Uri.TryCreate(section["PublicBaseUrl"], UriKind.Absolute, out var media) || media.Scheme != "https") return null;
        return new AmazonS3Client(section["AccessKeyId"], section["SecretAccessKey"], new AmazonS3Config
        {
            ServiceURL = $"https://{section["AccountId"]}.r2.cloudflarestorage.com",
            AuthenticationRegion = "auto",
            ForcePathStyle = true
        });
    }

    private static string Incoming(Guid item, Guid upload, string extension) => $"incoming/menu/{item:N}/{upload:N}{extension}";

    public async Task<CatalogResult<ImageUpload>> PrepareAsync(Guid itemId, ImageUploadRequest request, CancellationToken ct)
    {
        var contentType = request.ContentType?.ToLowerInvariant() ?? MenuImageFormat.WebP;
        var extension = MenuImageFormat.Extension(contentType);
        if (extension is null || request.Bytes is < 12 or > MaxBytes) return CatalogResult<ImageUpload>.Fail(CatalogErrors.InputInvalid);
        using var s3 = Client();
        if (s3 is null) return CatalogResult<ImageUpload>.Fail("catalog.image.unconfigured");
        if (!await db.Set<Mon>().AnyAsync(i => i.Id == itemId, ct)) return CatalogResult<ImageUpload>.Fail(CatalogErrors.ItemNotFound);
        var id = Guid.NewGuid();
        var sign = new GetPreSignedUrlRequest
        {
            BucketName = Bucket,
            Key = Incoming(itemId, id, extension),
            Verb = HttpVerb.PUT,
            Expires = DateTime.UtcNow.AddMinutes(5),
            ContentType = contentType
        };
        sign.Headers.ContentLength = request.Bytes;
        return CatalogResult<ImageUpload>.Ok(new(id, await s3.GetPreSignedURLAsync(sign)));
    }

    public async Task<CatalogResult<string>> AttachAsync(Guid itemId, AttachImageRequest request, CancellationToken ct)
    {
        var contentType = request.ContentType?.ToLowerInvariant() ?? MenuImageFormat.WebP;
        var extension = MenuImageFormat.Extension(contentType);
        if (extension is null || request.UploadId == Guid.Empty || !CatalogRules.TryVersion(request.Version, out var version))
            return CatalogResult<string>.Fail(CatalogErrors.InputInvalid);
        using var s3 = Client();
        if (s3 is null) return CatalogResult<string>.Fail("catalog.image.unconfigured");
        var item = await db.Set<Mon>().SingleOrDefaultAsync(x => x.Id == itemId, ct);
        if (item is null) return CatalogResult<string>.Fail(CatalogErrors.ItemNotFound);
        try
        {
            // The PUT URL can be reused until it expires. Publish only the bytes we verified, under an immutable key.
            using var upload = await s3.GetObjectAsync(Bucket, Incoming(itemId, request.UploadId, extension), ct);
            if (upload.ContentLength is < 12 or > MaxBytes || !string.Equals(upload.Headers.ContentType, contentType, StringComparison.OrdinalIgnoreCase))
                return CatalogResult<string>.Fail(CatalogErrors.InputInvalid);
            var bytes = new byte[(int)upload.ContentLength];
            await upload.ResponseStream.ReadExactlyAsync(bytes, ct);
            if (!MatchesFormat(bytes, extension))
                return CatalogResult<string>.Fail(CatalogErrors.InputInvalid);
            var key = $"menu/{itemId:N}/{FileName(bytes, extension)}";
            if (item.AnhObjectKey == key) return CatalogResult<string>.Ok(key);
            if (!item.Version.SequenceEqual(version)) return CatalogResult<string>.Fail(CatalogErrors.ConcurrencyConflict);
            using var stream = new MemoryStream(bytes, writable: false);
            await s3.PutObjectAsync(new PutObjectRequest
            {
                BucketName = Bucket,
                Key = key,
                InputStream = stream,
                ContentType = contentType,
                UseChunkEncoding = false,
                DisablePayloadSigning = true,
                DisableDefaultChecksumValidation = true
            }, ct);
            if (item.AnhObjectKey?.StartsWith(LocalPrefix, StringComparison.Ordinal) == true &&
                await db.Set<MenuImageContent>().FindAsync([itemId], ct) is { } local)
                db.Remove(local);
            item.AnhObjectKey = key;
            await db.SaveChangesAsync(ct);
            return CatalogResult<string>.Ok(key);
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == HttpStatusCode.NotFound)
        {
            return CatalogResult<string>.Fail("catalog.image.not_found");
        }
        catch (DbUpdateConcurrencyException) { return CatalogResult<string>.Fail(CatalogErrors.ConcurrencyConflict); }
    }

    public async Task<CatalogResult<string>> StoreLocalAsync(Guid itemId, string? version, Stream content, CancellationToken ct,
        string contentType = MenuImageFormat.WebP)
    {
        var extension = MenuImageFormat.Extension(contentType);
        if (extension is null || !CatalogRules.TryVersion(version, out var expected))
            return CatalogResult<string>.Fail(CatalogErrors.InputInvalid);
        var item = await db.Set<Mon>().SingleOrDefaultAsync(x => x.Id == itemId, ct);
        if (item is null) return CatalogResult<string>.Fail(CatalogErrors.ItemNotFound);

        var buffer = new byte[MaxBytes + 1];
        var length = await content.ReadAtLeastAsync(buffer, buffer.Length, false, ct);
        var bytes = buffer.AsSpan(0, length);
        if (!MatchesFormat(bytes, extension)) return CatalogResult<string>.Fail(CatalogErrors.InputInvalid);
        var fileName = FileName(bytes, extension);
        var key = $"{LocalPrefix}{itemId:N}/{fileName}";
        if (item.AnhObjectKey == key) return CatalogResult<string>.Ok(key);
        if (!item.Version.SequenceEqual(expected)) return CatalogResult<string>.Fail(CatalogErrors.ConcurrencyConflict);

        var row = await db.Set<MenuImageContent>().FindAsync([itemId], ct);
        if (row is null)
        {
            row = new MenuImageContent { ItemId = itemId };
            db.Add(row);
        }
        row.FileName = fileName;
        row.Content = buffer[..length];
        item.AnhObjectKey = key;
        try
        {
            await db.SaveChangesAsync(ct);
            return CatalogResult<string>.Ok(key);
        }
        catch (DbUpdateConcurrencyException) { return CatalogResult<string>.Fail(CatalogErrors.ConcurrencyConflict); }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
        {
            return CatalogResult<string>.Fail(CatalogErrors.ConcurrencyConflict);
        }
    }

    public Task<byte[]?> ReadLocalAsync(Guid itemId, string fileName, CancellationToken ct) =>
        db.Set<MenuImageContent>().AsNoTracking()
            .Where(image => image.ItemId == itemId && image.FileName == fileName)
            .Select(image => image.Content)
            .SingleOrDefaultAsync(ct);

    private static bool MatchesFormat(ReadOnlySpan<byte> bytes, string extension)
    {
        if (bytes.Length is < 12 or > MaxBytes) return false;
        return extension == ".jpg"
            ? bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF && bytes[^2] == 0xFF && bytes[^1] == 0xD9
            : bytes[..4].SequenceEqual("RIFF"u8) && bytes.Slice(8, 4).SequenceEqual("WEBP"u8);
    }

    private static string FileName(ReadOnlySpan<byte> bytes, string extension) => $"{Convert.ToHexStringLower(SHA256.HashData(bytes))}{extension}";
}
