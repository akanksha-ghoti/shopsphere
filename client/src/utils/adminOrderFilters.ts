import type {
  AdminOrderListParams,
  AdminOrderStatus,
} from "../api/adminOrders";

export interface AdminOrderFilters {
  status: AdminOrderStatus | "";
  startDate: string;
  endDate: string;
  orderNumber: string;
}

export function validateAdminOrderFilters(
  filters: AdminOrderFilters,
): string | null {
  if (
    filters.startDate &&
    filters.endDate &&
    filters.startDate > filters.endDate
  ) {
    return "End date cannot be earlier than start date.";
  }
  if (
    filters.orderNumber.trim() &&
    !/^SS-\d{8}-[A-F\d]{10}$/i.test(filters.orderNumber.trim())
  ) {
    return "Enter a complete order number (for example SS-20261220-A1B2C3D4E5).";
  }
  return null;
}

export function makeAdminOrderListParams(
  page: number,
  limit: number,
  filters: AdminOrderFilters,
): AdminOrderListParams {
  return {
    page,
    limit,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.startDate ? { startDate: filters.startDate } : {}),
    ...(filters.endDate ? { endDate: filters.endDate } : {}),
    ...(filters.orderNumber.trim()
      ? { orderNumber: filters.orderNumber.trim().toUpperCase() }
      : {}),
  };
}
