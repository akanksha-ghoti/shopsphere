import axios from "axios";
import { useEffect, useState, type FormEvent } from "react";
import {
  getAdminOrders,
  updateAdminOrderStatus,
  type AdminOrder,
  type AdminOrderStatus,
  type AdminOrderStatusUpdate,
  type AdminOrderListResult,
} from "../../api/adminOrders";
import AdminOrderDetails from "../../components/admin/AdminOrderDetails";
import StoreHeader from "../../components/StoreHeader";
import {
  makeAdminOrderListParams,
  validateAdminOrderFilters,
  type AdminOrderFilters,
} from "../../utils/adminOrderFilters";

const PAGE_SIZE = 10;

const emptyFilters: AdminOrderFilters = {
  status: "",
  startDate: "",
  endDate: "",
  orderNumber: "",
};

const priceFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
});

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data;
    const messages = Array.isArray(data?.errors)
      ? data.errors
          .map((item: { message?: unknown }) => item.message)
          .filter((message: unknown): message is string => typeof message === "string")
      : [];
    if (messages.length > 0) return messages.join(" ");
    if (typeof data?.message === "string") return data.message;
    if (!error.response) {
      return "Could not connect to the server. Check your connection and try again.";
    }
    if (error.response.status === 401 || error.response.status === 403) {
      return "Your administrator session is no longer authorized. Sign in again.";
    }
  }
  return "The request failed. Please try again.";
}

function orderCount(order: AdminOrder): number {
  return order.items.reduce((count, item) => count + item.quantity, 0);
}

function statusStyle(status: AdminOrderStatus): string {
  if (status === "delivered") return "bg-emerald-100 text-emerald-800";
  if (status === "cancelled") return "bg-rose-100 text-rose-800";
  if (status === "shipped") return "bg-blue-100 text-blue-800";
  return "bg-amber-100 text-amber-800";
}

export default function AdminOrders() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<AdminOrderFilters>(emptyFilters);
  const [draftFilters, setDraftFilters] =
    useState<AdminOrderFilters>(emptyFilters);
  const [filterError, setFilterError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [resultState, setResultState] = useState<{
    key: string;
    loaded: boolean;
    result: AdminOrderListResult | null;
    error: string;
  }>({ key: "", loaded: false, result: null, error: "" });
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState("");
  const [notice, setNotice] = useState("");

  const requestKey = `${page}:${reloadKey}:${JSON.stringify(filters)}`;
  const result = resultState.key === requestKey ? resultState.result : null;
  const loading = resultState.key !== requestKey || !resultState.loaded;
  const loadError =
    resultState.key === requestKey ? resultState.error : "";

  useEffect(() => {
    const controller = new AbortController();
    const key = `${page}:${reloadKey}:${JSON.stringify(filters)}`;

    async function loadOrders() {
      try {
        const orders = await getAdminOrders(
          makeAdminOrderListParams(page, PAGE_SIZE, filters),
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (page > Math.max(orders.pagination.totalPages, 1)) {
          setPage(Math.max(orders.pagination.totalPages, 1));
          return;
        }
        setResultState({ key, loaded: true, result: orders, error: "" });
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setResultState({
            key,
            loaded: true,
            result: null,
            error: getErrorMessage(requestError),
          });
        }
      }
    }

    void loadOrders();
    return () => controller.abort();
  }, [filters, page, reloadKey]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationError = validateAdminOrderFilters(draftFilters);
    setFilterError(validationError ?? "");
    if (validationError) {
      return;
    }
    setFilters({
      ...draftFilters,
      orderNumber: draftFilters.orderNumber.trim().toUpperCase(),
    });
    setPage(1);
  }

  function clearFilters() {
    setDraftFilters(emptyFilters);
    setFilterError("");
    setFilters(emptyFilters);
    setPage(1);
  }

  async function handleStatusUpdate(
    status: AdminOrderStatus,
    shipment?: Pick<AdminOrderStatusUpdate, "courierName" | "trackingNumber">,
  ): Promise<boolean> {
    if (!selectedOrder) return false;
    setUpdating(true);
    setUpdateError("");
    setNotice("");
    try {
      const update: AdminOrderStatusUpdate = { status, ...shipment };
      const updated = await updateAdminOrderStatus(selectedOrder._id, update);
      setSelectedOrder((current) =>
        current
          ? {
              ...current,
              status: updated.status,
              shipmentDetails: updated.shipmentDetails,
            }
          : current,
      );
      setNotice(`${updated.orderNumber} status updated to ${updated.status}.`);
      setReloadKey((key) => key + 1);
      return true;
    } catch (requestError) {
      setUpdateError(getErrorMessage(requestError));
      return false;
    } finally {
      setUpdating(false);
    }
  }

  const orders = result?.orders ?? [];
  const pagination = result?.pagination ?? null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <StoreHeader />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <section className="mb-7">
          <p className="mb-2 text-sm font-bold uppercase tracking-[0.16em] text-indigo-600">
            Administration
          </p>
          <h1 className="m-0 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
            Orders
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Review customer orders, shipment details, and fulfillment status.
          </p>
        </section>

        <form
          onSubmit={applyFilters}
          aria-label="Admin order filters"
          className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm font-semibold text-slate-700">
              Status
              <select
                value={draftFilters.status}
                onChange={(event) =>
                  setDraftFilters((current) => ({
                    ...current,
                    status: event.target.value as AdminOrderStatus | "",
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
              >
                <option value="">All statuses</option>
                <option value="pending">Pending</option>
                <option value="placed">Placed</option>
                <option value="confirmed">Confirmed</option>
                <option value="shipped">Shipped</option>
                <option value="delivered">Delivered</option>
                <option value="cancelling">Cancelling</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-700">
              Start date
              <input
                type="date"
                value={draftFilters.startDate}
                max={draftFilters.endDate || undefined}
                onChange={(event) =>
                  setDraftFilters((current) => ({
                    ...current,
                    startDate: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
              />
            </label>
            <label className="text-sm font-semibold text-slate-700">
              End date
              <input
                type="date"
                value={draftFilters.endDate}
                min={draftFilters.startDate || undefined}
                onChange={(event) =>
                  setDraftFilters((current) => ({
                    ...current,
                    endDate: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
              />
            </label>
            <label className="text-sm font-semibold text-slate-700">
              Order number
              <input
                value={draftFilters.orderNumber}
                onChange={(event) =>
                  setDraftFilters((current) => ({
                    ...current,
                    orderNumber: event.target.value,
                  }))
                }
                placeholder="SS-20261220-A1B2C3D4E5"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
              />
            </label>
          </div>
          {filterError && (
            <p className="mt-3 text-sm text-rose-700" role="alert">
              {filterError}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Apply filters
            </button>
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
            >
              Clear filters
            </button>
          </div>
        </form>

        {notice && (
          <p
            className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
            role="status"
          >
            {notice}
          </p>
        )}

        <section
          aria-label="Admin order list"
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
        >
          {loadError ? (
            <div className="px-6 py-12 text-center" role="alert">
              <h2 className="text-lg font-bold text-slate-900">
                Orders could not be loaded
              </h2>
              <p className="mt-2 text-sm text-slate-600">{loadError}</p>
              <button
                type="button"
                onClick={() => setReloadKey((key) => key + 1)}
                className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Retry
              </button>
            </div>
          ) : loading ? (
            <div
              className="px-6 py-14 text-center text-sm text-slate-600"
              role="status"
              aria-label="Loading orders"
            >
              Loading orders...
            </div>
          ) : orders.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <h2 className="text-lg font-bold text-slate-900">
                No orders found
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Try changing or clearing the filters.
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th scope="col" className="px-5 py-4">
                        Order
                      </th>
                      <th scope="col" className="px-5 py-4">
                        Customer
                      </th>
                      <th scope="col" className="px-5 py-4">
                        Date
                      </th>
                      <th scope="col" className="px-5 py-4">
                        Items
                      </th>
                      <th scope="col" className="px-5 py-4">
                        Total
                      </th>
                      <th scope="col" className="px-5 py-4">
                        Status
                      </th>
                      <th scope="col" className="px-5 py-4 text-right">
                        Details
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {orders.map((order) => (
                      <tr key={order._id} className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-5 py-4 font-semibold text-slate-900">
                          {order.orderNumber}
                        </td>
                        <td className="px-5 py-4">
                          <p className="font-medium text-slate-800">
                            {order.customer?.name ?? "Unknown customer"}
                          </p>
                          <p className="max-w-52 break-all text-xs text-slate-500">
                            {order.customer?.email ?? "—"}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                          {dateFormatter.format(new Date(order.createdAt))}
                        </td>
                        <td className="px-5 py-4">{orderCount(order)}</td>
                        <td className="whitespace-nowrap px-5 py-4 font-semibold">
                          {priceFormatter.format(order.totalAmount)}
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusStyle(order.status)}`}
                          >
                            {order.status}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrder(order);
                              setUpdateError("");
                            }}
                            aria-label={`View details for ${order.orderNumber}`}
                            className="rounded-md border border-indigo-200 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                          >
                            View details
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {pagination && pagination.totalPages > 1 && (
                <nav
                  aria-label="Admin order pagination"
                  className="flex flex-wrap items-center justify-center gap-4 border-t border-slate-200 px-4 py-4"
                >
                  <button
                    type="button"
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    disabled={page <= 1}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="text-sm text-slate-600" aria-live="polite">
                    Page {pagination.page} of {pagination.totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPage((current) =>
                        Math.min(pagination.totalPages, current + 1),
                      )
                    }
                    disabled={page >= pagination.totalPages}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40"
                  >
                    Next
                  </button>
                </nav>
              )}
            </>
          )}
        </section>
      </main>

      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/50 p-4 sm:items-center">
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-order-detail-title"
            className="my-4 w-full max-w-3xl rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <AdminOrderDetails
              order={selectedOrder}
              updating={updating}
              error={updateError}
              onClose={() => {
                if (!updating) setSelectedOrder(null);
              }}
              onStatusUpdate={handleStatusUpdate}
            />
          </aside>
        </div>
      )}
    </div>
  );
}
