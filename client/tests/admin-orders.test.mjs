import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const clientRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
let vite;
let createAdminOrderApi;
let orderFilters;
let orderStatus;
let AdminOrderDetails;

before(async () => {
  vite = await createServer({
    root: clientRoot,
    configFile: path.join(clientRoot, "vite.config.ts"),
    logLevel: "silent",
    server: { middlewareMode: true },
    appType: "custom",
  });
  ({ createAdminOrderApi } = await vite.ssrLoadModule(
    "/src/utils/adminOrderApi.ts",
  ));
  orderFilters = await vite.ssrLoadModule("/src/utils/adminOrderFilters.ts");
  orderStatus = await vite.ssrLoadModule("/src/utils/adminOrderStatus.ts");
  ({ default: AdminOrderDetails } = await vite.ssrLoadModule(
    "/src/components/admin/AdminOrderDetails.tsx",
  ));
});

after(async () => {
  await vite?.close();
});

test("sends admin list filters and status updates through the existing API paths", async () => {
  const calls = [];
  const result = {
    orders: [],
    pagination: { total: 0, page: 2, limit: 10, totalPages: 0 },
  };
  const updateResult = {
    orderId: "order-1",
    orderNumber: "SS-20261220-A1B2C3D4E5",
    status: "shipped",
    shipmentDetails: {
      courierName: "FastShip",
      trackingNumber: "TRACK-1",
    },
    statusHistory: [],
  };
  const client = {
    get: async (...args) => {
      calls.push(["get", ...args]);
      return { data: { data: result } };
    },
    patch: async (...args) => {
      calls.push(["patch", ...args]);
      return { data: { data: updateResult } };
    },
  };
  const adminApi = createAdminOrderApi(client);
  const params = {
    page: 2,
    limit: 10,
    status: "shipped",
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    orderNumber: "SS-20261220-A1B2C3D4E5",
  };
  const signal = new AbortController().signal;

  assert.equal((await adminApi.getOrders(params, signal)).pagination.page, 2);
  assert.equal(
    (
      await adminApi.updateStatus("order/1", {
        status: "shipped",
        courierName: "FastShip",
        trackingNumber: "TRACK-1",
      })
    ).status,
    "shipped",
  );
  assert.deepEqual(calls, [
    ["get", "/admin/orders", { params, signal }],
    [
      "patch",
      "/admin/orders/order%2F1/status",
      {
        status: "shipped",
        courierName: "FastShip",
        trackingNumber: "TRACK-1",
      },
    ],
  ]);
});

test("validates filters and builds paginated query parameters", () => {
  const filters = {
    status: "confirmed",
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    orderNumber: " ss-20261220-a1b2c3d4e5 ",
  };

  assert.equal(orderFilters.validateAdminOrderFilters(filters), null);
  assert.deepEqual(
    orderFilters.makeAdminOrderListParams(3, 10, filters),
    {
      page: 3,
      limit: 10,
      status: "confirmed",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      orderNumber: "SS-20261220-A1B2C3D4E5",
    },
  );
  assert.match(
    orderFilters.validateAdminOrderFilters({
      ...filters,
      startDate: "2026-12-31",
      endDate: "2026-12-01",
    }),
    /End date/,
  );
  assert.match(
    orderFilters.validateAdminOrderFilters({
      ...filters,
      orderNumber: "not-an-order-number",
    }),
    /complete order number/,
  );
});

test("offers only valid admin status progressions and requires shipment details", () => {
  assert.deepEqual(orderStatus.getAdminOrderNextStatuses("placed"), [
    "confirmed",
  ]);
  assert.deepEqual(orderStatus.getAdminOrderNextStatuses("confirmed"), [
    "shipped",
  ]);
  assert.deepEqual(orderStatus.getAdminOrderNextStatuses("shipped"), [
    "delivered",
  ]);
  assert.deepEqual(orderStatus.getAdminOrderNextStatuses("delivered"), []);
  assert.deepEqual(orderStatus.getAdminOrderNextStatuses("cancelled"), []);
  assert.match(orderStatus.validateShipmentDetails(" ", "TRACK-1"), /both/);
  assert.match(
    orderStatus.validateShipmentDetails("Courier", "x".repeat(121)),
    /120 characters/,
  );
  assert.equal(orderStatus.validateShipmentDetails("Courier", "TRACK-1"), null);
});

test("renders order details and only the valid next status action", () => {
  const order = {
    _id: "order-1",
    orderNumber: "SS-20261220-A1B2C3D4E5",
    customer: { name: "Ada Customer", email: "ada@example.test" },
    items: [
      {
        product: "product-1",
        name: "Warm jacket",
        sku: "JACKET-1",
        price: 99,
        quantity: 2,
      },
    ],
    totalAmount: 198,
    status: "confirmed",
    createdAt: "2026-12-20T12:00:00.000Z",
    deliveryAddress: {
      name: "Ada Customer",
      phone: "1234567890",
      street: "1 Main Street",
      addressLine2: null,
      city: "Pune",
      state: "Maharashtra",
      pincode: "411001",
    },
    shipmentDetails: null,
  };
  const markup = renderToStaticMarkup(
    React.createElement(AdminOrderDetails, {
      order,
      updating: false,
      error: "",
      onClose() {},
      async onStatusUpdate() {
        return true;
      },
    }),
  );

  assert.match(markup, /Ada Customer/);
  assert.match(markup, /Warm jacket/);
  assert.match(markup, /1 Main Street/);
  assert.match(markup, /2 ×/);
  assert.match(markup, /Mark as shipped/);
  assert.doesNotMatch(markup, /Mark delivered/);
  assert.doesNotMatch(markup, /Cancel order/);
});
