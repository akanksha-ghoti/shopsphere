import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import axios from "axios";
import { createServer } from "vite";

const clientRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
let vite;
let createAdminProductApi;
let productFormUtils;
let adminAccess;
let ProductForm;

before(async () => {
  vite = await createServer({
    root: clientRoot,
    configFile: path.join(clientRoot, "vite.config.ts"),
    logLevel: "silent",
    server: { middlewareMode: true },
    appType: "custom",
  });
  ({ createAdminProductApi } = await vite.ssrLoadModule(
    "/src/utils/adminProductApi.ts",
  ));
  productFormUtils = await vite.ssrLoadModule("/src/utils/adminProductForm.ts");
  adminAccess = await vite.ssrLoadModule("/src/utils/adminAccess.ts");
  ({ default: ProductForm } = await vite.ssrLoadModule(
    "/src/components/admin/ProductForm.tsx",
  ));
});

after(async () => {
  await vite?.close();
});

test("loads the paginated admin product list and toggles status through admin APIs", async () => {
  const calls = [];
  const page = {
    success: true,
    data: [{ _id: "product-1", name: "Jacket", isActive: true }],
    pagination: { total: 1, page: 2, limit: 10, totalPages: 2 },
  };
  const client = {
    get: async (...args) => {
      calls.push(["get", ...args]);
      return { data: page };
    },
    patch: async (...args) => {
      calls.push(["patch", ...args]);
      return { data: { success: true, data: { _id: "product-1" } } };
    },
    post: async (...args) => {
      calls.push(["post", ...args]);
      return { data: { success: true } };
    },
    delete: async (...args) => {
      calls.push(["delete", ...args]);
      return { data: { success: true } };
    },
  };
  const adminApi = createAdminProductApi(client);

  assert.deepEqual(await adminApi.getProducts(2), page);
  await adminApi.setProductStatus("product-1", false);

  assert.deepEqual(calls[0], [
    "get",
    "/admin/products",
    { params: { page: 2, limit: 10 } },
  ]);
  assert.deepEqual(calls[1], [
    "patch",
    "/admin/products/product-1/status",
    { isActive: false },
  ]);
});

test("submits create and edit forms as multipart requests and supports soft delete", async () => {
  const calls = [];
  const client = axios.create();
  client.post = async (...args) => {
    calls.push(["post", ...args]);
    return { data: { success: true } };
  };
  client.patch = async (...args) => {
    calls.push(["patch", ...args]);
    return { data: { success: true } };
  };
  client.delete = async (...args) => {
    calls.push(["delete", ...args]);
    return { data: { success: true } };
  };
  const adminApi = createAdminProductApi(client);
  const formData = new FormData();

  await adminApi.createProduct(formData);
  await adminApi.updateProduct("product id", formData);
  await adminApi.softDeleteProduct("product-1");

  assert.equal(calls[0][1], "/products");
  assert.equal(calls[0][2], formData);
  assert.equal(calls[0][3].headers["Content-Type"], "multipart/form-data");
  assert.equal(calls[1][1], "/products/product%20id");
  assert.equal(calls[1][2], formData);
  assert.equal(calls[1][3].headers["Content-Type"], "multipart/form-data");
  assert.deepEqual(calls[2], ["delete", "/admin/products/product-1"]);
});

test("validates create/edit fields and builds multipart product data", () => {
  const invalid = productFormUtils.validateProductForm({
    name: " ",
    description: "no",
    price: "-1",
    stock: "1.5",
    category: "",
  });
  assert.deepEqual(Object.keys(invalid).sort(), [
    "category",
    "description",
    "name",
    "price",
    "stock",
  ]);

  const valid = {
    name: "  Jacket  ",
    description: "  Warm everyday jacket ",
    price: "99.5",
    stock: "0",
    category: "category-1",
  };
  assert.deepEqual(productFormUtils.validateProductForm(valid), {});
  const formData = productFormUtils.createProductFormData(valid, null);
  assert.equal(formData.get("name"), "Jacket");
  assert.equal(formData.get("description"), "Warm everyday jacket");
  assert.equal(formData.get("price"), "99.5");
  assert.equal(formData.get("stock"), "0");
  assert.equal(formData.get("category"), "category-1");
  assert.equal(formData.get("image"), null);

  const image = new File(["image-bytes"], "jacket.png", {
    type: "image/png",
  });
  const formDataWithImage = productFormUtils.createProductFormData(
    valid,
    image,
  );
  assert.equal(formDataWithImage.get("image"), image);
});

test("accepts only JPEG, PNG, and WebP files up to 2 MB", () => {
  assert.equal(
    productFormUtils.validateProductImage({ type: "image/jpeg", size: 20 }),
    null,
  );
  assert.equal(
    productFormUtils.validateProductImage({ type: "image/png", size: 20 }),
    null,
  );
  assert.equal(
    productFormUtils.validateProductImage({ type: "image/webp", size: 20 }),
    null,
  );
  assert.match(
    productFormUtils.validateProductImage({ type: "image/gif", size: 20 }),
    /JPEG, PNG, or WebP/,
  );
  assert.match(
    productFormUtils.validateProductImage({
      type: "image/png",
      size: productFormUtils.MAX_PRODUCT_IMAGE_SIZE + 1,
    }),
    /2 MB/,
  );
});

test("creates a local image preview URL for an accepted file", () => {
  const file = { type: "image/png", size: 12 };
  let previewedFile;
  const previewUrl = productFormUtils.createProductImagePreviewUrl(
    file,
    (value) => {
      previewedFile = value;
      return "blob:product-preview";
    },
  );

  assert.equal(previewedFile, file);
  assert.equal(previewUrl, "blob:product-preview");
});

test("renders existing edit values and image preview", () => {
  const product = {
    _id: "product-1",
    name: "Jacket",
    description: "Warm jacket",
    price: 99.5,
    stock: 3,
    category: { _id: "category-1", name: "Clothing", slug: "clothing" },
    images: ["https://images.example.test/jacket.png"],
  };
  const markup = renderToStaticMarkup(
    React.createElement(ProductForm, {
      product,
      categories: [product.category],
      onCancel() {},
      async onSubmit() {},
    }),
  );

  assert.match(markup, /aria-label="Edit product"/);
  assert.match(markup, /value="Jacket"/);
  assert.match(markup, /value="99\.5"/);
  assert.match(markup, /src="https:\/\/images\.example\.test\/jacket\.png"/);
  assert.match(markup, /alt="Product image preview"/);
  assert.match(markup, /accept="image\/jpeg,image\/png,image\/webp"/);
});

test("allows only administrators through the admin route decision", () => {
  assert.equal(adminAccess.getAdminRouteDecision(true, false, null), "loading");
  assert.equal(adminAccess.getAdminRouteDecision(false, false, null), "login");
  assert.equal(
    adminAccess.getAdminRouteDecision(false, true, "customer"),
    "forbidden",
  );
  assert.equal(
    adminAccess.getAdminRouteDecision(false, true, "admin"),
    "allowed",
  );
});
