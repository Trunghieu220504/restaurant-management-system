import Image from "next/image";
import { useState } from "react";
import { authFetch } from "@/lib/auth/auth-client";
import type { MenuItem } from "./api";
import styles from "./catalog.module.css";

export function MenuPhoto({ objectKey }: { objectKey?: string | null }) {
    const match =
        /^(db\/)?menu\/([a-f0-9]{32})\/([a-f0-9]{64}\.(?:webp|jpg))$/.exec(
            objectKey ?? "",
        );
    if (!match) return null;
    return (
        <Image
            unoptimized
            loading="lazy"
            width={160}
            height={120}
            alt=""
            src={`/api/public/menu-images/${match[2]}/${match[3]}${match[1] ? "/content" : ""}`}
            className="aspect-[4/3] w-24 shrink-0 rounded-md object-cover"
        />
    );
}

const maxThumbnailBytes = 1024 * 1024;

async function encodeThumbnail(
    canvas: HTMLCanvasElement,
    contentType: "image/webp" | "image/jpeg",
    quality: number,
) {
    const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, contentType, quality),
    );
    return blob?.type === contentType && blob.size <= maxThumbnailBytes
        ? blob
        : null;
}

async function thumbnail(file: File): Promise<Blob> {
    if (
        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size > 10 * 1024 * 1024
    )
        throw Error("Chọn ảnh JPEG, PNG hoặc WebP dưới 10 MB.");
    const url = URL.createObjectURL(file);
    try {
        const image = document.createElement("img");
        image.src = url;
        await image.decode().catch(() => {
            throw Error(
                "Không đọc được ảnh. Hãy chọn tệp JPEG, PNG hoặc WebP.",
            );
        });
        const scale = Math.min(
            1,
            960 / Math.max(image.naturalWidth, image.naturalHeight),
        );
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) throw Error("Không thể mở trình xử lý ảnh.");
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const webp = await encodeThumbnail(canvas, "image/webp", 0.82);
        if (webp) return webp;

        // Safari can return PNG for a WebP request. JPEG also needs an opaque background.
        context.globalCompositeOperation = "destination-over";
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        const jpeg =
            (await encodeThumbnail(canvas, "image/jpeg", 0.82)) ??
            (await encodeThumbnail(canvas, "image/jpeg", 0.65));
        if (jpeg) return jpeg;
        throw Error(
            "Không thể tối ưu ảnh này. Hãy chọn ảnh có kích thước nhỏ hơn.",
        );
    } finally {
        URL.revokeObjectURL(url);
    }
}
export function PhotoUpload({
    item,
    refresh,
}: {
    item: MenuItem;
    refresh: () => Promise<void>;
}) {
    const [busy, setBusy] = useState(false),
        [error, fail] = useState("");
    async function upload(file: File) {
        setBusy(true);
        fail("");
        try {
            const blob = await thumbnail(file);
            const path = `/api/catalog/items/${item.id}/image`;
            const headers = { "Content-Type": "application/json" };
            const signed = await authFetch(path + "/upload", {
                method: "POST",
                headers,
                body: JSON.stringify({
                    bytes: blob.size,
                    contentType: blob.type,
                }),
            });
            let attach: Response;
            if (signed.ok) {
                const { uploadId, uploadUrl } = await signed.json();
                const put = await fetch(uploadUrl, {
                    method: "PUT",
                    credentials: "omit",
                    referrerPolicy: "no-referrer",
                    headers: { "Content-Type": blob.type },
                    body: blob,
                });
                if (!put.ok)
                    throw Error("Tải lên R2 thất bại. Hãy chọn lại ảnh.");
                attach = await authFetch(path, {
                    method: "PUT",
                    headers,
                    body: JSON.stringify({
                        uploadId,
                        version: item.version,
                        contentType: blob.type,
                    }),
                });
            } else {
                const problem = await signed.json().catch(() => null);
                if (
                    signed.status !== 503 ||
                    problem?.code !== "catalog.image.unconfigured"
                )
                    throw Error(
                        "Không thể bắt đầu tải ảnh. Kiểm tra quyền rồi thử lại.",
                    );
                attach = await authFetch(path + "/content", {
                    method: "PUT",
                    headers: {
                        "Content-Type": blob.type,
                        "X-Menu-Item-Version": item.version,
                    },
                    body: blob,
                });
            }
            if (attach.status === 409) {
                await refresh();
                throw Error("Món đã thay đổi. Kiểm tra lại rồi chọn ảnh.");
            }
            if (!attach.ok) throw Error("Không thể gắn ảnh vào món.");
            await refresh();
        } catch (e) {
            fail(e instanceof Error ? e.message : "Không thể tải ảnh.");
        } finally {
            setBusy(false);
        }
    }
    return (
        <div>
            <label className={styles.photoPicker}>
                {item.imageObjectKey ? "Đổi ảnh món" : "Thêm ảnh món"}
                <input
                    aria-label={`Ảnh món ${item.name}`}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={busy}
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) void upload(file);
                    }}
                />
            </label>
            {busy && <p role="status">Đang tải ảnh…</p>}
            {error && <p role="alert">{error}</p>}
        </div>
    );
}
