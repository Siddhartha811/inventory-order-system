import { api, refreshAccessToken, setAccessToken } from "./client";
import type { ApiSuccess, User } from "../types/api";

export async function login(email: string, password: string): Promise<User> {
  const { data } = await api.post<ApiSuccess<{ accessToken: string; user: User }>>("/auth/login", {
    email,
    password,
  });
  setAccessToken(data.data.accessToken);
  return data.data.user;
}

export async function restoreSession(): Promise<User | null> {
  try {
    await refreshAccessToken();
    const { data } = await api.get<ApiSuccess<User>>("/auth/me");
    return data.data;
  } catch {
    setAccessToken(null);
    return null;
  }
}

export async function logout(): Promise<void> {
  try {
    await api.post("/auth/logout");
  } finally {
    setAccessToken(null);
  }
}
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const { data } = await api.post<ApiSuccess<{ accessToken: string }>>("/auth/change-password", {
    currentPassword,
    newPassword,
  });
  setAccessToken(data.data.accessToken);
}
