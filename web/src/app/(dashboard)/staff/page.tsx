"use client";
import { ValidatedInput } from "@/components/ui/validated-control";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import type { components } from "@/lib/api/generated";
import { request, ReadState, useRead } from "@/features/management/api";
import s from "@/features/management/management.module.css";
type Account = components["schemas"]["AccountDto"];
type Action = "create" | "roles" | "reset-password" | "activate" | "deactivate";
type Editor = { action: Action; account?: Account };
const labels: Record<Action, string> = {
    create: "Tạo tài khoản",
    roles: "Đổi vai trò",
    "reset-password": "Đặt lại mật khẩu",
    activate: "Mở lại tài khoản",
    deactivate: "Khóa tài khoản",
};
const roles: Record<string, string> = {
    Staff: "Nhân viên",
    Kitchen: "Bếp",
    Bar: "Bar",
    Manager: "Quản lý",
    Admin: "Quản trị",
};
const root = "/api/identity/accounts";
function AccountForm({
    editor,
    all,
    onClose,
    onSaved,
}: {
    editor: Editor;
    all: boolean;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { action, account } = editor;
    const [error, setError] = useState(""),
        [busy, setBusy] = useState(false);
    const lock = useRef(false);
    const [missingRole, setMissingRole] = useState(false);
    const hasRoles = action === "create" || action === "roles";
    return (
        <form
            className={`${s.card} ${s.accountEditor}`}
            onSubmit={async (e) => {
                e.preventDefault();
                if (lock.current) return;
                const fields = new FormData(e.currentTarget);
                const chosen = fields.getAll("role");
                if (hasRoles && !chosen.length) {
                    setMissingRole(true);
                    return;
                }
                lock.current = true;
                setBusy(true);
                setError("");
                const payload =
                    action === "create"
                        ? {
                              userName: String(fields.get("name")).trim(),
                              email: String(fields.get("email")).trim(),
                              password: fields.get("password"),
                              roles: chosen,
                          }
                        : action === "roles"
                          ? { roles: chosen }
                          : action === "reset-password"
                            ? { newPassword: fields.get("password") }
                            : undefined;
                try {
                    await request(
                        action === "create"
                            ? root
                            : root + "/" + account!.id + "/" + action,
                        {
                            method: action === "roles" ? "PUT" : "POST",
                            headers: payload
                                ? { "Content-Type": "application/json" }
                                : undefined,
                            body: JSON.stringify(payload),
                        },
                    );
                    onSaved();
                } catch (e) {
                    setError(
                        e instanceof Error
                            ? e.message
                            : "Không thể lưu thay đổi.",
                    );
                } finally {
                    lock.current = false;
                    setBusy(false);
                }
            }}
        >
            <h2>
                {labels[action]} {account?.userName}
            </h2>
            <fieldset disabled={busy} className={s.editorFields}>
                {action === "create" && (
                    <div className={s.accountDetails}>
                        <label>
                            Tên đăng nhập
                            <ValidatedInput
                                name="name"
                                required
                                maxLength={256}
                                pattern="[A-Za-z0-9._@+\-]+"
                                title="Tên đăng nhập chỉ gồm chữ không dấu, số hoặc các ký tự . _ @ + -"
                                autoComplete="off"
                            />
                        </label>
                        <label>
                            Email
                            <ValidatedInput
                                type="email"
                                name="email"
                                maxLength={256}
                                required
                            />
                        </label>
                    </div>
                )}
                {(action === "create" || action === "reset-password") && (
                    <div className={s.passwordField}>
                        <label htmlFor="account-password">Mật khẩu mới</label>
                        <ValidatedInput
                            id="account-password"
                            type="password"
                            name="password"
                            required
                            minLength={12}
                            maxLength={1024}
                            pattern={
                                "(?=[\\s\\S]*[A-Z])(?=[\\s\\S]*[a-z])(?=[\\s\\S]*[0-9])(?=[\\s\\S]*[^a-zA-Z0-9])[\\s\\S]{12,}"
                            }
                            title="Mật khẩu cần ít nhất 12 ký tự, gồm chữ hoa (A-Z), chữ thường (a-z), chữ số và ký tự đặc biệt."
                            autoComplete="new-password"
                            aria-describedby="password-length"
                        />
                        <small id="password-length">
                            Ít nhất 12 ký tự, gồm chữ hoa, chữ thường, chữ số và
                            ký tự đặc biệt.
                        </small>
                    </div>
                )}
                {hasRoles && (
                    <fieldset
                        aria-invalid={missingRole}
                        aria-describedby={
                            missingRole ? "account-role-error" : undefined
                        }
                        onChange={(e) =>
                            setMissingRole(
                                !e.currentTarget.querySelector("input:checked"),
                            )
                        }
                    >
                        <legend>Vai trò</legend>
                        <div className={s.roles}>
                            {Object.entries(roles)
                                .filter(
                                    ([key]) =>
                                        all ||
                                        ["Staff", "Kitchen", "Bar"].includes(
                                            key,
                                        ),
                                )
                                .map(([key, name]) => (
                                    <label key={key}>
                                        <input
                                            type="checkbox"
                                            name="role"
                                            value={key}
                                            defaultChecked={(
                                                account?.roles ?? ["Staff"]
                                            ).includes(key)}
                                        />
                                        {name}
                                    </label>
                                ))}
                        </div>
                        {missingRole && (
                            <small
                                id="account-role-error"
                                role="alert"
                                className="text-red-700"
                            >
                                Chọn ít nhất một vai trò.
                            </small>
                        )}
                    </fieldset>
                )}
                {action === "deactivate" && (
                    <p>
                        Tài khoản này sẽ mất quyền đăng nhập khi bạn xác nhận.
                    </p>
                )}
                {error && <p role="alert">{error}</p>}
                <div className={s.editorActions}>
                    <button type="submit">
                        {busy ? "Đang lưu…" : "Xác nhận"}
                    </button>
                    <button type="button" onClick={onClose}>
                        Hủy
                    </button>
                </div>
            </fieldset>
        </form>
    );
}
export default function Staff() {
    const { user } = useAuth();
    const { can } = usePermissions();
    const [editor, setEditor] = useState<Editor | null>(null),
        [notice, setNotice] = useState(""),
        [search, setSearch] = useState(""),
        [filter, setFilter] = useState(""),
        [offset, setOffset] = useState(0);
    const result = useRead<components["schemas"]["AccountPage"]>(
        root +
            "?" +
            new URLSearchParams({
                offset: String(offset),
                limit: "20",
                search: filter,
            }),
    );
    const data = result.data,
        all = can("identity.accounts.manage");
    function open(next: Editor) {
        setNotice("");
        setEditor(next);
    }
    return (
        <div className={s.page}>
            <header>
                <h1>{all ? "Quản lý tài khoản" : "Tài khoản nhân viên"}</h1>
                <Link href="/more">Về mục Thêm</Link>
            </header>
            {notice && <p role="status">{notice}</p>}
            {editor ? (
                <AccountForm
                    key={(editor.account?.id ?? "new") + editor.action}
                    editor={editor}
                    all={all}
                    onClose={() => setEditor(null)}
                    onSaved={() => {
                        setNotice("Đã lưu thay đổi tài khoản.");
                        setEditor(null);
                        if (editor.action === "create") {
                            setOffset(0);
                            setFilter("");
                            setSearch("");
                        }
                        result.reload();
                    }}
                />
            ) : (
                <section className={s.card}>
                    <div className={s.accountToolbar}>
                        <form
                            className={s.accountSearch}
                            onSubmit={(e) => {
                                e.preventDefault();
                                setOffset(0);
                                setFilter(search.trim());
                            }}
                        >
                            <label>
                                Tìm tài khoản
                                <input
                                    type="search"
                                    placeholder="Tên hoặc email"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                />
                            </label>
                            <button type="submit">Tìm</button>
                        </form>
                        <button
                            className={s.primary}
                            onClick={() => open({ action: "create" })}
                        >
                            <Plus size={18} aria-hidden="true" />
                            Tạo tài khoản
                        </button>
                    </div>
                    <ReadState {...result} />
                    {data && (
                        <>
                            <h2>Danh sách tài khoản ({data.total})</h2>
                            {!data.items.length && (
                                <p>Không có tài khoản phù hợp.</p>
                            )}
                            <ul className={s.list}>
                                {data.items.map((a) => (
                                    <li className={s.row} key={a.id}>
                                        <div>
                                            <strong>{a.userName}</strong>
                                            <small>
                                                {a.email} ·{" "}
                                                {a.roles
                                                    .map((r) => roles[r] ?? r)
                                                    .join(", ")}
                                            </small>
                                            <span>
                                                {!a.active
                                                    ? "Đã khóa"
                                                    : a.lockedOut
                                                      ? "Tạm khóa đăng nhập"
                                                      : "Đang hoạt động"}
                                            </span>
                                        </div>
                                        {a.id !== user?.id && (
                                            <div className={s.actions}>
                                                {(
                                                    [
                                                        "roles",
                                                        a.active
                                                            ? "deactivate"
                                                            : "activate",
                                                        "reset-password",
                                                    ] as Action[]
                                                ).map((action) => (
                                                    <button
                                                        key={action}
                                                        onClick={() =>
                                                            open({
                                                                action,
                                                                account: a,
                                                            })
                                                        }
                                                    >
                                                        {labels[action]}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </li>
                                ))}
                            </ul>
                            {(offset > 0 ||
                                offset + 20 < Number(data.total)) && (
                                <div className={s.actions}>
                                    <button
                                        disabled={!offset}
                                        onClick={() =>
                                            setOffset((n) =>
                                                Math.max(0, n - 20),
                                            )
                                        }
                                    >
                                        Trang trước
                                    </button>
                                    <button
                                        disabled={
                                            offset + 20 >= Number(data.total)
                                        }
                                        onClick={() => setOffset((n) => n + 20)}
                                    >
                                        Trang sau
                                    </button>
                                </div>
                            )}
                        </>
                    )}
                </section>
            )}
        </div>
    );
}
