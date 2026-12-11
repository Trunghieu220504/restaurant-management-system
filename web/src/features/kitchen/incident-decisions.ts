export const incidentDecisions = [
    { code: "LAM_LAI", label: "Làm lại món" },
    { code: "HUY_VAN_THU", label: "Hủy món, giữ nguyên tiền phải thu" },
    { code: "HUY_GIAM_NGHIA_VU", label: "Hủy món, giảm tiền phải thu" },
    { code: "reject", label: "Từ chối báo cáo" },
] as const;

export type IncidentDecision = (typeof incidentDecisions)[number]["code"];
