import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  createPayment,
  verifyPayment,
  type CreatedPayment,
  type RazorpayPaymentResult,
} from "../api/payment";
import {
  createPaymentFlow,
  type PaymentCustomer,
  type PaymentOutcome,
  type PaymentReturnContext,
} from "./paymentFlow";

const RAZORPAY_CHECKOUT_SCRIPT =
  "https://checkout.razorpay.com/v1/checkout.js";

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: PaymentCustomer;
  theme: { color: string };
  handler: (result: RazorpayPaymentResult) => void;
  modal: { ondismiss: () => void };
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: "payment.failed", callback: (response: unknown) => void) => void;
}

type RazorpayCheckoutConstructor = new (
  options: RazorpayCheckoutOptions,
) => RazorpayCheckoutInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayCheckoutConstructor;
  }
}

let checkoutScriptPromise: Promise<void> | null = null;

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (checkoutScriptPromise) return checkoutScriptPromise;

  checkoutScriptPromise = new Promise<void>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_CHECKOUT_SCRIPT}"]`,
    );
    const script =
      existingScript || document.createElement("script");
    script.src = RAZORPAY_CHECKOUT_SCRIPT;
    script.async = true;

    script.addEventListener(
      "load",
      () => {
        if (window.Razorpay) {
          resolve();
        } else {
          checkoutScriptPromise = null;
          reject(new Error("Razorpay Checkout could not be initialized."));
        }
      },
      { once: true },
    );
    script.addEventListener(
      "error",
      () => {
        checkoutScriptPromise = null;
        reject(new Error("Could not load Razorpay Checkout. Please try again."));
      },
      { once: true },
    );

    if (!existingScript) {
      document.body.appendChild(script);
    }
  });

  return checkoutScriptPromise;
}

function openRazorpayCheckout(
  payment: CreatedPayment,
  customer: PaymentCustomer,
  handlers: {
    onSuccess: (result: RazorpayPaymentResult) => void;
    onFailure: (message: string) => void;
    onCancelled: () => void;
  },
) {
  void loadRazorpayCheckout().then(
    () => {
      if (!window.Razorpay) {
        handlers.onFailure("Razorpay Checkout could not be initialized.");
        return;
      }

      try {
        const checkout = new window.Razorpay({
          key: payment.keyId,
          amount: payment.amount,
          currency: payment.currency,
          name: "ShopSphere",
          description: "Test Mode checkout",
          order_id: payment.providerReference,
          prefill: customer,
          theme: { color: "#4f46e5" },
          handler: handlers.onSuccess,
          modal: { ondismiss: handlers.onCancelled },
        });

        checkout.on("payment.failed", (response) => {
          const failure = response as {
            error?: { description?: string };
          };
          handlers.onFailure(failure.error?.description || "");
        });
        checkout.open();
      } catch (error) {
        handlers.onFailure(
          error instanceof Error
            ? error.message
            : "Razorpay Checkout could not be started.",
        );
      }
    },
    (error: unknown) => {
      handlers.onFailure(
        error instanceof Error
          ? error.message
          : "Could not load Razorpay Checkout. Please try again.",
      );
    },
  );
}

export function usePayment(returnContext: PaymentReturnContext) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const flow = useMemo(
    () =>
      createPaymentFlow({
        createPayment,
        verifyPayment,
        openCheckout: openRazorpayCheckout,
        onLoadingChange: setLoading,
        onError: setError,
        onOutcome: (
          outcome: PaymentOutcome,
          payment: CreatedPayment,
          context: PaymentReturnContext | undefined,
        ) => {
          const path =
            outcome.status === "success"
              ? "/payment/success"
              : outcome.status === "failed"
                ? "/payment/failure"
                : "/payment/cancelled";
          navigate(path, {
            state: {
              ...outcome,
              payment,
              ...context,
            },
            replace: true,
          });
        },
      }),
    [navigate],
  );

  const startPayment = useCallback(
    async (
      checkoutSessionId: string,
      customer: PaymentCustomer = {},
      existingPayment?: CreatedPayment,
      context: PaymentReturnContext = returnContext,
    ) => {
      setError("");
      await flow.start(checkoutSessionId, customer, existingPayment, context);
    },
    [flow, returnContext],
  );

  return { startPayment, loading, error };
}
