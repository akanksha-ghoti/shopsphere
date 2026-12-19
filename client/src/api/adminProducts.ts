import api from "../services/api";
import type { Category } from "./products";
import { getAllCategories } from "./products";
import { createAdminProductApi } from "../utils/adminProductApi";

const adminProductApi = createAdminProductApi(api);

export async function getAdminProductCategories(): Promise<Category[]> {
  return getAllCategories();
}

export const getAdminProducts = adminProductApi.getProducts;
export const createAdminProduct = adminProductApi.createProduct;
export const updateAdminProduct = adminProductApi.updateProduct;
export const setAdminProductStatus = adminProductApi.setProductStatus;
export const softDeleteAdminProduct = adminProductApi.softDeleteProduct;
