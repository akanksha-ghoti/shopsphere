const crypto = require('crypto');
const mongoose = require('mongoose');
const CheckoutSession = require('../models/CheckoutSession');
const Cart = require('../models/Cart');
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const inventoryService = require('./inventory.service');
const { ORDER_STATUS, assertValidOrderTransition } = require('../utils/orderStatus');

const ORDER_NUMBER_ATTEMPTS = 5;

function createOrderError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function normalizeObjectId(value, label) {
  const id = String(value || '');
  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw createOrderError(400, 'INVALID_ID', `${label} must be a valid MongoDB ObjectId`);
  }
  return id.toLowerCase();
}

function generateOrderNumber(now = new Date()) {
  const date = now.toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = crypto.randomBytes(5).toString('hex').toUpperCase();
  return `SS-${date}-${suffix}`;
}

function isUnsupportedTransactionError(error) {
  return (
    error?.code === 20 ||
    error?.codeName === 'IllegalOperation' ||
    /transactions are not supported|transaction numbers are only allowed/i.test(
      error?.message || '',
    )
  );
}

function isDuplicateKeyError(error) {
  return error?.code === 11000;
}

function isOrderNumberConflict(error) {
  return (
    error?.keyPattern?.orderNumber === 1 ||
    error?.keyValue?.orderNumber !== undefined ||
    /orderNumber_1/.test(error?.message || '')
  );
}

function readSnapshot(session) {
  const snapshot = session?.snapshot;
  const address = snapshot?.address;
  if (!snapshot || !Array.isArray(snapshot.items) || snapshot.items.length === 0 || !address) {
    throw createOrderError(
      409,
      'CHECKOUT_SNAPSHOT_INVALID',
      'The verified checkout does not contain a complete order snapshot',
    );
  }

  const items = snapshot.items.map((item) => {
    if (!item || typeof item !== 'object' || !item.product || typeof item.product !== 'object') {
      throw createOrderError(
        409,
        'CHECKOUT_SNAPSHOT_INVALID',
        'The verified checkout contains invalid product details',
      );
    }
    const productId = normalizeObjectId(item?.product?.id, 'Product ID');
    const name = typeof item.product.name === 'string' ? item.product.name.trim() : '';
    const price = item.unitPrice;
    const quantity = item.quantity;
    if (
      !name ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isInteger(quantity) ||
      quantity < 1
    ) {
      throw createOrderError(
        409,
        'CHECKOUT_SNAPSHOT_INVALID',
        'The verified checkout contains invalid product details',
      );
    }

    return {
      product: productId,
      name,
      price,
      sku: item.variant?.sku || null,
      variant: item.variant
        ? {
            id: normalizeObjectId(item.variant.id, 'Variant ID'),
            size: item.variant.size || null,
            color: item.variant.color || null,
            sku: item.variant.sku || null,
          }
        : null,
      quantity,
    };
  });

  const addressId = normalizeObjectId(address.id, 'Address ID');
  const requiredAddressFields = ['name', 'phone', 'street', 'city', 'state', 'pincode'];
  if (
    requiredAddressFields.some(
      (field) => typeof address[field] !== 'string' || !address[field].trim(),
    )
  ) {
    throw createOrderError(
      409,
      'CHECKOUT_SNAPSHOT_INVALID',
      'The verified checkout contains an invalid delivery address',
    );
  }

  return {
    items,
    deliveryAddress: {
      addressId,
      name: address.name.trim(),
      phone: address.phone.trim(),
      street: address.street.trim(),
      addressLine2: address.addressLine2?.trim() || null,
      city: address.city.trim(),
      state: address.state.trim(),
      pincode: address.pincode.trim(),
    },
    grandTotal: snapshot.grandTotal,
    currency: snapshot.currency,
  };
}

async function findExistingOrder(paymentId, options = {}) {
  let query = Order.findOne({ payment: paymentId });
  if (options.session && typeof query.session === 'function') {
    query = query.session(options.session);
  }
  return query;
}

async function clearUserCart(userId, options = {}) {
  await Cart.updateOne(
    { user: userId },
    { $set: { items: [] } },
    options.session ? { session: options.session } : undefined,
  );
}

async function createOrderDocument(paymentId, options = {}) {
  const existingOrder = await findExistingOrder(paymentId, options);
  if (existingOrder) {
    await clearUserCart(existingOrder.user, options);
    return existingOrder;
  }

  let paymentQuery = Payment.findOne({ _id: paymentId });
  if (options.session && typeof paymentQuery.session === 'function') {
    paymentQuery = paymentQuery.session(options.session);
  }
  const payment = await paymentQuery;
  if (!payment) {
    throw createOrderError(404, 'PAYMENT_NOT_FOUND', 'Payment was not found');
  }
  if (
    payment.provider !== 'razorpay' ||
    payment.status !== 'success' ||
    typeof payment.providerPaymentReference !== 'string' ||
    !payment.providerPaymentReference
  ) {
    throw createOrderError(
      409,
      'PAYMENT_NOT_VERIFIED',
      'An order can only be created after payment verification succeeds',
    );
  }

  let checkoutQuery = CheckoutSession.findOne({
    _id: payment.checkoutSession,
    user: payment.user,
  });
  if (options.session && typeof checkoutQuery.session === 'function') {
    checkoutQuery = checkoutQuery.session(options.session);
  }
  const checkout = await checkoutQuery;
  if (!checkout) {
    throw createOrderError(
      409,
      'CHECKOUT_SESSION_NOT_FOUND',
      'The verified payment checkout snapshot was not found',
    );
  }

  const snapshot = readSnapshot(checkout);
  if (
    snapshot.currency !== payment.currency ||
    !Number.isFinite(snapshot.grandTotal) ||
    Math.round(snapshot.grandTotal * 100) !== Math.round(payment.amount * 100)
  ) {
    throw createOrderError(
      409,
      'PAYMENT_AMOUNT_MISMATCH',
      'The verified payment amount does not match the checkout snapshot',
    );
  }

  const order = new Order({
    orderNumber: generateOrderNumber(),
    user: payment.user,
    payment: payment._id,
    checkoutSession: checkout._id,
    items: snapshot.items,
    totalAmount: payment.amount,
    deliveryAddress: snapshot.deliveryAddress,
    status: 'confirmed',
  });
  await inventoryService.deductItems(snapshot.items, { session: options.session });
  try {
    await order.save(options.session ? { session: options.session } : undefined);
  } catch (error) {
    if (!options.session) {
      const persistedOrder = await findExistingOrder(payment._id);
      if (persistedOrder && String(persistedOrder._id) === String(order._id)) {
        await clearUserCart(payment.user);
        return persistedOrder;
      }
      try {
        await inventoryService.restoreItems(snapshot.items);
      } catch (rollbackError) {
        rollbackError.cause = error;
        throw rollbackError;
      }
      if (persistedOrder) {
        await clearUserCart(persistedOrder.user);
        return persistedOrder;
      }
    }
    throw error;
  }
  await clearUserCart(payment.user, options);
  return order;
}

async function createOrderWithoutTransaction(paymentId) {
  for (let attempt = 0; attempt < ORDER_NUMBER_ATTEMPTS; attempt += 1) {
    try {
      return await createOrderDocument(paymentId);
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }

      const existingOrder = await findExistingOrder(paymentId);
      if (existingOrder) {
        await clearUserCart(existingOrder.user);
        return existingOrder;
      }
      if (!isOrderNumberConflict(error) || attempt === ORDER_NUMBER_ATTEMPTS - 1) {
        throw error;
      }
    }
  }

  throw createOrderError(500, 'ORDER_CREATION_FAILED', 'Order could not be created');
}

async function createOrderForPayment(paymentId) {
  const normalizedPaymentId = normalizeObjectId(paymentId, 'Payment ID');
  const existingOrder = await findExistingOrder(normalizedPaymentId);
  if (existingOrder) {
    await clearUserCart(existingOrder.user);
    return existingOrder;
  }

  const databaseSession = await mongoose.startSession();
  try {
    for (let attempt = 0; attempt < ORDER_NUMBER_ATTEMPTS; attempt += 1) {
      try {
        let order;
        await databaseSession.withTransaction(async () => {
          order = await createOrderDocument(normalizedPaymentId, {
            session: databaseSession,
          });
        });
        return order;
      } catch (error) {
        if (isUnsupportedTransactionError(error)) {
          break;
        }
        if (!isDuplicateKeyError(error)) {
          throw error;
        }

        const duplicateOrder = await findExistingOrder(normalizedPaymentId);
        if (duplicateOrder) {
          await clearUserCart(duplicateOrder.user);
          return duplicateOrder;
        }
        if (!isOrderNumberConflict(error) || attempt === ORDER_NUMBER_ATTEMPTS - 1) {
          throw error;
        }
      }
    }
  } finally {
    await databaseSession.endSession();
  }

  return createOrderWithoutTransaction(normalizedPaymentId);
}

async function getOrderHistory(userId, { page, limit, status }) {
  const ownerId = normalizeObjectId(userId, 'User ID');
  const filter = { user: ownerId };
  if (status) {
    filter.status = status;
  }

  const skip = (page - 1) * limit;
  const [orders, total] = await Promise.all([
    Order.find(filter)
      .select('orderNumber items deliveryAddress totalAmount status createdAt')
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Order.countDocuments(filter),
  ]);

  return {
    orders,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

function buildAdminOrderFilter({ status, startDate, endDate, orderNumber }) {
  const filter = {};
  if (status) filter.status = status;
  if (orderNumber) filter.orderNumber = orderNumber;

  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) {
      filter.createdAt.$gte = new Date(`${startDate}T00:00:00.000Z`);
    }
    if (endDate) {
      const endExclusive = new Date(`${endDate}T00:00:00.000Z`);
      endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
      filter.createdAt.$lt = endExclusive;
    }
  }

  return filter;
}

async function getAdminOrderList({ page, limit, status, startDate, endDate, orderNumber }) {
  const filter = buildAdminOrderFilter({ status, startDate, endDate, orderNumber });
  const skip = (page - 1) * limit;
  const [orders, total] = await Promise.all([
    Order.find(filter)
      .select('orderNumber user items totalAmount status createdAt deliveryAddress shipmentDetails')
      .populate('user', 'name email')
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Order.countDocuments(filter),
  ]);

  return {
    orders: orders.map((order) => ({
      _id: order._id,
      orderNumber: order.orderNumber,
      customer: order.user ? { name: order.user.name, email: order.user.email } : null,
      items: order.items,
      totalAmount: order.totalAmount,
      status: order.status,
      createdAt: order.createdAt,
      deliveryAddress: order.deliveryAddress,
      shipmentDetails: order.shipmentDetails ?? null,
    })),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

function getCancellationError(status) {
  const error = new Error(`An order in "${status}" status cannot be cancelled`);
  error.statusCode = 409;
  error.code = 'ORDER_CANNOT_BE_CANCELLED';
  return error;
}

async function findOrderById(orderId, options = {}) {
  let query = Order.findById(orderId);
  if (options.session && typeof query.session === 'function') {
    query = query.session(options.session);
  }
  return query;
}

async function cancelOrderInTransaction(userId, orderId, session) {
  const order = await findOrderById(orderId, { session });
  if (!order) {
    throw createOrderError(404, 'ORDER_NOT_FOUND', 'Order not found');
  }
  if (String(order.user) !== String(userId)) {
    throw createOrderError(403, 'ORDER_FORBIDDEN', 'You are not allowed to cancel this order');
  }

  try {
    assertValidOrderTransition(order.status, ORDER_STATUS.CANCELLED);
  } catch {
    throw getCancellationError(order.status);
  }

  const cancelledOrder = await Order.findOneAndUpdate(
    { _id: orderId, user: userId, status: order.status },
    { $set: { status: ORDER_STATUS.CANCELLED } },
    { new: true, runValidators: true, session },
  );
  if (!cancelledOrder) {
    throw getCancellationError(order.status);
  }

  await inventoryService.restoreItems(order.items, { session });
  return cancelledOrder;
}

async function cancelOrderWithoutTransaction(userId, orderId) {
  const order = await findOrderById(orderId);
  if (!order) {
    throw createOrderError(404, 'ORDER_NOT_FOUND', 'Order not found');
  }
  if (String(order.user) !== String(userId)) {
    throw createOrderError(403, 'ORDER_FORBIDDEN', 'You are not allowed to cancel this order');
  }

  try {
    assertValidOrderTransition(order.status, ORDER_STATUS.CANCELLED);
  } catch {
    if (order.status === 'cancelling') {
      throw createOrderError(
        409,
        'ORDER_CANCELLATION_IN_PROGRESS',
        'Order cancellation is already in progress; inventory requires reconciliation',
      );
    }
    throw getCancellationError(order.status);
  }

  const claimedOrder = await Order.findOneAndUpdate(
    {
      _id: orderId,
      user: userId,
      status: { $in: [ORDER_STATUS.PLACED, ORDER_STATUS.CONFIRMED] },
    },
    {
      $set: {
        status: 'cancelling',
        cancellationPreviousStatus: order.status,
      },
    },
    { new: true, runValidators: true },
  );
  if (!claimedOrder) {
    const currentOrder = await findOrderById(orderId);
    if (!currentOrder) {
      throw createOrderError(404, 'ORDER_NOT_FOUND', 'Order not found');
    }
    if (String(currentOrder.user) !== String(userId)) {
      throw createOrderError(403, 'ORDER_FORBIDDEN', 'You are not allowed to cancel this order');
    }
    if (currentOrder.status === 'cancelling') {
      throw createOrderError(
        409,
        'ORDER_CANCELLATION_IN_PROGRESS',
        'Order cancellation is already in progress; inventory requires reconciliation',
      );
    }
    throw getCancellationError(currentOrder.status);
  }

  try {
    await inventoryService.restoreItems(claimedOrder.items);
  } catch (error) {
    if (error.code !== 'INVENTORY_ROLLBACK_FAILED') {
      const restoredOrder = await Order.findOneAndUpdate(
        { _id: orderId, user: userId, status: 'cancelling' },
        {
          $set: { status: order.status },
          $unset: { cancellationPreviousStatus: 1 },
        },
        { new: true, runValidators: true },
      );
      if (!restoredOrder) {
        throw createOrderError(
          500,
          'ORDER_CANCELLATION_RECOVERY_FAILED',
          'Inventory restoration failed and order status requires reconciliation',
        );
      }
    }
    throw error;
  }

  const cancelledOrder = await Order.findOneAndUpdate(
    { _id: orderId, user: userId, status: 'cancelling' },
    {
      $set: { status: ORDER_STATUS.CANCELLED },
      $unset: { cancellationPreviousStatus: 1 },
    },
    { new: true, runValidators: true },
  );
  if (!cancelledOrder) {
    throw createOrderError(
      500,
      'ORDER_CANCELLATION_RECOVERY_FAILED',
      'Inventory was restored but order status requires reconciliation',
    );
  }
  return cancelledOrder;
}

async function cancelOrder(userId, orderId) {
  const ownerId = normalizeObjectId(userId, 'User ID');
  const normalizedOrderId = normalizeObjectId(orderId, 'Order ID');
  let session;

  try {
    session = await mongoose.startSession();
  } catch (error) {
    if (!isUnsupportedTransactionError(error)) {
      throw error;
    }
    return cancelOrderWithoutTransaction(ownerId, normalizedOrderId);
  }

  try {
    let result;
    await session.withTransaction(async () => {
      result = await cancelOrderInTransaction(ownerId, normalizedOrderId, session);
    });
    return result;
  } catch (error) {
    if (!isUnsupportedTransactionError(error)) {
      throw error;
    }
  } finally {
    await session.endSession();
  }

  return cancelOrderWithoutTransaction(ownerId, normalizedOrderId);
}

module.exports = {
  cancelOrder,
  createOrderForPayment,
  generateOrderNumber,
  getAdminOrderList,
  getOrderHistory,
  isUnsupportedTransactionError,
};
