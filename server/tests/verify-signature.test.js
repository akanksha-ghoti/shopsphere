const crypto = require('crypto');
const { verifyPaymentSignature, verifyWebhookSignature } = require('../src/utils/verifySignature');

const secret = 'razorpay-sandbox-signing-secret';

function sign(value) {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

describe('Razorpay signature verification', () => {
  it('verifies a valid order and payment signature', () => {
    const orderId = 'order_test123';
    const paymentId = 'pay_test456';

    expect(
      verifyPaymentSignature(orderId, paymentId, sign(`${orderId}|${paymentId}`), secret),
    ).toBe(true);
  });

  it('rejects malformed, incorrect, or incomplete payment signatures', () => {
    expect(verifyPaymentSignature('order_test123', 'pay_test456', 'not-a-signature', secret)).toBe(
      false,
    );
    expect(verifyPaymentSignature('order_test123', 'pay_test456', '0'.repeat(64), secret)).toBe(
      false,
    );
    expect(verifyPaymentSignature('not-an-order', 'pay_test456', sign('value'), secret)).toBe(
      false,
    );
    expect(verifyPaymentSignature('order_test123', 'pay_test456', sign('value'), '')).toBe(false);
  });

  it('verifies webhooks over the exact raw request bytes', () => {
    const rawBody = Buffer.from('{"event":"payment.captured"}');

    expect(verifyWebhookSignature(rawBody, sign(rawBody), secret)).toBe(true);
    expect(
      verifyWebhookSignature(Buffer.from(`${rawBody.toString()} `), sign(rawBody), secret),
    ).toBe(false);
    expect(verifyWebhookSignature({ event: 'payment.captured' }, sign(rawBody), secret)).toBe(
      false,
    );
  });
});
