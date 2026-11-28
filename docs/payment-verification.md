# Razorpay payment verification and webhooks

The authenticated `POST /api/payments/verify` endpoint accepts only Razorpay's
`razorpay_order_id`, `razorpay_payment_id`, and `razorpay_signature` values. It
checks the payment signature with HMAC-SHA256 over
`order_id|payment_id`, using the backend `RAZORPAY_KEY_SECRET`, then matches
the order reference to the payment belonging to the authenticated user. A
successful verification changes only a pending payment to success; retries
for the same payment are idempotent.

Configure `RAZORPAY_WEBHOOK_SECRET` with the webhook secret configured for the
Razorpay Test Mode webhook. The unauthenticated provider endpoint
`POST /api/payments/webhook` validates `X-Razorpay-Signature` with
HMAC-SHA256 over the exact raw request bytes. Express parses this route as raw
JSON bytes before the general JSON parser. The handler supports
`payment.captured` and `payment.failed`, validates the event and provider
references, and updates only pending payments.

`X-Razorpay-Event-Id` is required. Processed event IDs are added atomically to
the payment record, so duplicate webhook deliveries do not repeat or reverse a
terminal status. Configure and test the webhook in Razorpay Test Mode only;
live payment credentials and live webhooks must not be used.
