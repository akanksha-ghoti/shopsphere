import type { AdminOrderStatus } from "../api/adminOrders";

const adminOrderTransitions: Partial<
  Record<AdminOrderStatus, AdminOrderStatus[]>
> = {
  placed: ["confirmed"],
  confirmed: ["shipped"],
  shipped: ["delivered"],
};

export function getAdminOrderNextStatuses(
  status: AdminOrderStatus,
): AdminOrderStatus[] {
  return adminOrderTransitions[status] ?? [];
}

export function validateShipmentDetails(
  courierName: string,
  trackingNumber: string,
): string | null {
  if (!courierName.trim() || !trackingNumber.trim()) {
    return "Enter both a courier name and tracking number.";
  }
  if (courierName.trim().length > 120 || trackingNumber.trim().length > 120) {
    return "Courier and tracking details must be 120 characters or fewer.";
  }
  return null;
}
