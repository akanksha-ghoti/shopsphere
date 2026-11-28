# Razorpay sandbox payments

The backend creates Razorpay Orders only through the fixed Razorpay Orders API
endpoint and accepts only a key ID beginning with `rzp_test_`. Live credentials
are rejected. Configure the sandbox credentials in the backend environment:

```text
RAZORPAY_KEY_ID=rzp_test_<test_key_id>
RAZORPAY_KEY_SECRET=<test_key_secret>
```

Obtain test keys from the Razorpay Dashboard's Test Mode API Keys section. Do
not add these values to frontend configuration or commit them. The key ID is
returned to the client because it is the public identifier used by a payment
checkout; the key secret remains backend-only.

Authenticated `POST /api/payments/create` accepts only
`{ "checkoutSessionId": "<id>" }`. The service validates ownership, signature,
and expiry of the checkout session, then reads the payable total from its
server-generated snapshot. It persists the amount in INR and sends the
equivalent integer amount in paise to Razorpay. Client-provided amounts and
totals are rejected.

The response contains the Razorpay order reference, public test key ID, amount
in paise, currency, and pending status. This endpoint creates an order only; it
does not capture a payment. Payment verification and capture require a later
server-side integration.
