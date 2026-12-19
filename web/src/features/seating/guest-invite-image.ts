export async function createGuestInviteImage(
    url: string,
    name: string,
    expires: number,
) {
    const qr = await import("qrcode");
    const code = document.createElement("canvas");
    await qr.toCanvas(code, url, { width: 512, margin: 4 });

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw Error("Canvas unavailable");
    const width = 576;
    const font = "600 28px Arial, sans-serif";
    context.font = font;
    const lines: string[] = [];
    let line = "";
    for (const character of Array.from(name)) {
        if (context.measureText(line + character).width > width - 64 && line) {
            const space = line.lastIndexOf(" ");
            lines.push((space > 0 ? line.slice(0, space) : line).trim());
            line = space > 0 ? line.slice(space + 1) : "";
        }
        line += character;
    }
    lines.push(line.trim());

    const headingHeight = 32 + lines.length * 36;
    canvas.width = width;
    canvas.height = headingHeight + code.height + 64;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#111111";
    context.font = font;
    context.textAlign = "center";
    context.textBaseline = "top";
    lines.forEach((text, index) =>
        context.fillText(text, width / 2, 24 + index * 36),
    );
    context.drawImage(code, 32, headingHeight);
    context.font = "20px Arial, sans-serif";
    context.fillText(
        "Hết hạn: " +
            new Intl.DateTimeFormat("vi-VN", {
                timeZone: "Asia/Ho_Chi_Minh",
                dateStyle: "short",
                timeStyle: "short",
            }).format(expires),
        width / 2,
        headingHeight + code.height + 16,
    );
    const slug = name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[đĐ]/g, "d")
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "");
    return {
        image: canvas.toDataURL("image/png"),
        width: canvas.width,
        height: canvas.height,
        filename: `qr-${slug || "ban"}.png`,
    };
}
