const Product = require('../models/Product');

function createInventoryError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function normalizeObjectId(value, label) {
  const id = String(value || '');
  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw createInventoryError(409, 'INVALID_ORDER_INVENTORY', `${label} is invalid`);
  }
  return id.toLowerCase();
}

function normalizeItem(item) {
  const product = normalizeObjectId(item?.product, 'Product ID');
  const variantId = item?.variant?.id || item?.variant;
  const variant = variantId ? normalizeObjectId(variantId, 'Variant ID') : null;
  if (!Number.isInteger(item?.quantity) || item.quantity < 1) {
    throw createInventoryError(
      409,
      'INVALID_ORDER_INVENTORY',
      'Order item quantity must be a positive integer',
    );
  }
  return { product, variant, quantity: item.quantity };
}

async function updateStock(item, amount, options = {}) {
  const normalized = normalizeItem(item);
  const filter = normalized.variant
    ? {
        _id: normalized.product,
        isActive: true,
        variants: {
          $elemMatch: {
            _id: normalized.variant,
            ...(amount < 0 ? { stock: { $gte: -amount } } : {}),
          },
        },
      }
    : {
        _id: normalized.product,
        isActive: true,
        ...(amount < 0 ? { stock: { $gte: -amount } } : {}),
      };
  const update = {
    $inc: {
      [normalized.variant ? 'variants.$.stock' : 'stock']: amount,
    },
  };

  const product = await Product.findOneAndUpdate(filter, update, {
    new: true,
    runValidators: true,
    ...(options.session ? { session: options.session } : {}),
  });
  if (!product && amount < 0) {
    throw createInventoryError(
      409,
      'INSUFFICIENT_STOCK',
      'One or more products no longer have enough stock to complete this order',
    );
  }
  if (!product && amount > 0) {
    throw createInventoryError(
      500,
      'INVENTORY_RESTORE_FAILED',
      'Reserved product stock could not be restored',
    );
  }
  return product;
}

async function restoreItems(items) {
  const failures = [];
  for (const item of [...items].reverse()) {
    try {
      await updateStock(item, item.quantity);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) {
    const error = createInventoryError(
      500,
      'INVENTORY_ROLLBACK_FAILED',
      'Inventory reservation failed and some stock could not be restored',
    );
    error.cause = failures[0];
    throw error;
  }
}

async function deductItems(items, options = {}) {
  const normalizedItems = items.map(normalizeItem);
  const deducted = [];
  try {
    for (const item of normalizedItems) {
      await updateStock(item, -item.quantity, options);
      deducted.push(item);
    }
  } catch (error) {
    if (!options.session && deducted.length > 0) {
      try {
        await restoreItems(deducted);
      } catch (rollbackError) {
        rollbackError.cause = error;
        throw rollbackError;
      }
    }
    throw error;
  }
}

module.exports = {
  deductItems,
  restoreItems,
};
