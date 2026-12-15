import api from "../services/api";

export interface CreatedPayment {
  paymentId: string;
  provider: "razorpay";
  providerReference: string;
  keyId: string;
  amount: number;
  currency: "INR";
  status: "pending";
}

export interface RazorpayPaymentResult {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export async function createPayment(
  checkoutSessionId: string,
): Promise<CreatedPayment> {
  const response = await api.post<ApiResponse<CreatedPayment>>(
    "/payments/create",
    { checkoutSessionId },
  );
  return response.data.data;
}

export async function verifyPayment(
  result: RazorpayPaymentResult,
): Promise<{ paymentId: string; orderId: string; status: "success" }> {
  const response = await api.post<
    ApiResponse<{ paymentId: string; orderId: string; status: "success" }>
  >("/payments/verify", result);
  return response.data.data;
}
