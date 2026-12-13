import { api, apiGet, buildQuery } from '@/lib/api';
import type { Role, User } from '@/types/api';

export type UserListParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  role?: Role;
};

export function listUsers(params: UserListParams = {}, signal?: AbortSignal) {
  return apiGet<User[]>(`/users${buildQuery(params)}`, signal);
}

export async function createUser(payload: {
  name: string;
  email: string;
  password: string;
  role: Role;
}): Promise<User> {
  const { data } = await api<User>('/users', { method: 'POST', json: payload });
  return data;
}

export async function updateUser(
  id: string,
  payload: { name?: string; role?: Role; isActive?: boolean },
): Promise<User> {
  const { data } = await api<User>(`/users/${id}`, { method: 'PATCH', json: payload });
  return data;
}

export async function deleteUser(
  id: string,
): Promise<{ id: string; deleted: boolean; deactivated: boolean; message?: string }> {
  const { data } = await api<{
    id: string;
    deleted: boolean;
    deactivated: boolean;
    message?: string;
  }>(`/users/${id}`, { method: 'DELETE' });
  return data;
}
