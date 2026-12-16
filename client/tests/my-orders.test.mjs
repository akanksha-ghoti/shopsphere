import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const clientRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
let vite;
let isCancellableOrder;

before(async () => {
  vite = await createServer({
    root: clientRoot,
    configFile: path.join(clientRoot, "vite.config.ts"),
    logLevel: "silent",
    server: { middlewareMode: true },
    appType: "custom",
  });
  ({ isCancellableOrder } = await vite.ssrLoadModule("/src/utils/myOrders.ts"));
});

after(async () => {
  await vite?.close();
});

test("allows cancellation only for placed and confirmed orders", () => {
  assert.equal(isCancellableOrder("placed"), true);
  assert.equal(isCancellableOrder("confirmed"), true);
  assert.equal(isCancellableOrder("Placed"), true);

  for (const status of [
    "pending",
    "shipped",
    "delivered",
    "cancelled",
    "unknown",
  ]) {
    assert.equal(
      isCancellableOrder(status),
      false,
      `${status} is not cancellable`,
    );
  }
});
