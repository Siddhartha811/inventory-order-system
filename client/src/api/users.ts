import { api } from "./client";
import type { ApiSuccess, PageMeta, Role, User } from "../types/api";
import type { ManagedUser } from "../types/user";

export interface ListUsersParams {
  page: number;
  limit: number;
  search?: string;
  role?: Role;
  isActive?: boolean;
}

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role: Role;
}

export async function listUsers(params: ListUsersParams) {
  const { data } = await api.get<ApiSuccess<ManagedUser[]>>("/users", { params });
  return { items: data.data, meta: data.meta as PageMeta };
}

export async function updateUser(id: string, input: { role?: Role; isActive?: boolean }) {
  const { data } = await api.patch<ApiSuccess<ManagedUser>>(`/users/${id}`, input);
  return data.data;
}

export async function createUser(input: CreateUserInput) {
  const { data } = await api.post<ApiSuccess<User>>("/auth/register", input);
  return data.data;
}