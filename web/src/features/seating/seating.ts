type CatalogEntry = {
    id: string;
    code: string;
    name: string;
    version?: string;
};

export type SeatingArea = CatalogEntry;

export type SeatingSession = {
    id: string;
    openedAt: string;
    version?: string;
};

export type SeatingTable = CatalogEntry & {
    areaId: string;
    session: SeatingSession | null;
    status?: TableStatus;
};

export type TableStatus = "unused" | "free" | "occupied";
export const tableStatusLabels: Record<TableStatus, string> = {
    unused: "Chưa sử dụng",
    free: "Đang trống",
    occupied: "Đang sử dụng",
};

export function tableStatus(
    table: Pick<SeatingTable, "session" | "status">,
): TableStatus {
    if (!table.session) return "unused";
    return table.status === "occupied" ? "occupied" : "free";
}

export function readTableStatus(status: string, session: unknown): TableStatus {
    if (!session && status === "CHUA_SU_DUNG") return "unused";
    if (session && status === "TRONG") return "free";
    if (session && status === "DANG_DUNG") return "occupied";
    throw new SeatingFailure("invalidResponse");
}

export function tableElementId(id: string) {
    return `seating-table-${id}`;
}

export function tableLink(id: string | number) {
    return `/tables?tableId=${encodeURIComponent(id)}#${encodeURIComponent(tableElementId(String(id)))}`;
}

export type SeatingBoard = {
    areas: readonly SeatingArea[];
    tables: readonly SeatingTable[];
};

type CatalogInput = { code: string; name: string };
type EntityRef = { id: string; version?: string };

export type SeatingChange =
    | { kind: "saveArea"; input: CatalogInput; existing?: EntityRef }
    | {
          kind: "saveTable";
          input: CatalogInput & { areaId: string };
          existing?: EntityRef;
      }
    | { kind: "archiveArea" | "archiveTable"; existing: EntityRef }
    | { kind: "openSession"; tableId: string }
    | { kind: "closeSession"; session: EntityRef }
    | {
          kind: "transferSession";
          session: EntityRef;
          targetTableId: string;
          reason: string;
      };

// Shared by the authenticated API and the development preview.
export interface SeatingGateway {
    load(signal: AbortSignal): Promise<SeatingBoard>;
    apply(change: SeatingChange, key: string): Promise<void>;
}

// The gateway maps backend problem codes to these UI reasons.
const messages = {
    invalidResponse: "Dữ liệu bàn trả về không hợp lệ.",
    signedOut: "Phiên đăng nhập đã hết hạn.",
    forbidden: "Tài khoản chưa có quyền thực hiện thao tác này.",
    openOrders: "Cần đóng các order của bàn trước khi đóng phiên.",
    dayClosed: "Cần mở ngày bán trước khi thao tác phiên bàn.",
    unavailable: "Không thể kết nối dịch vụ bàn. Vui lòng tải lại.",
    duplicateCode: "Mã đã được sử dụng. Vui lòng nhập mã khác.",
    invalidInput: "Kiểm tra lại các trường bắt buộc và độ dài nội dung.",
    areaHasTables:
        "Hãy chuyển hoặc xóa các bàn đang hoạt động trong khu vực trước.",
    tableOccupied:
        "Bàn đã có phiên. Hãy chọn bàn chưa sử dụng hoặc tải lại sơ đồ.",
    stale: "Dữ liệu đã thay đổi. Hãy đóng biểu mẫu và tải lại sơ đồ.",
} as const;

export class SeatingFailure extends Error {
    constructor(readonly reason: keyof typeof messages) {
        super(messages[reason]);
    }
}

export function describeSeatingFailure(error: unknown) {
    return error instanceof SeatingFailure
        ? error.message
        : "Không thể xử lý yêu cầu. Vui lòng thử lại.";
}
