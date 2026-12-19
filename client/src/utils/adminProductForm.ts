export interface ProductFormValues {
  name: string;
  description: string;
  price: string;
  stock: string;
  category: string;
}

export type ProductFormErrors = Partial<
  Record<keyof ProductFormValues, string>
>;

export const MAX_PRODUCT_IMAGE_SIZE = 2 * 1024 * 1024;
export const PRODUCT_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export function validateProductForm(
  values: ProductFormValues,
): ProductFormErrors {
  const errors: ProductFormErrors = {};
  const price = Number(values.price);
  const stock = Number(values.stock);

  if (values.name.trim().length < 2) {
    errors.name = "Enter a product name with at least 2 characters.";
  }
  if (values.description.trim().length < 5) {
    errors.description = "Enter a description with at least 5 characters.";
  }
  if (
    !/^\d+(?:\.\d+)?$/.test(values.price.trim()) ||
    !Number.isFinite(price) ||
    price < 0
  ) {
    errors.price = "Enter a valid non-negative price.";
  }
  if (
    !/^\d+$/.test(values.stock.trim()) ||
    !Number.isInteger(stock) ||
    stock < 0
  ) {
    errors.stock = "Enter a whole number of 0 or more.";
  }
  if (!values.category) {
    errors.category = "Choose a category.";
  }

  return errors;
}

export function validateProductImage(
  file: Pick<File, "size" | "type">,
): string | null {
  if (!PRODUCT_IMAGE_TYPES.some((type) => type === file.type)) {
    return "Choose a JPEG, PNG, or WebP image.";
  }
  if (file.size > MAX_PRODUCT_IMAGE_SIZE) {
    return "Image must not exceed 2 MB.";
  }
  return null;
}

export function createProductImagePreviewUrl(
  file: File,
  createObjectUrl: (file: File) => string = URL.createObjectURL,
): string {
  return createObjectUrl(file);
}

export function createProductFormData(
  values: ProductFormValues,
  image: File | null,
): FormData {
  const formData = new FormData();
  formData.append("name", values.name.trim());
  formData.append("description", values.description.trim());
  formData.append("price", values.price);
  formData.append("stock", values.stock);
  formData.append("category", values.category);
  if (image) formData.append("image", image);
  return formData;
}
