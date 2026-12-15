import { Link, useLocation } from "react-router-dom";
import StoreHeader from "../components/StoreHeader";
import type { PaymentOutcome } from "../hooks/paymentFlow";
import type { Address } from "../api/addresses";
import type { CheckoutSession } from "../api/checkout";
import type { CreatedPayment } from "../api/payment";

type PaymentResultState =
  | (PaymentOutcome & {
      payment?: CreatedPayment;
      checkoutSession?: CheckoutSession | null;
      selectedAddress?: Address | null;
    })
  | null;

export default function PaymentResult() {
  const location = useLocation();
  const result = location.state as PaymentResultState;
  const routeStatus = location.pathname.split("/").at(-1);
  const status =
    routeStatus === "success" || routeStatus === "failure"
      ? routeStatus
      : "cancelled";
  const isSuccess = status === "success" && result?.status === "success";
  const isCancelled = status === "cancelled";
  const heading = isSuccess
    ? "Payment successful"
    : isCancelled
      ? "Payment cancelled"
      : "Payment not completed";
  const message = isSuccess
    ? "Your payment was verified successfully. Thank you for your order."
    : isCancelled
      ? "You closed the payment window. No payment confirmation was received."
      : result?.status === "failed"
        ? result.message
        : "We could not confirm this payment. If you were charged, contact support with your payment reference.";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <StoreHeader />
      <main className="mx-auto max-w-xl px-4 py-12 sm:px-6 sm:py-16">
        <section
          className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-10"
          aria-labelledby="payment-result-title"
        >
          <span className="inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-amber-900">
            Test Mode
          </span>
          <div
            aria-hidden="true"
            className={`mx-auto mt-6 flex h-14 w-14 items-center justify-center rounded-full text-2xl font-bold ${
              isSuccess
                ? "bg-emerald-100 text-emerald-700"
                : isCancelled
                  ? "bg-amber-100 text-amber-800"
                  : "bg-rose-100 text-rose-700"
            }`}
          >
            {isSuccess ? "✓" : isCancelled ? "×" : "!"}
          </div>
          <h1
            id="payment-result-title"
            className="mt-5 text-2xl font-extrabold text-slate-950"
          >
            {heading}
          </h1>
          <p
            className="mt-3 text-slate-600"
            role={isSuccess ? "status" : "alert"}
          >
            {message}
          </p>
          {isSuccess && result?.paymentId && (
            <p className="mt-3 text-sm text-slate-500">
              Payment reference:{" "}
              <span className="font-mono">{result.paymentId}</span>
            </p>
          )}
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            {isSuccess ? (
              <Link
                to={
                  result?.orderId
                    ? `/orders/${encodeURIComponent(result.orderId)}`
                    : "/products"
                }
                className="rounded-lg bg-indigo-600 px-5 py-3 font-semibold text-white hover:bg-indigo-700"
              >
                {result?.orderId
                  ? "View order confirmation"
                  : "Continue shopping"}
              </Link>
            ) : (
              <Link
                to="/checkout"
                state={{
                  payment: result?.payment,
                  checkoutSession: result?.checkoutSession,
                  selectedAddress: result?.selectedAddress,
                }}
                className="rounded-lg bg-indigo-600 px-5 py-3 font-semibold text-white hover:bg-indigo-700"
              >
                Return to checkout
              </Link>
            )}
            <Link
              to="/cart"
              className="rounded-lg border border-slate-300 px-5 py-3 font-semibold text-slate-700 hover:bg-slate-50"
            >
              View cart
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
