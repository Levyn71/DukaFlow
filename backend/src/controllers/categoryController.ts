import type { Request, Response } from 'express';

import { getBody, getParams, getQuery } from '../middleware/validate.js';
import * as categoryService from '../services/categoryService.js';
import { sendData } from '../utils/apiResponse.js';
import type {
  CreateCategoryInput,
  ListCategoriesQuery,
  UpdateCategoryInput,
} from '../validators/category.js';

export async function list(_req: Request, res: Response) {
  const query = getQuery<ListCategoriesQuery>(res);
  const { items, meta } = await categoryService.listCategories(query);
  sendData(res, items, 200, meta);
}

export async function getById(_req: Request, res: Response) {
  const { id } = getParams<{ id: string }>(res);
  sendData(res, await categoryService.getCategory(id));
}

export async function create(_req: Request, res: Response) {
  const input = getBody<CreateCategoryInput>(res);
  sendData(res, await categoryService.createCategory(input), 201);
}

export async function update(_req: Request, res: Response) {
  const { id } = getParams<{ id: string }>(res);
  const input = getBody<UpdateCategoryInput>(res);
  sendData(res, await categoryService.updateCategory(id, input));
}

export async function remove(_req: Request, res: Response) {
  const { id } = getParams<{ id: string }>(res);
  await categoryService.deleteCategory(id);
  res.status(204).send();
}
