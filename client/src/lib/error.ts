import axios from "axios";
import type { ApiErrorBody } from "../types/api";

export function getErrorMessage(err: unknown): string {
  if (axios.isAxiosError<ApiErrorBody>(err)) {
    if (err.response?.data?.error?.message) return err.response.data.error.message;
    if (err.code === "ERR_NETWORK") return "Cannot reach the server";
    return err.message;
  }
  return err instanceof Error ? err.message : "Something went wrong";
}