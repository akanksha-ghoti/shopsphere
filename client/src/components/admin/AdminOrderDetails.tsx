import { useState, type FormEvent } from "react";
import type { AdminOrder, AdminOrderStatus } from "../../api/adminOrders";
import {
  getAdminOrderNextStatuses,
  validateShipmentDetails,
} from "../../utils/adminOrderStatus";

interface AdminOrderDetailsProps {
  order: AdminOrder;
  updating: boolean;
  error: string;
  onClose: () => void;
  onStatusUpdate: (
    status: AdminOrderStatus,
    shipment?: { courierName: string; trackingNumber: string },
  ) => Promise<boolean>;
}

const priceFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
});

const statusLabels: Partial<Record<AdminOrderStatus, string>> = {
  confirmed: "Confirm order",
  shipped: "Mark as shipped",
  delivered: "Mark delivered",
};

export default function AdminOrderDetails({
  order,
  updating,
  error,
  onClose,
  onStatusUpdate,
}: AdminOrderDetailsProps) {
  const [shipmentFormOpen, setShipmentFormOpen] = useState(false);
  const [courierName, setCourierName] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [shipmentError, setShipmentError] = useState("");
  const nextStatuses = getAdminOrderNextStatuses(order.status);
  const address = order.deliveryAddress;

  async function handleStatusAction(status: AdminOrderStatus) {
    setShipmentError("");
    if (status === "shipped") {
      setShipmentFormOpen(true);
      return;
    }
    await onStatusUpdate(status);
  }

  async function handleShipmentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const courier = courierName.trim();
    const tracking = trackingNumber.trim();
    const validationError = validateShipmentDetails(courier, tracking);
    if (validationError) {
      setShipmentError(validationError);
      return;
    }

    const succeeded = await onStatusUpdate("shipped", {
      courierName: courier,
      trackingNumber: tracking,
    });
    if (succeeded) {
      setShipmentFormOpen(false);
      setCourierName("");
      setTrackingNumber("");
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
            Order details
          </p>
          <h2
            id="admin-order-detail-title"
            className="mt-1 text-xl font-extrabold text-slate-950"
          >
            {order.orderNumber}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close order details"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Close
        </button>
      </header>

      <div className="grid gap-5 sm:grid-cols-2">
        <section>
          <h3 className="text-sm font-bold text-slate-900">Customer</h3>
          {order.customer ? (
            <div className="mt-2 text-sm text-slate-600">
              <p className="font-semibold text-slate-800">
                {order.customer.name}
              </p>
              <p className="break-all">{order.customer.email}</p>
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-500">
              Customer information unavailable
            </p>
          )}
        </section>
        <section>
          <h3 className="text-sm font-bold text-slate-900">Delivery address</h3>
          <address className="mt-2 not-italic text-sm leading-6 text-slate-600">
            <span className="font-semibold text-slate-800">{address.name}</span>
            <br />
            {address.street}
            {address.addressLine2 ? `, ${address.addressLine2}` : ""}
            <br />
            {address.city}, {address.state} {address.pincode}
            <br />
            {address.phone}
          </address>
        </section>
      </div>

      <section>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">Items</h3>
          <span className="text-xs text-slate-500">
            {dateFormatter.format(new Date(order.createdAt))}
          </span>
        </div>
        <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200">
          {order.items.map((item, index) => (
            <li
              key={`${item.product}-${item.variant?.id ?? "default"}-${index}`}
              className="flex items-start justify-between gap-4 p-3 text-sm"
            >
              <div>
                <p className="font-semibold text-slate-900">{item.name}</p>
                {item.variant && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    {[item.variant.size, item.variant.color]
                      .filter(Boolean)
                      .join(" / ")}
                  </p>
                )}
                {item.sku && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    SKU: {item.sku}
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-600">
                  {item.quantity} × {priceFormatter.format(item.price)}
                </p>
              </div>
              <p className="whitespace-nowrap font-semibold text-slate-800">
                {priceFormatter.format(item.quantity * item.price)}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between border-t border-slate-200 pt-3 text-sm font-bold text-slate-900">
          <span>Order total</span>
          <span>{priceFormatter.format(order.totalAmount)}</span>
        </p>
      </section>

      <section className="rounded-xl bg-slate-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Current status</h3>
            <p className="mt-1 text-sm capitalize text-slate-700">
              {order.status}
            </p>
          </div>
          {order.shipmentDetails && (
            <div className="text-right text-sm text-slate-600">
              <p>{order.shipmentDetails.courierName}</p>
              <p className="font-mono text-xs">
                {order.shipmentDetails.trackingNumber}
              </p>
            </div>
          )}
        </div>

        {nextStatuses.length > 0 && !shipmentFormOpen && (
          <div className="mt-4 flex flex-wrap gap-2">
            {nextStatuses.map((status) => (
              <button
                type="button"
                key={status}
                onClick={() => void handleStatusAction(status)}
                disabled={updating}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {updating ? "Updating..." : statusLabels[status] ?? status}
              </button>
            ))}
          </div>
        )}

        {shipmentFormOpen && (
          <form
            onSubmit={handleShipmentSubmit}
            aria-label="Shipment details"
            className="mt-4 space-y-3 border-t border-slate-200 pt-4"
          >
            <h4 className="text-sm font-bold text-slate-900">
              Enter shipment details
            </h4>
            <label className="block text-sm font-medium text-slate-700">
              Courier name
              <input
                value={courierName}
                onChange={(event) => setCourierName(event.target.value)}
                maxLength={120}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Tracking number
              <input
                value={trackingNumber}
                onChange={(event) => setTrackingNumber(event.target.value)}
                maxLength={120}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </label>
            {shipmentError && (
              <p className="text-sm text-rose-700" role="alert">
                {shipmentError}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={updating}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {updating ? "Saving shipment..." : "Confirm shipment"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShipmentFormOpen(false);
                  setShipmentError("");
                }}
                disabled={updating}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-white disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {error && (
          <p className="mt-3 text-sm text-rose-700" role="alert">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
