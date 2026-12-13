import { api } from '@/lib/api';
import type { User } from '@/types/api';

export async function login(email: string, password: string): Promise<User> {
  const { data } = await api<{ user: User }>('/auth/login', {
    method: 'POST',
    json: { email, password },
  });
  return data.user;
}

export async function logout(): Promise<void> {
  await api<void>('/auth/logout', { method: 'POST' });
}

export async function fetchMe(): Promise<User> {
  const { data } = await api<{ user: User }>('/auth/me');
  return data.user;
}
