namespace Restaurant.Modules.Catalog.Application;

public sealed record ImageUploadRequest(int Bytes, string? ContentType = null);
public sealed record ImageUpload(Guid UploadId, string UploadUrl);
public sealed record AttachImageRequest(Guid UploadId, string Version, string? ContentType = null);

public static class MenuImageFormat
{
    public const string WebP = "image/webp";
    public const string Jpeg = "image/jpeg";

    public static string? Extension(string? contentType) => contentType?.ToLowerInvariant() switch
    {
        WebP => ".webp",
        Jpeg => ".jpg",
        _ => null
    };

    public static string? PublishedContentType(string fileName)
    {
        if (!System.Text.RegularExpressions.Regex.IsMatch(fileName, @"\A[0-9a-f]{64}\.(?:webp|jpg)\z")) return null;
        return fileName.EndsWith(".jpg", StringComparison.Ordinal) ? Jpeg : WebP;
    }
}

public interface IMenuImages
{
    Task<CatalogResult<ImageUpload>> PrepareAsync(Guid itemId, ImageUploadRequest request, CancellationToken ct);
    Task<CatalogResult<string>> AttachAsync(Guid itemId, AttachImageRequest request, CancellationToken ct);
    Task<CatalogResult<string>> StoreLocalAsync(Guid itemId, string? version, Stream content, CancellationToken ct,
        string contentType = MenuImageFormat.WebP);
    Task<byte[]?> ReadLocalAsync(Guid itemId, string fileName, CancellationToken ct);
}
