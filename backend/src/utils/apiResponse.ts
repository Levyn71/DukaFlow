import type { Response } from 'express';

export type PaginationMeta = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

/** Success responses always use `{ data, meta? }`. */
export function sendData<T>(
  res: Response,
  data: T,
  statusCode = 200,
  meta?: PaginationMeta,
): void {
  res.status(statusCode).json(meta ? { data, meta } : { data });
}
