import type { Request, Response } from 'express';

import { getBody, getParams, getQuery } from '../middleware/validate.js';
import * as userService from '../services/userService.js';
import { sendData } from '../utils/apiResponse.js';
import type { CreateUserInput, ListUsersQuery, UpdateUserInput } from '../validators/user.js';

export async function list(_req: Request, res: Response) {
  const query = getQuery<ListUsersQuery>(res);
  const { items, meta } = await userService.listUsers(query);
  sendData(res, items, 200, meta);
}

export async function create(_req: Request, res: Response) {
  const input = getBody<CreateUserInput>(res);
  sendData(res, await userService.createUser(input), 201);
}

export async function update(req: Request, res: Response) {
  const { id } = getParams<{ id: string }>(res);
  const input = getBody<UpdateUserInput>(res);
  sendData(res, await userService.updateUser(id, input, req.user!.id));
}

export async function remove(req: Request, res: Response) {
  const { id } = getParams<{ id: string }>(res);
  sendData(res, await userService.deleteUser(id, req.user!.id));
}
