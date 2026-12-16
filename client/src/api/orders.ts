import api from "../services/api";

export interface OrderItem {
  product: string;
  name: string;
  price: number;
  sku: string | null;
  variant: {
    id: string;
    size: string | null;
    color: string | null;
    sku: string | null;
  } | null;
  quantity: number;
}

export interface OrderDetail {
  orderNumber: string;
  items: OrderItem[];
  deliveryAddress: {
    name: string;
    phone: string;
    street: string;
    addressLine2: string | null;
    city: string;
    state: string;
    pincode: string;
  };
  totalAmount: number;
  status: string;
  createdAt: string;
}

export interface OrderHistoryItem extends OrderDetail {
  _id: string;
}

export interface OrderPagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface OrderHistoryResult {
  orders: OrderHistoryItem[];
  pagination: OrderPagination;
}

export interface OrderHistoryParams {
  page: number;
  limit: number;
  status?: string;
}

export interface CancellationResult {
  orderId: string;
  orderNumber: string;
  status: string;
}

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export async function getOrder(orderId: string): Promise<OrderDetail> {
  const response = await api.get<ApiResponse<OrderDetail>>(
    `/orders/${orderId}`,
  );
  return response.data.data;
}

export async function getOrderHistory(
  params: OrderHistoryParams,
  signal?: AbortSignal,
): Promise<OrderHistoryResult> {
  const response = await api.get<ApiResponse<OrderHistoryResult>>("/orders", {
    params,
    signal,
  });
  return response.data.data;
}

export async function cancelOrder(
  orderId: string,
): Promise<CancellationResult> {
  const response = await api.post<ApiResponse<CancellationResult>>(
    `/orders/${encodeURIComponent(orderId)}/cancel`,
  );
  return response.data.data;
}
