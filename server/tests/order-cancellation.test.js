jest.mock('../src/models/Order', () => ({
  findById: jest.fn(),
  findOneAndUpdate: jest.fn(),
}));

jest.mock('../src/services/inventory.service', () => ({
  restoreItems: jest.fn().mockResolvedValue(undefined),
}));

const mongoose = require('mongoose');
const Order = require('../src/models/Order');
const inventoryService = require('../src/services/inventory.service');
const orderService = require('../src/services/order.service');

const userId = '0123456789abcdef01234567';
const anotherUserId = '1123456789abcdef01234567';
const orderId = '2123456789abcdef01234567';
const databaseOrder = () => ({
  _id: orderId,
  user: userId,
  orderNumber: 'SS-20261216-A1B2C3D4E5',
  status: 'confirmed',
  items: [
    { product: '3123456789abcdef01234567', quantity: 2 },
    {
      product: '4123456789abcdef01234567',
      variant: { id: '5123456789abcdef01234567' },
      quantity: 3,
    },
  ],
});

describe('Order cancellation service', () => {
  let session;

  beforeEach(() => {
    jest.clearAllMocks();
    session = {
      withTransaction: jest.fn(async (callback) => callback()),
      endSession: jest.fn().mockResolvedValue(undefined),
    };
    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);
    Order.findById.mockImplementation(() => ({
      session: jest.fn().mockResolvedValue(databaseOrder()),
    }));
    Order.findOneAndUpdate.mockResolvedValue({
      ...databaseOrder(),
      status: 'cancelled',
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('cancels a confirmed order and restores each purchased quantity in the transaction', async () => {
    const result = await orderService.cancelOrder(userId, orderId);

    expect(Order.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: orderId, user: userId, status: 'confirmed' },
      { $set: { status: 'cancelled' } },
      { new: true, runValidators: true, session: expect.any(Object) },
    );
    expect(inventoryService.restoreItems).toHaveBeenCalledWith(databaseOrder().items, {
      session: expect.any(Object),
    });
    expect(result.status).toBe('cancelled');
  });

  it.each(['shipped', 'delivered', 'cancelled', 'pending'])(
    'rejects cancellation for an order in %s status',
    async (status) => {
      Order.findById.mockImplementation(() => ({
        session: jest.fn().mockResolvedValue({ ...databaseOrder(), status }),
      }));

      await expect(orderService.cancelOrder(userId, orderId)).rejects.toMatchObject({
        statusCode: 409,
        code: 'ORDER_CANNOT_BE_CANCELLED',
      });
      expect(Order.findOneAndUpdate).not.toHaveBeenCalled();
      expect(inventoryService.restoreItems).not.toHaveBeenCalled();
    },
  );

  it('returns 404 for a missing order and 403 for another user', async () => {
    Order.findById.mockImplementationOnce(() => ({
      session: jest.fn().mockResolvedValue(null),
    }));
    await expect(orderService.cancelOrder(userId, orderId)).rejects.toMatchObject({
      statusCode: 404,
      code: 'ORDER_NOT_FOUND',
    });

    Order.findById.mockImplementationOnce(() => ({
      session: jest.fn().mockResolvedValue({ ...databaseOrder(), user: anotherUserId }),
    }));
    await expect(orderService.cancelOrder(userId, orderId)).rejects.toMatchObject({
      statusCode: 403,
      code: 'ORDER_FORBIDDEN',
    });
    expect(inventoryService.restoreItems).not.toHaveBeenCalled();
  });

  it('restores stock and conditionally finalizes cancellation without transactions', async () => {
    session.withTransaction.mockRejectedValueOnce(
      Object.assign(new Error('Transaction numbers are only allowed on a replica set member'), {
        code: 20,
        codeName: 'IllegalOperation',
      }),
    );
    Order.findById
      .mockImplementationOnce(() => Promise.resolve(databaseOrder()))
      .mockImplementationOnce(() => Promise.resolve(databaseOrder()));
    Order.findOneAndUpdate
      .mockResolvedValueOnce({ ...databaseOrder(), status: 'cancelling' })
      .mockResolvedValueOnce({ ...databaseOrder(), status: 'cancelled' });

    const result = await orderService.cancelOrder(userId, orderId);

    expect(Order.findOneAndUpdate).toHaveBeenNthCalledWith(
      1,
      {
        _id: orderId,
        user: userId,
        status: { $in: ['placed', 'confirmed'] },
      },
      {
        $set: { status: 'cancelling', cancellationPreviousStatus: 'confirmed' },
      },
      { new: true, runValidators: true },
    );
    expect(inventoryService.restoreItems).toHaveBeenCalledWith(databaseOrder().items);
    expect(result.status).toBe('cancelled');
  });

  it('prevents concurrent/repeated fallback cancellations from restoring stock twice', async () => {
    session.withTransaction.mockRejectedValue(
      Object.assign(new Error('transactions are not supported'), {
        code: 20,
      }),
    );
    let secondRead;
    const secondReadStarted = new Promise((resolve) => {
      secondRead = resolve;
    });
    let currentOrder = databaseOrder();
    Order.findById.mockImplementation(() => {
      if (currentOrder.status === 'cancelling') {
        secondRead();
      }
      return Promise.resolve(currentOrder);
    });
    Order.findOneAndUpdate.mockImplementation((filter, update) => {
      if (filter.status?.$in && currentOrder.status === 'confirmed') {
        currentOrder = { ...currentOrder, status: 'cancelling' };
        return Promise.resolve(currentOrder);
      }
      if (filter.status === 'cancelling') {
        currentOrder = { ...currentOrder, status: 'cancelled' };
        return Promise.resolve(currentOrder);
      }
      return Promise.resolve(null);
    });

    let restoreStarted;
    const restoreStartedPromise = new Promise((resolve) => {
      restoreStarted = resolve;
    });
    let releaseRestore;
    inventoryService.restoreItems.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          restoreStarted();
          releaseRestore = resolve;
        }),
    );
    const first = orderService.cancelOrder(userId, orderId);
    await restoreStartedPromise;
    const duplicate = orderService.cancelOrder(userId, orderId);
    await secondReadStarted;
    releaseRestore();
    const [firstResult, duplicateResult] = await Promise.allSettled([first, duplicate]);

    expect(firstResult.status).toBe('fulfilled');
    expect(duplicateResult).toMatchObject({
      status: 'rejected',
      reason: { statusCode: 409, code: 'ORDER_CANCELLATION_IN_PROGRESS' },
    });
    expect(inventoryService.restoreItems).toHaveBeenCalledTimes(1);
  });

  it('releases the fallback claim after safely compensated inventory failures', async () => {
    session.withTransaction.mockRejectedValueOnce(
      Object.assign(new Error('transactions are not supported'), {
        code: 20,
      }),
    );
    Order.findById
      .mockImplementationOnce(() => Promise.resolve(databaseOrder()))
      .mockImplementationOnce(() => Promise.resolve(databaseOrder()));
    Order.findOneAndUpdate
      .mockResolvedValueOnce({ ...databaseOrder(), status: 'cancelling' })
      .mockResolvedValueOnce({ ...databaseOrder(), status: 'confirmed' });
    inventoryService.restoreItems.mockRejectedValueOnce(
      Object.assign(new Error('restore failed and was rolled back'), {
        code: 'INVENTORY_RESTORE_FAILED',
      }),
    );

    await expect(orderService.cancelOrder(userId, orderId)).rejects.toMatchObject({
      code: 'INVENTORY_RESTORE_FAILED',
    });
    expect(Order.findOneAndUpdate).toHaveBeenNthCalledWith(
      2,
      { _id: orderId, user: userId, status: 'cancelling' },
      {
        $set: { status: 'confirmed' },
        $unset: { cancellationPreviousStatus: 1 },
      },
      { new: true, runValidators: true },
    );
  });
});
