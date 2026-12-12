import { axiosInstance } from '../axios';

// ==================== SHARED TYPES ====================

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
  errors?: { message: string; path: string[] }[];
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: import('../../types').Pagination;
}

// ==================== REQUEST HELPER ====================

export async function request<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH',
  url: string,
  data?: any,
  config?: any
): Promise<ApiResponse<T>> {
  try {
    const response = await axiosInstance({
      method,
      url,
      data,
      ...config,
    });

    return response.data;
  } catch (error: any) {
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
      return {
        success: false,
        message: error.response.data.message || error.response.data.error?.message || 'An error occurred',
        errors: error.response.data.error?.details,
      };
    }

    return {
      success: false,
      message: error.message || 'Network error. Please check your connection.',
    };
  }
}
