jest.mock('../src/models/Product', () => ({
  findOneAndUpdate: jest.fn(),
}));

const Product = require('../src/models/Product');
const inventoryService = require('../src/services/inventory.service');

const productId = '1123456789abcdef01234567';
const variantId = '2123456789abcdef01234567';

describe('Inventory service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('deducts product stock with an atomic non-negative stock condition', async () => {
    Product.findOneAndUpdate.mockResolvedValue({ _id: productId });

    await inventoryService.deductItems([{ product: productId, quantity: 2 }]);

    expect(Product.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: productId, isActive: true, stock: { $gte: 2 } },
      { $inc: { stock: -2 } },
      { new: true, runValidators: true },
    );
  });

  it('deducts variant stock atomically and passes the transaction session', async () => {
    const session = {};
    Product.findOneAndUpdate.mockResolvedValue({ _id: productId });

    await inventoryService.deductItems(
      [{ product: productId, variant: { id: variantId }, quantity: 1 }],
      { session },
    );

    expect(Product.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: productId,
        isActive: true,
        variants: { $elemMatch: { _id: variantId, stock: { $gte: 1 } } },
      },
      { $inc: { 'variants.$.stock': -1 } },
      { new: true, runValidators: true, session },
    );
  });

  it('rejects insufficient stock without decrementing below zero', async () => {
    Product.findOneAndUpdate.mockResolvedValue(null);

    await expect(
      inventoryService.deductItems([{ product: productId, quantity: 1 }]),
    ).rejects.toMatchObject({ statusCode: 409, code: 'INSUFFICIENT_STOCK' });
    expect(Product.findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it('restores previously reserved items if a later item cannot be reserved', async () => {
    Product.findOneAndUpdate
      .mockResolvedValueOnce({ _id: productId })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ _id: productId });

    await expect(
      inventoryService.deductItems([
        { product: productId, quantity: 1 },
        { product: '3123456789abcdef01234567', quantity: 1 },
      ]),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });

    expect(Product.findOneAndUpdate).toHaveBeenNthCalledWith(
      3,
      { _id: productId, isActive: true },
      { $inc: { stock: 1 } },
      { new: true, runValidators: true },
    );
  });

  it('restores product and variant quantities using atomic increments', async () => {
    const session = {};
    Product.findOneAndUpdate.mockResolvedValue({ _id: productId });

    await inventoryService.restoreItems(
      [
        { product: productId, quantity: 2 },
        { product: productId, variant: { id: variantId }, quantity: 3 },
      ],
      { session },
    );

    expect(Product.findOneAndUpdate).toHaveBeenNthCalledWith(
      1,
      { _id: productId, isActive: true },
      { $inc: { stock: 2 } },
      { new: true, runValidators: true, session },
    );
    expect(Product.findOneAndUpdate).toHaveBeenNthCalledWith(
      2,
      {
        _id: productId,
        isActive: true,
        variants: { $elemMatch: { _id: variantId } },
      },
      { $inc: { 'variants.$.stock': 3 } },
      { new: true, runValidators: true, session },
    );
  });

  it('compensates earlier restorations when a later item cannot be restored', async () => {
    Product.findOneAndUpdate
      .mockResolvedValueOnce({ _id: productId })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ _id: productId });

    await expect(
      inventoryService.restoreItems([
        { product: productId, quantity: 2 },
        { product: '3123456789abcdef01234567', quantity: 1 },
      ]),
    ).rejects.toMatchObject({ code: 'INVENTORY_RESTORE_FAILED' });

    expect(Product.findOneAndUpdate).toHaveBeenNthCalledWith(
      3,
      { _id: productId, isActive: true, stock: { $gte: 2 } },
      { $inc: { stock: -2 } },
      { new: true, runValidators: true },
    );
  });

  it('allows only one concurrent purchase of the last available unit', async () => {
    let remainingStock = 1;
    Product.findOneAndUpdate.mockImplementation(async (filter, update) => {
      if (filter.stock && remainingStock < filter.stock.$gte) {
        return null;
      }
      remainingStock += update.$inc.stock;
      return { _id: filter._id, stock: remainingStock };
    });

    const purchases = await Promise.allSettled([
      inventoryService.deductItems([{ product: productId, quantity: 1 }]),
      inventoryService.deductItems([{ product: productId, quantity: 1 }]),
    ]);

    expect(purchases.filter((purchase) => purchase.status === 'fulfilled')).toHaveLength(1);
    expect(purchases.filter((purchase) => purchase.status === 'rejected')).toHaveLength(1);
    expect(purchases.find((purchase) => purchase.status === 'rejected').reason).toMatchObject({
      code: 'INSUFFICIENT_STOCK',
    });
    expect(remainingStock).toBe(0);
    expect(Product.findOneAndUpdate).toHaveBeenCalledTimes(2);
  });
});
