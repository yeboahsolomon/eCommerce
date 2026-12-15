import type { AxiosError, AxiosRequestConfig } from 'axios';
import { axiosInstance } from '../axios';

// ==================== SHARED TYPES ====================

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
  errors?: { message: string; path: string[] }[];
  /** HTTP status of a failed request; absent when the server couldn't be reached. */
  status?: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: import('../../types').Pagination;
}

// ==================== REQUEST HELPER ====================

/** Error body the backend sends: `error` is either a string or `{ message, details }`. */
interface ApiErrorBody {
  message?: string;
  error?: string | { message?: string; details?: ApiResponse<never>['errors'] };
}

export async function request<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH',
  url: string,
  data?: unknown,
  config?: AxiosRequestConfig
): Promise<ApiResponse<T>> {
  try {
    const response = await axiosInstance({
      method,
      url,
      data,
      ...config,
    });

    return response.data;
  } catch (err) {
    const error = err as AxiosError<ApiErrorBody>;
    // Only log unexpected failures. 4xx answers (validation, auth, not found,
    // conflicts) are returned to the caller, which shows them to the user, so
    // logging them would only add console noise and the Next dev overlay.
    const status: number | undefined = error.response?.status;
    const isNetworkError = !error.response && (error.code === 'ERR_NETWORK' || error.message === 'Network Error');
    const isClientError = status !== undefined && status >= 400 && status < 500;

    if (!isNetworkError && !isClientError) {
      console.error('API Error:', error);
    }

    if (error.response) {
      const body = error.response.data ?? {};
      const detail = typeof body.error === 'string' ? { message: body.error } : body.error;
      return {
        success: false,
        message: body.message || detail?.message || 'An error occurred',
        errors: typeof body.error === 'object' ? body.error.details : undefined,
        status,
      };
    }

    return {
      success: false,
      message: error.message || 'Network error. Please check your connection.',
    };
  }
}
