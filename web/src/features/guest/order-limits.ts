export const maxGuestBatchPortions = 30;
export const maxGuestItemPortions = 10;

export const guestBatchLimitMessage = `Mỗi đợt gọi món tối đa ${maxGuestBatchPortions} phần.`;
export const guestItemLimitMessage = `Mỗi món tối đa ${maxGuestItemPortions} phần, tính gộp các biến thể.`;

export function guestPortionCounts(
    lines: readonly { menuItemId: string; quantity: number }[],
) {
    const byItem = new Map<string, number>();
    for (const { menuItemId, quantity } of lines)
        byItem.set(menuItemId, (byItem.get(menuItemId) ?? 0) + quantity);
    return byItem;
}
