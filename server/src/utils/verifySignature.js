const crypto = require('crypto');

function isValidHexSignature(signature) {
  return typeof signature === 'string' && /^[a-f\d]{64}$/i.test(signature);
}

function verifyHmacSha256(value, signature, secret) {
  if (
    typeof secret !== 'string' ||
    !secret ||
    !isValidHexSignature(signature) ||
    (!Buffer.isBuffer(value) && typeof value !== 'string')
  ) {
    return false;
  }

  const expected = crypto.createHmac('sha256', secret).update(value).digest();
  const actual = Buffer.from(signature, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function verifyPaymentSignature(orderId, paymentId, signature, secret) {
  if (
    typeof orderId !== 'string' ||
    !/^order_[A-Za-z0-9]+$/.test(orderId) ||
    typeof paymentId !== 'string' ||
    !/^pay_[A-Za-z0-9]+$/.test(paymentId)
  ) {
    return false;
  }

  return verifyHmacSha256(`${orderId}|${paymentId}`, signature, secret);
}

function verifyWebhookSignature(rawBody, signature, secret) {
  return Buffer.isBuffer(rawBody) && verifyHmacSha256(rawBody, signature, secret);
}

module.exports = {
  verifyPaymentSignature,
  verifyWebhookSignature,
};
