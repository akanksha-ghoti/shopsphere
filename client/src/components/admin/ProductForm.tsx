import axios from "axios";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ChangeEvent,
} from "react";
import type { Category, Product } from "../../api/products";
import {
  createProductFormData,
  createProductImagePreviewUrl,
  type ProductFormErrors,
  type ProductFormValues,
  validateProductForm,
  validateProductImage,
} from "../../utils/adminProductForm";

interface ProductFormProps {
  categories: Category[];
  product?: Product;
  onCancel: () => void;
  onSubmit: (formData: FormData, product?: Product) => Promise<void>;
}

const fieldClassName =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

function getCategoryId(category: Product["category"]): string {
  if (typeof category === "string") return category;
  return category?._id ?? "";
}

function getRequestError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (typeof message === "string") return message;
    if (!error.response) {
      return "Could not connect to the server. Check your connection and try again.";
    }
  }
  return "The product could not be saved. Please try again.";
}

export default function ProductForm({
  categories,
  product,
  onCancel,
  onSubmit,
}: ProductFormProps) {
  const currentImage = product?.images?.find(
    (url): url is string => typeof url === "string" && url.trim() !== "",
  );
  const [values, setValues] = useState<ProductFormValues>(() => ({
    name: product?.name ?? "",
    description: product?.description ?? "",
    price: product ? String(product.price) : "",
    stock: product?.stock === undefined ? "" : String(product.stock),
    category: getCategoryId(product?.category),
  }));
  const [image, setImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(
    () => currentImage ?? null,
  );
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const [imageError, setImageError] = useState("");
  const [requestError, setRequestError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const localPreviewUrl = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (localPreviewUrl.current) {
        URL.revokeObjectURL(localPreviewUrl.current);
      }
    };
  }, []);

  function clearLocalPreview() {
    if (localPreviewUrl.current) {
      URL.revokeObjectURL(localPreviewUrl.current);
      localPreviewUrl.current = null;
    }
  }

  function updateField<Key extends keyof ProductFormValues>(
    key: Key,
    value: ProductFormValues[Key],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setRequestError("");
  }

  function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0] ?? null;
    setImageError("");
    setRequestError("");
    if (!file) {
      clearLocalPreview();
      setImage(null);
      setPreviewUrl(currentImage ?? null);
      return;
    }

    const validationError = validateProductImage(file);
    if (validationError) {
      clearLocalPreview();
      setImage(null);
      setPreviewUrl(currentImage ?? null);
      setImageError(validationError);
      event.currentTarget.value = "";
      return;
    }
    clearLocalPreview();
    const objectUrl = createProductImagePreviewUrl(file);
    localPreviewUrl.current = objectUrl;
    setPreviewUrl(objectUrl);
    setImage(file);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRequestError("");
    const validationErrors = validateProductForm(values);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0 || imageError) return;

    setSubmitting(true);
    try {
      await onSubmit(createProductFormData(values, image), product);
    } catch (error) {
      setRequestError(getRequestError(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={product ? "Edit product" : "Create product"}
      className="space-y-5"
      noValidate
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
          Product name
          <input
            name="name"
            value={values.name}
            onChange={(event) => updateField("name", event.target.value)}
            required
            minLength={2}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? "product-name-error" : undefined}
            className={fieldClassName}
          />
          {errors.name && (
            <span id="product-name-error" className="mt-1 block text-rose-700">
              {errors.name}
            </span>
          )}
        </label>

        <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
          Description
          <textarea
            name="description"
            value={values.description}
            onChange={(event) => updateField("description", event.target.value)}
            required
            minLength={5}
            rows={4}
            aria-invalid={Boolean(errors.description)}
            aria-describedby={
              errors.description ? "product-description-error" : undefined
            }
            className={fieldClassName}
          />
          {errors.description && (
            <span
              id="product-description-error"
              className="mt-1 block text-rose-700"
            >
              {errors.description}
            </span>
          )}
        </label>

        <label className="text-sm font-semibold text-slate-700">
          Price (INR)
          <input
            name="price"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            value={values.price}
            onChange={(event) => updateField("price", event.target.value)}
            required
            aria-invalid={Boolean(errors.price)}
            aria-describedby={errors.price ? "product-price-error" : undefined}
            className={fieldClassName}
          />
          {errors.price && (
            <span id="product-price-error" className="mt-1 block text-rose-700">
              {errors.price}
            </span>
          )}
        </label>

        <label className="text-sm font-semibold text-slate-700">
          Stock
          <input
            name="stock"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={values.stock}
            onChange={(event) => updateField("stock", event.target.value)}
            required
            aria-invalid={Boolean(errors.stock)}
            aria-describedby={errors.stock ? "product-stock-error" : undefined}
            className={fieldClassName}
          />
          {errors.stock && (
            <span id="product-stock-error" className="mt-1 block text-rose-700">
              {errors.stock}
            </span>
          )}
        </label>

        <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
          Category
          <select
            name="category"
            value={values.category}
            onChange={(event) => updateField("category", event.target.value)}
            required
            aria-invalid={Boolean(errors.category)}
            aria-describedby={
              errors.category ? "product-category-error" : undefined
            }
            className={fieldClassName}
          >
            <option value="">Choose a category</option>
            {categories.map((category) => (
              <option key={category._id} value={category._id}>
                {category.name}
              </option>
            ))}
          </select>
          {errors.category && (
            <span
              id="product-category-error"
              className="mt-1 block text-rose-700"
            >
              {errors.category}
            </span>
          )}
        </label>
      </div>

      <div>
        <label className="block text-sm font-semibold text-slate-700">
          Product image (optional)
          <input
            name="image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleImageChange}
            className="mt-2 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:font-semibold file:text-indigo-700"
          />
        </label>
        <p className="mt-1 text-xs text-slate-500">
          JPEG, PNG, or WebP up to 2 MB.
        </p>
        {imageError && (
          <p className="mt-2 text-sm text-rose-700" role="alert">
            {imageError}
          </p>
        )}
        {previewUrl && (
          <div className="mt-3">
            <img
              src={previewUrl}
              alt="Product image preview"
              className="h-28 w-28 rounded-lg border border-slate-200 object-cover"
            />
          </div>
        )}
      </div>

      {requestError && (
        <p
          className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800"
          role="alert"
        >
          {requestError}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-4">
        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting || categories.length === 0}
          className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting
            ? "Saving..."
            : product
              ? "Save changes"
              : "Create product"}
        </button>
      </div>
    </form>
  );
}
