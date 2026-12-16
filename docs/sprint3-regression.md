# Sprint 3 regression checklist

## Automated checks executed

Executed on 2026-12-16:

| Area                               | Command/check                                                               | Result                                                                                                                                                                                   |
| ---------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend unit and UI utility tests | `node --test client/tests/*.test.mjs`                                       | Passed: 17 tests, 0 failures. Includes address validation and state helpers, checkout summary rendering, payment-flow behavior, and My Orders cancellation eligibility.                  |
| Frontend production build          | `npm.cmd run build --prefix client`                                         | Passed: TypeScript project build and Vite production build completed. Vite reports a non-blocking JavaScript chunk-size warning above 500 kB.                                            |
| Frontend lint                      | `npm.cmd run lint --prefix client`                                          | Completed successfully. Four warnings remain in existing `WishlistContext.tsx`, `CartContext.tsx`, `AuthContext.tsx`, and `OrderConfirmation.tsx`; no warning remains in `MyOrders.tsx`. |
| Backend regression suite           | `npm.cmd test --prefix server`                                              | Passed: 32 suites, 246 tests, 0 failures.                                                                                                                                                |
| Task-focused backend tests         | Order history, cancellation, controller, service, and status suites         | Passed: 5 suites, 29 tests, 0 failures.                                                                                                                                                  |
| Changed frontend formatting        | Prettier check for the My Orders page, API, route, header, helper, and test | Passed.                                                                                                                                                                                  |

Automated tests do not exercise the live Firebase/MongoDB/payment-provider integrations or verify rendered behavior across real browser viewport sizes.

## Manual regression checks (not executed)

The following scenarios require a running app, configured credentials/services, or browser interaction. They remain unchecked and are not represented as passed.

### Address management

- [ ] Create, edit, set default, and delete an address; verify the address list and default badge update.
- [ ] Validate required fields, 10-digit phone, and 6-digit PIN inline.
- [ ] Verify the address book at mobile, tablet, and desktop widths.

### Checkout and payment

- [ ] Select an address and verify the checkout summary uses server-provided prices, shipping, tax, and total.
- [ ] Verify changed prices, insufficient stock, empty cart, and API errors are communicated clearly.
- [ ] In provider test mode, exercise successful, failed, and cancelled payment outcomes; verify no secret credentials are exposed.

### Order creation, inventory, and confirmation

- [ ] Complete a test-mode payment and verify one order is created with the correct item and delivery-address snapshots.
- [ ] Confirm ordered product/variant stock decreases by the purchased quantity and does not become negative.
- [ ] Verify payment retries or duplicate events do not create duplicate orders or deduct stock twice.
- [ ] Open the order confirmation route and verify the order number, products, quantities, prices, address, total, and status.
- [ ] Verify an authenticated user cannot access another customer's order.

### Order history and cancellation

- [ ] Open My Orders from the signed-in navigation; verify newest-first order cards show date, number, total, and status.
- [ ] Verify status filtering and previous/next pagination request the expected page and status.
- [ ] Open order details; verify item snapshots, quantities, line amounts, delivery address, and order total.
- [ ] Cancel a `placed` or `confirmed` order; verify confirmation, refreshed order status, and exact inventory restoration.
- [ ] Verify cancellation is unavailable or rejected after shipping/delivery and repeated requests do not restore stock again.
- [ ] Verify loading, empty, network-error, detail-error, and cancellation-error states in the browser.
- [ ] Verify My Orders and order details are usable at mobile, tablet, and desktop widths.

## Defects and remaining issues

- During implementation, the frontend linter flagged synchronous state updates in the new page's effects. State transitions were moved to user actions; the new page now has no lint warnings.
- No functional defects were reported by the automated checks executed above.
- The production build still emits a non-blocking bundle-size warning. The full browser/service-dependent checklist remains unverified.
