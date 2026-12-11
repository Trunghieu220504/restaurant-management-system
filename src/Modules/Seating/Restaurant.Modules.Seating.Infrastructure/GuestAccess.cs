using System.Data.Common;
using System.Security.Cryptography;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Restaurant.Modules.Seating.Application;
using Restaurant.Modules.Seating.Domain;
using Restaurant.Modules.Seating.Infrastructure.Persistence;
using Restaurant.Shared.Contracts;

namespace Restaurant.Modules.Seating.Infrastructure;

internal sealed class GuestAccess(SeatingDbContext db, TimeProvider clock, IBusinessDayDirectory days,
    IBusinessAudit audit) : IGuestAccess, IGuestGrants
{
    private static byte[]? Hash(string? text, bool shared = false)
    {
        if (text?.Length != 43) return null;
        try
        {
            var bytes = WebEncoders.Base64UrlDecode(text);
            return bytes.Length == 32 && WebEncoders.Base64UrlEncode(bytes) == text ? Digest(bytes, shared) : null;
        }
        catch (FormatException) { return null; }
    }

    // Domain separation prevents adding or removing the prefix to change a code's scope.
    private static byte[] Digest(byte[] bytes, bool shared) =>
        shared ? SHA256.HashData(new byte[] { 1 }.Concat(bytes).ToArray()) : SHA256.HashData(bytes);

    private Task<PhienSuDung?> LockSession(long id, CancellationToken ct) =>
        db.Sessions.FromSqlInterpolated($"SELECT * FROM seating.PhienSuDung WITH (UPDLOCK) WHERE Id={id}")
            .AsNoTracking()
            .SingleOrDefaultAsync(ct);

    public async Task<SeatingResult<GuestInvite>> InviteAsync(long session, Guid actor, CancellationToken ct, bool shared = false)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // The day is immutable; look it up without taking the session update lock first.
        var dayId = await db.Sessions.AsNoTracking().Where(x => x.Id == session)
            .Select(x => (Guid?)x.NgayBanId).SingleOrDefaultAsync(ct);
        if (dayId is null) return SeatingResult<GuestInvite>.Fail(SeatingErrors.SessionClosed);
        bool dayOpen;
        try
        {
            dayOpen = await days.RequireOpenAsync(tx.GetDbTransaction(), dayId.Value, ct);
        }
        catch (TimeoutException)
        {
            return SeatingResult<GuestInvite>.Fail(SeatingErrors.DayNotOpen);
        }
        var row = await LockSession(session, ct);
        if (row is null || row.DongLuc is not null) return SeatingResult<GuestInvite>.Fail(SeatingErrors.SessionClosed);
        if (!dayOpen) return SeatingResult<GuestInvite>.Fail(SeatingErrors.DayNotOpen);
        var locator = await db.Tables.Where(t => t.Id == row.BanHienTaiId).Select(t => t.MaQrCongKhai).SingleAsync(ct);
        var bytes = RandomNumberGenerator.GetBytes(32);
        var hash = Digest(bytes, shared);
        var now = clock.GetUtcNow();
        var expiry = shared ? DateTimeOffset.MaxValue : now.AddMinutes(10);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO seating.MaThamGiaPhien (MaHash, PhienSuDungId, NguoiCapId, TaoLuc, HetHanLuc)
            VALUES ({hash},{session},{actor},{now.UtcDateTime},{expiry.UtcDateTime})
            """, ct);
        await audit.AppendAsync(new("Seating", "qr.invite", "PhienSuDung", SeatingRules.Number(row.Id),
            actor, row.NgayBanId), ct);
        await tx.CommitAsync(ct);
        return SeatingResult<GuestInvite>.Ok(new(locator, (shared ? "s." : "") + WebEncoders.Base64UrlEncode(bytes), expiry));
    }

    private sealed record Invitation(long PhienSuDungId, DateTime HetHanLuc, DateTime? DaDungLuc, DateTime? ThuHoiLuc);

    public async Task<SeatingResult<GuestToken>> ExchangeAsync(GuestExchange request, CancellationToken ct)
    {
        const string invalid = "qr.code.invalid";
        var shared = request.JoinCode?.StartsWith("s.", StringComparison.Ordinal) == true;
        var hash = Hash(shared ? request.JoinCode![2..] : request.JoinCode, shared);
        if (hash is null || string.IsNullOrWhiteSpace(request.TableCode) || request.TableCode.Length > 100)
            return SeatingResult<GuestToken>.Fail(invalid);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var invite = await db.Database.SqlQuery<Invitation>($"""
            SELECT PhienSuDungId,HetHanLuc,DaDungLuc,ThuHoiLuc FROM seating.MaThamGiaPhien WHERE MaHash={hash}
            """).SingleOrDefaultAsync(ct);
        if (invite is null) return SeatingResult<GuestToken>.Fail(invalid);
        var dayId = await db.Sessions.AsNoTracking().Where(x => x.Id == invite.PhienSuDungId)
            .Select(x => (Guid?)x.NgayBanId).SingleOrDefaultAsync(ct);
        if (dayId is null) return SeatingResult<GuestToken>.Fail(invalid);
        bool dayOpen;
        try
        {
            dayOpen = await days.RequireOpenAsync(tx.GetDbTransaction(), dayId.Value, ct);
        }
        catch (TimeoutException)
        {
            return SeatingResult<GuestToken>.Fail(SeatingErrors.DayNotOpen);
        }
        var session = await LockSession(invite.PhienSuDungId, ct);
        // A close or another exchange may have completed while we waited for the locks.
        invite = await db.Database.SqlQuery<Invitation>($"""
            SELECT PhienSuDungId,HetHanLuc,DaDungLuc,ThuHoiLuc FROM seating.MaThamGiaPhien WHERE MaHash={hash}
            """).SingleOrDefaultAsync(ct);
        if (invite is null) return SeatingResult<GuestToken>.Fail(invalid);
        if (session is null || session.DongLuc is not null || invite.ThuHoiLuc is not null)
            return SeatingResult<GuestToken>.Fail(shared ? "qr.token.revoked" : invalid);
        var tableCode = await db.Tables.Where(t => t.Id == session.BanHienTaiId).Select(t => t.MaQrCongKhai).SingleAsync(ct);
        if (request.TableCode != tableCode) return SeatingResult<GuestToken>.Fail(invalid);
        var now = clock.GetUtcNow();
        if (invite.HetHanLuc <= now.UtcDateTime) return SeatingResult<GuestToken>.Fail("qr.code.expired");
        if (!shared && invite.DaDungLuc is not null) return SeatingResult<GuestToken>.Fail("qr.code.used");
        if (!dayOpen) return SeatingResult<GuestToken>.Fail(SeatingErrors.DayNotOpen);
        var used = shared ? 1 : await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE seating.MaThamGiaPhien SET DaDungLuc={now.UtcDateTime}
            WHERE MaHash={hash} AND DaDungLuc IS NULL AND ThuHoiLuc IS NULL
            """, ct);
        if (used != 1) return SeatingResult<GuestToken>.Fail("qr.code.used");
        var bytes = RandomNumberGenerator.GetBytes(32);
        var expiry = now.AddHours(4);
        var grant = new QuyenTruyCapKhach
        {
            Id = Guid.NewGuid(),
            PhienSuDungId = session.Id,
            TokenHash = SHA256.HashData(bytes),
            TaoLuc = now.UtcDateTime,
            HetHanLuc = expiry.UtcDateTime
        };
        db.Grants.Add(grant);
        await db.SaveChangesAsync(ct);
        await audit.AppendAsync(new("Seating", "qr.exchange", "QuyenTruyCapKhach", grant.Id.ToString("D"),
            BusinessDayId: session.NgayBanId, Reason: shared ? $"GUEST_JOINED session={session.Id} table={session.BanHienTaiId}" : null, ResolveActor: false), ct);
        await tx.CommitAsync(ct);
        return SeatingResult<GuestToken>.Ok(new(WebEncoders.Base64UrlEncode(bytes), expiry));
    }

    public async Task<SeatingResult<GuestSession>> CheckAsync(string token, CancellationToken ct)
    {
        var result = await ResolveAsync(token, ct);
        return result.Value is { } grant
            ? SeatingResult<GuestSession>.Ok(new(grant.TableName, grant.ExpiresAt, true, grant.Id, grant.SessionId.ToString(System.Globalization.CultureInfo.InvariantCulture)))
            : SeatingResult<GuestSession>.Fail(result.Error!);
    }

    public async Task<SeatingResult<GuestGrant>> ResolveAsync(string token, CancellationToken ct)
    {
        var hash = Hash(token);
        if (hash is null) return SeatingResult<GuestGrant>.Fail("qr.token.invalid");
        var row = await (from g in db.Grants
                         join s in db.Sessions on g.PhienSuDungId equals s.Id
                         join t in db.Tables on s.BanHienTaiId equals t.Id
                         where g.TokenHash == hash
                         select new { g.Id, g.PhienSuDungId, s.NgayBanId, g.HetHanLuc, g.ThuHoiLuc, s.DongLuc, s.BanHienTaiId, t.Ten })
            .SingleOrDefaultAsync(ct);
        if (row is null) return SeatingResult<GuestGrant>.Fail("qr.token.invalid");
        var error = GrantError(row.HetHanLuc, row.ThuHoiLuc, row.DongLuc);
        return error is null
            ? SeatingResult<GuestGrant>.Ok(new(row.Id, row.PhienSuDungId, row.NgayBanId, row.Ten,
                DateTime.SpecifyKind(row.HetHanLuc, DateTimeKind.Utc), row.BanHienTaiId))
            : SeatingResult<GuestGrant>.Fail(error);
    }

    public async Task<string?> LockAsync(string token, Guid grantId, long sessionId, DbTransaction transaction, CancellationToken ct)
    {
        var hash = Hash(token);
        if (hash is null) return "qr.token.invalid";
        await using var seating = new SeatingDbContext(new DbContextOptionsBuilder<SeatingDbContext>()
            .UseSqlServer(transaction.Connection!).Options);
        await seating.Database.UseTransactionAsync(transaction, ct);
        var row = await seating.Sessions.FromSqlInterpolated(
                $"SELECT * FROM seating.PhienSuDung WITH (UPDLOCK) WHERE Id={sessionId}")
            .AsNoTracking().SingleOrDefaultAsync(ct);
        if (row is null || row.DongLuc is not null) return "qr.token.revoked";
        var current = await seating.Grants.AsNoTracking().SingleOrDefaultAsync(
            g => g.Id == grantId && g.PhienSuDungId == sessionId && g.TokenHash == hash, ct);
        return current is null ? "qr.token.invalid" : GrantError(current.HetHanLuc, current.ThuHoiLuc, row.DongLuc);
    }

    private string? GrantError(DateTime expiry, DateTime? revoked, DateTime? closed) =>
        revoked is not null || closed is not null ? "qr.token.revoked"
        : expiry <= clock.GetUtcNow().UtcDateTime ? "qr.token.expired" : null;
}
