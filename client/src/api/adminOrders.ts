import api from "../services/api";
import type { OrderItem, OrderPagination } from "./orders";
import { createAdminOrderApi } from "../utils/adminOrderApi";

export type AdminOrderStatus =
  | "pending"
  | "placed"
  | "confirmed"
  | "shipped"
  | "delivered"
  | "cancelling"
  | "cancelled";

export interface AdminOrder {
  _id: string;
  orderNumber: string;
  customer: {
    name: string;
    email: string;
  } | null;
  items: OrderItem[];
  totalAmount: number;
  status: AdminOrderStatus;
  createdAt: string;
  deliveryAddress: {
    name: string;
    phone: string;
    street: string;
    addressLine2: string | null;
    city: string;
    state: string;
    pincode: string;
  };
  shipmentDetails: {
    courierName: string;
    trackingNumber: string;
  } | null;
}

export interface AdminOrderListParams {
  page: number;
  limit: number;
  status?: AdminOrderStatus;
  startDate?: string;
  endDate?: string;
  orderNumber?: string;
}

export interface AdminOrderListResult {
  orders: AdminOrder[];
  pagination: OrderPagination;
}

export interface AdminOrderStatusUpdate {
  status: AdminOrderStatus;
  courierName?: string;
  trackingNumber?: string;
}

export interface AdminOrderStatusUpdateResult {
  orderId: string;
  orderNumber: string;
  status: AdminOrderStatus;
  shipmentDetails: AdminOrder["shipmentDetails"];
  statusHistory: {
    previousStatus: AdminOrderStatus;
    newStatus: AdminOrderStatus;
    changedAt: string;
    changedBy: string;
  }[];
}

const adminOrderApi = createAdminOrderApi(api);

export const getAdminOrders = adminOrderApi.getOrders;
export const updateAdminOrderStatus = adminOrderApi.updateStatus;
