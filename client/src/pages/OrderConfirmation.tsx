import axios from "axios";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { OrderDetail } from "../api/orders";
import { getOrder } from "../api/orders";
import StoreHeader from "../components/StoreHeader";

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

export default function OrderConfirmation() {
  const { id = "" } = useParams();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);
    setError("");

    getOrder(id)
      .then((result) => {
        if (active) setOrder(result);
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        if (
          axios.isAxiosError(requestError) &&
          requestError.response?.status === 404
        ) {
          setNotFound(true);
          return;
        }
        setError(
          axios.isAxiosError(requestError)
            ? requestError.response?.data?.message ||
                "We could not load this order. Please try again."
            : requestError instanceof Error
              ? requestError.message
              : "We could not load this order. Please try again.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <StoreHeader />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        {loading ? (
          <section
            className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600 shadow-sm"
            role="status"
          >
            Loading your order…
          </section>
        ) : notFound ? (
          <section
            className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center text-amber-950"
            role="alert"
          >
            <h1 className="text-2xl font-extrabold">Order not found</h1>
            <p className="mt-2">
              This order may not exist or is no longer available.
            </p>
            <Link
              to="/products"
              className="mt-6 inline-flex rounded-lg bg-indigo-600 px-5 py-3 font-semibold text-white hover:bg-indigo-700"
            >
              Continue shopping
            </Link>
          </section>
        ) : error ? (
          <section
            className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center text-rose-950"
            role="alert"
          >
            <h1 className="text-2xl font-extrabold">
              Could not load your order
            </h1>
            <p className="mt-2">{error}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 rounded-lg bg-indigo-600 px-5 py-3 font-semibold text-white hover:bg-indigo-700"
            >
              Try again
            </button>
          </section>
        ) : order ? (
          <div className="space-y-6">
            <section className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8">
              <span className="inline-flex rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                Order confirmed
              </span>
              <h1 className="mt-4 text-2xl font-extrabold text-slate-950 sm:text-3xl">
                Thank you for your order
              </h1>
              <p className="mt-2 text-slate-600">
                Your order number is{" "}
                <span className="font-bold text-slate-950">
                  {order.orderNumber}
                </span>
              </p>
              <p className="mt-2 text-sm capitalize text-slate-600">
                Status: <span className="font-semibold">{order.status}</span>
              </p>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-extrabold text-slate-950">
                Items ordered
              </h2>
              <ul className="mt-4 divide-y divide-slate-100">
                {order.items.map((item, index) => (
                  <li
                    key={`${item.product}-${item.variant?.id || "default"}-${index}`}
                    className="flex flex-wrap justify-between gap-4 py-4 first:pt-0"
                  >
                    <div>
                      <h3 className="font-bold text-slate-900">{item.name}</h3>
                      {(item.variant?.size || item.variant?.color) && (
                        <p className="mt-1 text-sm text-slate-600">
                          {[item.variant.size, item.variant.color]
                            .filter(Boolean)
                            .join(" / ")}
                        </p>
                      )}
                      {item.sku && (
                        <p className="mt-1 text-xs text-slate-500">
                          SKU: {item.sku}
                        </p>
                      )}
                      <p className="mt-1 text-sm text-slate-600">
                        Quantity: {item.quantity} · {money.format(item.price)}{" "}
                        each
                      </p>
                    </div>
                    <p className="font-bold text-slate-900">
                      {money.format(item.price * item.quantity)}
                    </p>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between border-t border-slate-200 pt-4 text-lg">
                <span className="font-bold text-slate-950">Order total</span>
                <span className="font-extrabold text-slate-950">
                  {money.format(order.totalAmount)}
                </span>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-extrabold text-slate-950">
                Delivery address
              </h2>
              <address className="mt-4 not-italic leading-relaxed text-slate-700">
                <span className="font-semibold text-slate-950">
                  {order.deliveryAddress.name}
                </span>
                <br />
                {order.deliveryAddress.phone}
                <br />
                {order.deliveryAddress.street}
                {order.deliveryAddress.addressLine2
                  ? `, ${order.deliveryAddress.addressLine2}`
                  : ""}
                <br />
                {order.deliveryAddress.city}, {order.deliveryAddress.state}{" "}
                {order.deliveryAddress.pincode}
              </address>
            </section>

            <Link
              to="/products"
              className="inline-flex rounded-lg bg-indigo-600 px-5 py-3 font-semibold text-white hover:bg-indigo-700"
            >
              Continue shopping
            </Link>
          </div>
        ) : null}
      </main>
    </div>
  );
}
