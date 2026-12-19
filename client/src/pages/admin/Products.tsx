import axios from "axios";
import { useEffect, useState } from "react";
import type { Category, PaginationMetadata, Product } from "../../api/products";
import {
  createAdminProduct,
  getAdminProductCategories,
  getAdminProducts,
  setAdminProductStatus,
  softDeleteAdminProduct,
  updateAdminProduct,
} from "../../api/adminProducts";
import ProductForm from "../../components/admin/ProductForm";
import StoreHeader from "../../components/StoreHeader";

const PAGE_SIZE = 10;

const priceFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (typeof message === "string") return message;
    if (!error.response) {
      return "Could not connect to the server. Check your connection and try again.";
    }
    if (error.response.status === 401 || error.response.status === 403) {
      return "Your administrator session is no longer authorized. Sign in again.";
    }
  }
  return "The request failed. Please try again.";
}

function getCategoryName(
  category: Product["category"],
  categories: Category[],
): string {
  if (category && typeof category === "object") return category.name;
  if (typeof category === "string") {
    return categories.find((item) => item._id === category)?.name ?? "Unknown";
  }
  return "Uncategorized";
}

function ProductThumbnail({ product }: { product: Product }) {
  const image = product.images?.find(
    (url): url is string => typeof url === "string" && url.trim() !== "",
  );
  if (image) {
    return (
      <img
        src={image}
        alt=""
        loading="lazy"
        className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 bg-white object-cover"
      />
    );
  }
  return (
    <div
      role="img"
      aria-label={`No image for ${product.name}`}
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-400"
    >
      N/A
    </div>
  );
}

export default function AdminProducts() {
  const [page, setPage] = useState(1);
  const [categoriesRetry, setCategoriesRetry] = useState(0);
  const [mutationError, setMutationError] = useState("");
  const [notice, setNotice] = useState("");
  const [mutating, setMutating] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | undefined>();
  const [reloadKey, setReloadKey] = useState(0);
  const [productState, setProductState] = useState<{
    key: string;
    loaded: boolean;
    products: Product[];
    pagination: PaginationMetadata | null;
    error: string;
  }>({
    key: "",
    loaded: false,
    products: [],
    pagination: null,
    error: "",
  });
  const [categoryState, setCategoryState] = useState<{
    key: number;
    loaded: boolean;
    categories: Category[];
    error: string;
  }>({ key: -1, loaded: false, categories: [], error: "" });
  const productRequestKey = `${page}:${reloadKey}`;
  const products =
    productState.key === productRequestKey ? productState.products : [];
  const pagination =
    productState.key === productRequestKey ? productState.pagination : null;
  const error =
    productState.key === productRequestKey ? productState.error : "";
  const loading =
    productState.key !== productRequestKey || !productState.loaded;
  const categories =
    categoryState.key === categoriesRetry ? categoryState.categories : [];
  const categoriesError =
    categoryState.key === categoriesRetry ? categoryState.error : "";
  const categoriesLoading =
    categoryState.key !== categoriesRetry || !categoryState.loaded;

  useEffect(() => {
    let active = true;
    async function loadProducts() {
      const key = `${page}:${reloadKey}`;
      try {
        const result = await getAdminProducts(page, PAGE_SIZE);
        if (!active) return;
        if (page > Math.max(result.pagination.totalPages, 1)) {
          setPage(Math.max(result.pagination.totalPages, 1));
          return;
        }
        setProductState({
          key,
          loaded: true,
          products: result.data,
          pagination: result.pagination,
          error: "",
        });
      } catch (requestError) {
        if (active) {
          setProductState({
            key,
            loaded: true,
            products: [],
            pagination: null,
            error: getErrorMessage(requestError),
          });
        }
      }
    }
    void loadProducts();
    return () => {
      active = false;
    };
  }, [page, reloadKey]);

  useEffect(() => {
    let active = true;
    async function loadCategories() {
      try {
        const result = await getAdminProductCategories();
        if (active) {
          setCategoryState({
            key: categoriesRetry,
            loaded: true,
            categories: result,
            error: "",
          });
        }
      } catch (requestError) {
        if (active) {
          setCategoryState({
            key: categoriesRetry,
            loaded: true,
            categories: [],
            error: getErrorMessage(requestError),
          });
        }
      }
    }
    void loadCategories();
    return () => {
      active = false;
    };
  }, [categoriesRetry]);

  async function runMutation(action: () => Promise<unknown>, message: string) {
    setMutating(true);
    setMutationError("");
    setNotice("");
    try {
      await action();
      setNotice(message);
      setReloadKey((key) => key + 1);
    } catch (requestError) {
      setMutationError(getErrorMessage(requestError));
    } finally {
      setMutating(false);
    }
  }

  function openCreateForm() {
    setEditingProduct(undefined);
    setFormOpen(true);
    setMutationError("");
    setNotice("");
  }

  function openEditForm(product: Product) {
    setEditingProduct(product);
    setFormOpen(true);
    setMutationError("");
    setNotice("");
  }

  async function handleProductSubmit(formData: FormData, product?: Product) {
    if (product) {
      await updateAdminProduct(product._id, formData);
    } else {
      await createAdminProduct(formData);
    }
    setFormOpen(false);
    setEditingProduct(undefined);
    setNotice(product ? "Product updated." : "Product created.");
    setReloadKey((key) => key + 1);
  }

  function handleDelete(product: Product) {
    const confirmed = window.confirm(
      `Soft-delete "${product.name}"? It will be hidden from the catalog.`,
    );
    if (!confirmed) return;
    void runMutation(
      () => softDeleteAdminProduct(product._id),
      `${product.name} was soft-deleted.`,
    );
  }

  const canCreate =
    !categoriesLoading && !categoriesError && categories.length > 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <StoreHeader />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <section className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 text-sm font-bold uppercase tracking-[0.16em] text-indigo-600">
              Administration
            </p>
            <h1 className="m-0 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
              Product management
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Create, update, activate, and soft-delete catalog products.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateForm}
            disabled={!canCreate}
            className="rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add product
          </button>
        </section>

        {categoriesError && (
          <div
            className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
            role="alert"
          >
            <p>Categories could not be loaded. {categoriesError}</p>
            <button
              type="button"
              onClick={() => setCategoriesRetry((retry) => retry + 1)}
              className="font-semibold underline underline-offset-2"
            >
              Retry categories
            </button>
          </div>
        )}
        {!categoriesLoading && !categoriesError && categories.length === 0 && (
          <p className="mb-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
            Add a category before creating products.
          </p>
        )}
        {mutationError && (
          <div
            className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
            role="alert"
          >
            {mutationError}
          </div>
        )}
        {notice && (
          <p
            className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
            role="status"
          >
            {notice}
          </p>
        )}

        <section
          aria-label="Managed products"
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
        >
          {error ? (
            <div className="px-6 py-12 text-center" role="alert">
              <h2 className="text-lg font-bold text-slate-900">
                Products could not be loaded
              </h2>
              <p className="mt-2 text-sm text-slate-600">{error}</p>
              <button
                type="button"
                onClick={() => setReloadKey((key) => key + 1)}
                className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Retry
              </button>
            </div>
          ) : loading ? (
            <div
              className="px-6 py-14 text-center text-sm text-slate-600"
              role="status"
              aria-label="Loading products"
            >
              Loading products...
            </div>
          ) : products.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <h2 className="text-lg font-bold text-slate-900">
                No products to manage
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Add a product to get started.
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th scope="col" className="px-5 py-4">
                        Product
                      </th>
                      <th scope="col" className="px-5 py-4">
                        Price
                      </th>
                      <th scope="col" className="px-5 py-4">
                        Category
                      </th>
                      <th scope="col" className="px-5 py-4">
                        Stock
                      </th>
                      <th scope="col" className="px-5 py-4">
                        Status
                      </th>
                      <th scope="col" className="px-5 py-4 text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {products.map((product) => {
                      const isActive = product.isActive !== false;
                      return (
                        <tr key={product._id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-4">
                            <div className="flex min-w-56 items-center gap-3">
                              <ProductThumbnail product={product} />
                              <span className="max-w-64 font-semibold text-slate-900">
                                {product.name}
                              </span>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-5 py-4 font-medium">
                            {priceFormatter.format(product.price)}
                          </td>
                          <td className="px-5 py-4">
                            {getCategoryName(product.category, categories)}
                          </td>
                          <td className="px-5 py-4">{product.stock ?? 0}</td>
                          <td className="px-5 py-4">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                                isActive
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {isActive ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  void runMutation(
                                    () =>
                                      setAdminProductStatus(
                                        product._id,
                                        !isActive,
                                      ),
                                    `${product.name} is now ${isActive ? "inactive" : "active"}.`,
                                  )
                                }
                                disabled={mutating}
                                aria-label={`${isActive ? "Deactivate" : "Activate"} ${product.name}`}
                                className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50"
                              >
                                {isActive ? "Deactivate" : "Activate"}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditForm(product)}
                                disabled={mutating}
                                aria-label={`Edit ${product.name}`}
                                className="rounded-md border border-indigo-200 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(product)}
                                disabled={mutating}
                                aria-label={`Delete ${product.name}`}
                                className="rounded-md border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {pagination && pagination.totalPages > 1 && (
                <nav
                  aria-label="Admin product pagination"
                  className="flex flex-wrap items-center justify-center gap-4 border-t border-slate-200 px-4 py-4"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setPage((current) => Math.max(1, current - 1))
                    }
                    disabled={page <= 1 || mutating}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="text-sm text-slate-600" aria-live="polite">
                    Page {pagination.page} of {pagination.totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPage((current) =>
                        Math.min(pagination.totalPages, current + 1),
                      )
                    }
                    disabled={page >= pagination.totalPages || mutating}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40"
                  >
                    Next
                  </button>
                </nav>
              )}
            </>
          )}
        </section>
      </main>

      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/50 p-4 sm:items-center"
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-form-title"
            className="my-4 w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
          >
            <div className="mb-5">
              <h2
                id="product-form-title"
                className="text-xl font-bold text-slate-950"
              >
                {editingProduct ? "Edit product" : "Add a product"}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Product details and image files are validated before submission.
              </p>
            </div>
            <ProductForm
              key={editingProduct?._id ?? "new-product"}
              categories={categories}
              product={editingProduct}
              onCancel={() => setFormOpen(false)}
              onSubmit={handleProductSubmit}
            />
          </section>
        </div>
      )}
    </div>
  );
}
