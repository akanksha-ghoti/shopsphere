import axios from "axios";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  cancelOrder,
  getOrder,
  getOrderHistory,
  type OrderDetail,
  type OrderHistoryItem,
  type OrderPagination,
} from "../api/orders";
import StoreHeader from "../components/StoreHeader";
import { useAuth } from "../context/AuthContext";
import { isCancellableOrder } from "../utils/myOrders";

const PAGE_SIZE = 10;

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const statusStyles: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800",
  placed: "bg-indigo-100 text-indigo-800",
  confirmed: "bg-blue-100 text-blue-800",
  shipped: "bg-violet-100 text-violet-800",
  delivered: "bg-emerald-100 text-emerald-800",
  cancelled: "bg-slate-200 text-slate-700",
};

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    return (
      error.response?.data?.message ||
      "We could not load your orders. Please try again."
    );
  }
  return error instanceof Error
    ? error.message
    : "We could not load your orders. Please try again.";
}

function StatusBadge({ status }: { status: string }) {
  const style =
    statusStyles[status.toLowerCase()] || "bg-slate-100 text-slate-700";
  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-bold capitalize ${style}`}
    >
      {status}
    </span>
  );
}

function OrderDetailPanel({
  order,
  loading,
  error,
  cancelling,
  cancelError,
  cancelNotice,
  onCancel,
  onClose,
  onRetry,
}: {
  order: OrderDetail | null;
  loading: boolean;
  error: string;
  cancelling: boolean;
  cancelError: string;
  cancelNotice: string;
  onCancel: () => void;
  onClose: () => void;
  onRetry: () => void;
}) {
  if (loading) {
    return (
      <section
        className="rounded-2xl border border-slate-200 bg-white p-6"
        role="status"
      >
        Loading order details…
      </section>
    );
  }
  if (error) {
    return (
      <section
        className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900"
        role="alert"
      >
        <h2 className="font-bold">Could not load order details</h2>
        <p className="mt-1">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 rounded-lg border border-rose-300 px-4 py-2 text-sm font-bold text-rose-800 hover:bg-rose-100"
        >
          Retry
        </button>
      </section>
    );
  }
  if (!order) return null;

  return (
    <section
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
      aria-label={`Details for order ${order.orderNumber}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-slate-500">Order details</p>
          <h2 className="mt-1 text-xl font-extrabold text-slate-950">
            {order.orderNumber}
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={order.status} />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
        </div>
      </div>

      {cancelNotice && (
        <p
          className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm font-medium text-emerald-800"
          role="status"
        >
          {cancelNotice}
        </p>
      )}
      {cancelError && (
        <p
          className="mt-4 rounded-lg bg-rose-50 p-3 text-sm font-medium text-rose-800"
          role="alert"
        >
          {cancelError}
        </p>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(16rem,0.8fr)]">
        <div>
          <h3 className="font-bold text-slate-950">Products</h3>
          <ul className="mt-3 divide-y divide-slate-100">
            {order.items.map((item, index) => (
              <li
                key={`${item.product}-${item.variant?.id || "default"}-${index}`}
                className="flex flex-wrap justify-between gap-3 py-4 first:pt-0"
              >
                <div>
                  <p className="font-semibold text-slate-900">{item.name}</p>
                  {(item.variant?.size || item.variant?.color) && (
                    <p className="mt-1 text-sm text-slate-600">
                      {[item.variant.size, item.variant.color]
                        .filter(Boolean)
                        .join(" / ")}
                    </p>
                  )}
                  <p className="mt-1 text-sm text-slate-600">
                    {item.quantity} × {money.format(item.price)}
                  </p>
                </div>
                <p className="font-semibold text-slate-900">
                  {money.format(item.quantity * item.price)}
                </p>
              </li>
            ))}
          </ul>
          <div className="flex justify-between border-t border-slate-200 pt-4 font-extrabold text-slate-950">
            <span>Order total</span>
            <span>{money.format(order.totalAmount)}</span>
          </div>
        </div>

        <div>
          <h3 className="font-bold text-slate-950">Delivery address</h3>
          <address className="mt-3 not-italic leading-relaxed text-slate-600">
            <span className="font-semibold text-slate-900">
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
          {isCancellableOrder(order.status) && (
            <button
              type="button"
              onClick={onCancel}
              disabled={cancelling}
              className="mt-6 w-full rounded-lg border border-rose-300 px-4 py-3 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {cancelling ? "Cancelling…" : "Cancel order"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export default function MyOrders() {
  const { user, loading: authLoading } = useAuth();
  const [orders, setOrders] = useState<OrderHistoryItem[]>([]);
  const [pagination, setPagination] = useState<OrderPagination>({
    total: 0,
    page: 1,
    limit: PAGE_SIZE,
    totalPages: 0,
  });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [ordersRefreshKey, setOrdersRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [orderDetail, setOrderDetail] = useState<OrderDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [cancelNotice, setCancelNotice] = useState("");

  useEffect(() => {
    if (authLoading || !user) return;

    let active = true;
    const controller = new AbortController();

    getOrderHistory(
      { page, limit: PAGE_SIZE, status: status || undefined },
      controller.signal,
    )
      .then((result) => {
        if (!active) return;
        setOrders(result.orders);
        setPagination(result.pagination);
      })
      .catch((requestError: unknown) => {
        if (active && !axios.isCancel(requestError)) {
          setError(getErrorMessage(requestError));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [authLoading, user, page, status, ordersRefreshKey]);

  useEffect(() => {
    if (!selectedOrderId) return;

    let active = true;

    getOrder(selectedOrderId)
      .then((result) => {
        if (active) setOrderDetail(result);
      })
      .catch((requestError: unknown) => {
        if (active) setDetailError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedOrderId, detailRefreshKey]);

  async function handleCancelOrder() {
    if (
      !selectedOrderId ||
      !orderDetail ||
      !isCancellableOrder(orderDetail.status) ||
      cancelling
    ) {
      return;
    }
    if (!window.confirm(`Cancel order ${orderDetail.orderNumber}?`)) return;

    setCancelling(true);
    setCancelError("");
    setCancelNotice("");
    try {
      await cancelOrder(selectedOrderId);
      setCancelNotice(
        "Order cancelled. Inventory and order status have been updated.",
      );

      const [detailResult, historyResult] = await Promise.allSettled([
        getOrder(selectedOrderId),
        getOrderHistory({
          page,
          limit: PAGE_SIZE,
          status: status || undefined,
        }),
      ]);

      if (detailResult.status === "fulfilled") {
        setOrderDetail(detailResult.value);
      } else {
        setDetailError(
          `Cancellation succeeded, but order details could not be refreshed: ${getErrorMessage(detailResult.reason)}`,
        );
      }
      if (historyResult.status === "fulfilled") {
        setOrders(historyResult.value.orders);
        setPagination(historyResult.value.pagination);
      } else {
        setError(
          `Cancellation succeeded, but the order list could not be refreshed: ${getErrorMessage(historyResult.reason)}`,
        );
      }
    } catch (requestError) {
      setCancelError(getErrorMessage(requestError));
    } finally {
      setCancelling(false);
    }
  }

  function changeStatus(nextStatus: string) {
    setError("");
    setLoading(true);
    if (nextStatus === status) {
      setOrdersRefreshKey((current) => current + 1);
      return;
    }
    setStatus(nextStatus);
    setPage(1);
  }

  function toggleOrderDetails(orderId: string) {
    if (selectedOrderId === orderId) {
      setSelectedOrderId(null);
      setOrderDetail(null);
      setDetailLoading(false);
      setDetailError("");
      return;
    }

    setOrderDetail(null);
    setDetailLoading(true);
    setDetailError("");
    setCancelError("");
    setCancelNotice("");
    setSelectedOrderId(orderId);
  }

  const hasOrders = pagination.total > 0;
  const previousDisabled = loading || page <= 1;
  const nextDisabled =
    loading || pagination.totalPages === 0 || page >= pagination.totalPages;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <StoreHeader />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-indigo-700">
              Your account
            </p>
            <h1 className="mt-1 text-3xl font-extrabold text-slate-950">
              My Orders
            </h1>
            <p className="mt-2 text-slate-600">
              Review your purchases and delivery details.
            </p>
          </div>
          <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
            Filter by status
            <select
              value={status}
              onChange={(event) => changeStatus(event.target.value)}
              className="min-w-44 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="">All statuses</option>
              <option value="pending">Pending</option>
              <option value="placed">Placed</option>
              <option value="confirmed">Confirmed</option>
              <option value="shipped">Shipped</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
        </header>

        {error && (
          <section
            className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900"
            role="alert"
          >
            <p>{error}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setOrdersRefreshKey((current) => current + 1);
              }}
              className="mt-3 rounded-lg border border-rose-300 px-4 py-2 text-sm font-bold text-rose-800 hover:bg-rose-100"
            >
              Retry
            </button>
          </section>
        )}

        {loading ? (
          <section
            className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600 shadow-sm"
            role="status"
          >
            Loading your orders…
          </section>
        ) : !error && !hasOrders ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-12">
            <h2 className="text-xl font-extrabold text-slate-950">
              {status ? "No matching orders" : "No orders yet"}
            </h2>
            <p className="mt-2 text-slate-600">
              {status
                ? "Try another status filter to find an order."
                : "Your purchases will appear here after you place an order."}
            </p>
            {!status && (
              <Link
                to="/products"
                className="mt-5 inline-flex rounded-lg bg-indigo-600 px-5 py-3 font-semibold text-white hover:bg-indigo-700"
              >
                Browse products
              </Link>
            )}
          </section>
        ) : (
          <>
            <section className="space-y-3" aria-label="Order history">
              {orders.map((order) => (
                <article
                  key={order._id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
                >
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Order number
                      </p>
                      <h2 className="mt-1 break-all text-lg font-extrabold text-slate-950">
                        {order.orderNumber}
                      </h2>
                      <p className="mt-2 text-sm text-slate-600">
                        Placed{" "}
                        {new Intl.DateTimeFormat("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(new Date(order.createdAt))}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-4 sm:justify-end">
                      <div className="space-y-2 sm:text-right">
                        <StatusBadge status={order.status} />
                        <p className="font-extrabold text-slate-950">
                          {money.format(order.totalAmount)}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-expanded={selectedOrderId === order._id}
                        onClick={() => toggleOrderDetails(order._id)}
                        className="rounded-lg border border-indigo-200 px-4 py-2.5 text-sm font-bold text-indigo-700 hover:bg-indigo-50"
                      >
                        {selectedOrderId === order._id
                          ? "Hide details"
                          : "View details"}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </section>

            {hasOrders && (
              <nav
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"
                aria-label="Order history pagination"
              >
                <p className="text-sm text-slate-600">
                  Page {pagination.page} of {Math.max(pagination.totalPages, 1)}{" "}
                  · {pagination.total} orders
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={previousDisabled}
                    onClick={() => {
                      setLoading(true);
                      setPage((current) => Math.max(1, current - 1));
                    }}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={nextDisabled}
                    onClick={() => {
                      setLoading(true);
                      setPage((current) =>
                        Math.min(pagination.totalPages, current + 1),
                      );
                    }}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </nav>
            )}
          </>
        )}

        {selectedOrderId && (
          <OrderDetailPanel
            order={orderDetail}
            loading={detailLoading}
            error={detailError}
            cancelling={cancelling}
            cancelError={cancelError}
            cancelNotice={cancelNotice}
            onCancel={handleCancelOrder}
            onClose={() => toggleOrderDetails(selectedOrderId)}
            onRetry={() => {
              setDetailLoading(true);
              setDetailError("");
              setDetailRefreshKey((current) => current + 1);
            }}
          />
        )}
      </main>
    </div>
  );
}
