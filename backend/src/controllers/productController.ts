import type { Request, Response } from 'express';

import { getBody, getParams, getQuery } from '../middleware/validate.js';
import * as productService from '../services/productService.js';
import { sendData } from '../utils/apiResponse.js';
import type {
  CreateProductInput,
  ListProductsQuery,
  UpdateProductInput,
} from '../validators/product.js';

export async function list(_req: Request, res: Response) {
  const query = getQuery<ListProductsQuery>(res);
  const { items, meta } = await productService.listProducts(query);
  sendData(res, items, 200, meta);
}

export async function getById(_req: Request, res: Response) {
  const { id } = getParams<{ id: string }>(res);
  sendData(res, await productService.getProduct(id));
}

export async function create(req: Request, res: Response) {
  const input = getBody<CreateProductInput>(res);
  sendData(res, await productService.createProduct(input, req.user!.id), 201);
}

export async function update(_req: Request, res: Response) {
  const { id } = getParams<{ id: string }>(res);
  const input = getBody<UpdateProductInput>(res);
  sendData(res, await productService.updateProduct(id, input));
}

export async function archive(_req: Request, res: Response) {
  const { id } = getParams<{ id: string }>(res);
  sendData(res, await productService.archiveProduct(id));
}
