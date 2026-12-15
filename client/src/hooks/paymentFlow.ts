import type { CreatedPayment, RazorpayPaymentResult } from "../api/payment";
import type { Address } from "../api/addresses";
import type { CheckoutSession } from "../api/checkout";

export type PaymentOutcome =
  | { status: "success"; paymentId?: string; orderId?: string }
  | { status: "failed"; message: string }
  | { status: "cancelled" };

export interface PaymentCustomer {
  name?: string;
  email?: string;
}

export interface PaymentReturnContext {
  checkoutSession: CheckoutSession | null;
  selectedAddress: Address | null;
}

interface PaymentFlowDependencies {
  createPayment: (checkoutSessionId: string) => Promise<CreatedPayment>;
  verifyPayment: (
    result: RazorpayPaymentResult,
  ) => Promise<{ paymentId: string; orderId: string }>;
  openCheckout: (
    payment: CreatedPayment,
    customer: PaymentCustomer,
    handlers: {
      onSuccess: (result: RazorpayPaymentResult) => void;
      onFailure: (message: string) => void;
      onCancelled: () => void;
    },
  ) => void;
  onLoadingChange: (loading: boolean) => void;
  onOutcome: (
    outcome: PaymentOutcome,
    payment: CreatedPayment,
    context: PaymentReturnContext | undefined,
  ) => void;
  onError: (message: string) => void;
}

function providerFailureMessage(message?: string) {
  return (
    message?.trim() || "The payment could not be completed. Please try again."
  );
}

export function getPaymentOutcomePath(outcome: PaymentOutcome) {
  if (outcome.status === "success" && outcome.orderId) {
    return `/orders/${encodeURIComponent(outcome.orderId)}`;
  }
  if (outcome.status === "failed") return "/payment/failure";
  if (outcome.status === "cancelled") return "/payment/cancelled";
  return "/payment/success";
}

export function getPaymentErrorMessage(error: unknown) {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = error.response;
    if (
      typeof response === "object" &&
      response !== null &&
      "data" in response &&
      typeof response.data === "object" &&
      response.data !== null &&
      "message" in response.data &&
      typeof response.data.message === "string"
    ) {
      return response.data.message;
    }
  }
  return error instanceof Error
    ? error.message
    : "Payment could not be started. Please try again.";
}

export function createPaymentFlow(dependencies: PaymentFlowDependencies) {
  let loading = false;

  return {
    get isLoading() {
      return loading;
    },

    async start(
      checkoutSessionId: string,
      customer: PaymentCustomer = {},
      existingPayment?: CreatedPayment,
      context?: PaymentReturnContext,
    ) {
      if (loading) return;
      loading = true;
      dependencies.onLoadingChange(true);

      try {
        const payment =
          existingPayment ||
          (await dependencies.createPayment(checkoutSessionId));
        const outcome = await new Promise<PaymentOutcome>((resolve) => {
          let settled = false;
          const finish = (result: PaymentOutcome) => {
            if (settled) return;
            settled = true;
            resolve(result);
          };

          dependencies.openCheckout(payment, customer, {
            onSuccess: (result) => {
              void dependencies
                .verifyPayment(result)
                .then((verified) =>
                  finish({
                    status: "success",
                    paymentId: verified.paymentId,
                    orderId: verified.orderId,
                  }),
                )
                .catch((error: unknown) =>
                  finish({
                    status: "failed",
                    message: getPaymentErrorMessage(error),
                  }),
                );
            },
            onFailure: (message) =>
              finish({
                status: "failed",
                message: providerFailureMessage(message),
              }),
            onCancelled: () => finish({ status: "cancelled" }),
          });
        });

        dependencies.onOutcome(outcome, payment, context);
        return outcome;
      } catch (error) {
        dependencies.onError(getPaymentErrorMessage(error));
        return undefined;
      } finally {
        loading = false;
        dependencies.onLoadingChange(false);
      }
    },
  };
}
