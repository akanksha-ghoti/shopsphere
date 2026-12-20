import type { AxiosInstance } from "axios";
import type {
  AdminOrderListParams,
  AdminOrderStatusUpdate,
  AdminOrderStatusUpdateResult,
  AdminOrderListResult,
} from "../api/adminOrders";

type AdminOrderHttpClient = Pick<AxiosInstance, "get" | "patch">;

export function createAdminOrderApi(client: AdminOrderHttpClient) {
  return {
    async getOrders(params: AdminOrderListParams, signal?: AbortSignal) {
      const response = await client.get<{ data: AdminOrderListResult }>(
        "/admin/orders",
        { params, signal },
      );
      return response.data.data;
    },

    async updateStatus(
      orderId: string,
      update: AdminOrderStatusUpdate,
    ): Promise<AdminOrderStatusUpdateResult> {
      const response = await client.patch<{
        data: AdminOrderStatusUpdateResult;
      }>(`/admin/orders/${encodeURIComponent(orderId)}/status`, update);
      return response.data.data;
    },
  };
}
