import type { AxiosInstance } from "axios";
import type { ApiResponse, PaginatedResponse, Product } from "../api/products";

type AdminProductHttpClient = Pick<
  AxiosInstance,
  "get" | "post" | "patch" | "delete"
>;

export function createAdminProductApi(client: AdminProductHttpClient) {
  return {
    async getProducts(page: number, limit = 10) {
      const response = await client.get<PaginatedResponse<Product[]>>(
        "/admin/products",
        { params: { page, limit } },
      );
      return response.data;
    },

    async createProduct(formData: FormData) {
      const response = await client.post<ApiResponse<Product>>(
        "/products",
        formData,
        { headers: { "Content-Type": "multipart/form-data" } },
      );
      return response.data;
    },

    async updateProduct(id: string, formData: FormData) {
      const response = await client.patch<ApiResponse<Product>>(
        `/products/${encodeURIComponent(id)}`,
        formData,
        { headers: { "Content-Type": "multipart/form-data" } },
      );
      return response.data;
    },

    async setProductStatus(id: string, isActive: boolean) {
      const response = await client.patch<ApiResponse<Product>>(
        `/admin/products/${encodeURIComponent(id)}/status`,
        { isActive },
      );
      return response.data;
    },

    async softDeleteProduct(id: string) {
      const response = await client.delete<ApiResponse<Product>>(
        `/admin/products/${encodeURIComponent(id)}`,
      );
      return response.data;
    },
  };
}
