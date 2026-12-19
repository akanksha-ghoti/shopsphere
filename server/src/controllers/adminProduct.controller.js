const Product = require('../models/Product');
const AppError = require('../utils/AppError');
const { successResponse } = require('../utils/apiResponse');

function getAdminUid(req) {
  if (typeof req.user?.uid !== 'string' || !req.user.uid.trim()) {
    throw new AppError('Verified administrator identity is unavailable', 401);
  }
  return req.user.uid;
}

async function getAdminProducts(req, res, next) {
  try {
    const { page, limit, isActive } = req.validatedData.query;
    const filter = { isDeleted: { $ne: true } };
    if (isActive !== undefined) filter.isActive = isActive;

    const skip = (page - 1) * limit;
    const [products, total] = await Promise.all([
      Product.find(filter)
        .populate('category', 'name slug')
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit),
      Product.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Admin products fetched successfully',
      data: products,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function updateProductStatus(req, res, next) {
  try {
    const { id } = req.validatedData.params;
    const { isActive } = req.validatedData.body;
    const product = await Product.findOneAndUpdate(
      { _id: id, isDeleted: { $ne: true } },
      { $set: { isActive, updatedBy: getAdminUid(req) } },
      { new: true, runValidators: true },
    );

    if (!product) {
      const exists = await Product.exists({ _id: id });
      if (!exists) throw new AppError('Product not found', 404);
      throw new AppError('Deleted products cannot be updated', 409);
    }

    return successResponse(res, product, 'Product status updated successfully');
  } catch (error) {
    return next(error);
  }
}

async function bulkUpdateProductStatus(req, res, next) {
  try {
    const { productIds, isActive } = req.validatedData.body;
    const uid = getAdminUid(req);
    const products = await Product.find({ _id: { $in: productIds } }).select('_id isDeleted');
    const eligibleIds = products
      .filter((product) => product.isDeleted !== true)
      .map((product) => product._id);
    const knownIds = new Set(products.map((product) => String(product._id).toLowerCase()));
    const eligibleIdSet = new Set(eligibleIds.map((id) => String(id).toLowerCase()));
    const skippedProductIds = productIds.filter(
      (id) => !knownIds.has(id.toLowerCase()) || !eligibleIdSet.has(id.toLowerCase()),
    );

    const result =
      eligibleIds.length > 0
        ? await Product.updateMany(
            { _id: { $in: eligibleIds }, isDeleted: { $ne: true } },
            { $set: { isActive, updatedBy: uid } },
          )
        : { matchedCount: 0, modifiedCount: 0 };

    return successResponse(
      res,
      {
        requestedCount: productIds.length,
        matchedCount: result.matchedCount ?? result.n ?? 0,
        modifiedCount: result.modifiedCount ?? result.nModified ?? 0,
        skippedProductIds,
      },
      'Bulk product status update completed',
    );
  } catch (error) {
    return next(error);
  }
}

async function softDeleteProduct(req, res, next) {
  try {
    const { id } = req.validatedData.params;
    const product = await Product.findOneAndUpdate(
      { _id: id, isDeleted: { $ne: true } },
      {
        $set: {
          isActive: false,
          isDeleted: true,
          updatedBy: getAdminUid(req),
        },
      },
      { new: true, runValidators: true },
    );

    if (!product) {
      const exists = await Product.exists({ _id: id });
      if (!exists) throw new AppError('Product not found', 404);
      throw new AppError('Product has already been deleted', 409);
    }

    return successResponse(res, product, 'Product soft-deleted successfully');
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  bulkUpdateProductStatus,
  getAdminProducts,
  softDeleteProduct,
  updateProductStatus,
};
