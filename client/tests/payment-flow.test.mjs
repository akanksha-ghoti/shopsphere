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
let createPaymentFlow;
let getPaymentOutcomePath;

before(async () => {
  vite = await createServer({
    root: clientRoot,
    configFile: path.join(clientRoot, "vite.config.ts"),
    logLevel: "silent",
    server: { middlewareMode: true },
    appType: "custom",
  });
  ({ createPaymentFlow, getPaymentOutcomePath } = await vite.ssrLoadModule(
    "/src/hooks/paymentFlow.ts",
  ));
});

after(async () => {
  await vite?.close();
});

const payment = {
  paymentId: "payment-1",
  provider: "razorpay",
  providerReference: "order_test_1",
  keyId: "rzp_test_public",
  amount: 12500,
  currency: "INR",
  status: "pending",
};
const paymentResult = {
  razorpay_order_id: "order_test_1",
  razorpay_payment_id: "provider-payment-1",
  razorpay_signature: "signature",
};

function createFlow(overrides = {}) {
  const calls = {
    created: [],
    verified: [],
    outcomes: [],
    errors: [],
    loading: [],
    checkout: [],
  };
  const dependencies = {
    createPayment: async (sessionId) => {
      calls.created.push(sessionId);
      return payment;
    },
    verifyPayment: async (result) => {
      calls.verified.push(result);
      return { paymentId: "payment-1", orderId: "order-record-1" };
    },
    openCheckout: (_payment, _customer, handlers) => {
      calls.checkout.push(handlers);
    },
    onLoadingChange: (value) => calls.loading.push(value),
    onOutcome: (...args) => calls.outcomes.push(args),
    onError: (message) => calls.errors.push(message),
    ...overrides,
  };
  return { flow: createPaymentFlow(dependencies), calls };
}

function waitForCheckout() {
  return new Promise((resolve) => setImmediate(resolve));
}

test("creates a server payment and verifies the provider success before success outcome", async () => {
  const { flow, calls } = createFlow();
  const context = {
    checkoutSession: { sessionId: "session-1" },
    selectedAddress: { _id: "address-1" },
  };
  const pending = flow.start(
    "session-1",
    { email: "customer@example.test" },
    undefined,
    context,
  );

  await waitForCheckout();
  assert.equal(calls.created.length, 1);
  assert.equal(calls.checkout.length, 1);
  calls.checkout[0].onSuccess(paymentResult);
  const outcome = await pending;

  assert.deepEqual(outcome, {
    status: "success",
    paymentId: "payment-1",
    orderId: "order-record-1",
  });
  assert.equal(getPaymentOutcomePath(outcome), "/orders/order-record-1");
  assert.deepEqual(calls.verified, [paymentResult]);
  assert.equal(calls.outcomes[0][0].status, "success");
  assert.equal(calls.outcomes[0][1], payment);
  assert.equal(calls.outcomes[0][2], context);
  assert.deepEqual(calls.loading, [true, false]);
});

test("reuses a created payment and reports provider failure", async () => {
  const { flow, calls } = createFlow();
  const pending = flow.start("session-1", {}, payment);

  calls.checkout[0].onFailure("Card was declined");
  assert.deepEqual(await pending, {
    status: "failed",
    message: "Card was declined",
  });
  assert.equal(calls.created.length, 0);
  assert.equal(calls.verified.length, 0);
  assert.equal(calls.outcomes[0][0].status, "failed");
});

test("preserves cancellation as a separate outcome", async () => {
  const { flow, calls } = createFlow();
  const pending = flow.start("session-1");

  await waitForCheckout();
  calls.checkout[0].onCancelled();
  assert.deepEqual(await pending, { status: "cancelled" });
  assert.equal(calls.outcomes[0][0].status, "cancelled");
});

test("prevents duplicate submissions while the provider checkout is open", async () => {
  const { flow, calls } = createFlow();
  const first = flow.start("session-1");

  assert.equal(flow.isLoading, true);
  assert.equal(await flow.start("session-1"), undefined);
  assert.equal(calls.created.length, 1);
  await waitForCheckout();
  calls.checkout[0].onCancelled();
  await first;
  assert.equal(flow.isLoading, false);
  assert.deepEqual(calls.loading, [true, false]);
});

test("reports payment creation errors and backend verification failures", async () => {
  const createFailure = createFlow({
    createPayment: async () => {
      throw new Error("Checkout session expired");
    },
  });
  assert.equal(await createFailure.flow.start("session-1"), undefined);
  assert.deepEqual(createFailure.calls.errors, ["Checkout session expired"]);
  assert.equal(createFailure.calls.checkout.length, 0);

  const verificationFailure = createFlow({
    verifyPayment: async () => {
      throw new Error("Payment signature is invalid");
    },
  });
  const pending = verificationFailure.flow.start("session-1");
  await waitForCheckout();
  verificationFailure.calls.checkout[0].onSuccess(paymentResult);

  assert.deepEqual(await pending, {
    status: "failed",
    message: "Payment signature is invalid",
  });
  assert.equal(verificationFailure.calls.outcomes[0][0].status, "failed");
});
