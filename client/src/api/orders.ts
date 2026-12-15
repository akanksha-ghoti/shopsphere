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
