import type { Request, Response } from 'express';

import { getBody } from '../middleware/validate.js';
import * as authService from '../services/authService.js';
import { sendData } from '../utils/apiResponse.js';
import { clearSessionCookie, setSessionCookie } from '../utils/session.js';
import type { LoginInput } from '../validators/auth.js';

export async function login(_req: Request, res: Response) {
  const input = getBody<LoginInput>(res);
  const { token, user } = await authService.login(input.email, input.password);

  // The JWT lives only in an HttpOnly cookie: JavaScript (and therefore XSS) cannot read it.
  setSessionCookie(res, token);
  sendData(res, { user });
}

export async function logout(_req: Request, res: Response) {
  clearSessionCookie(res);
  res.status(204).send();
}

export async function me(req: Request, res: Response) {
  const user = await authService.getProfile(req.user!.id);
  sendData(res, { user });
}
