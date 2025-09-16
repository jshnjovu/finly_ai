import { api } from '@/lib/api';
import { Message } from './types';

export interface ChatHistoryResult {
  success: boolean;
  data?: {
    session: { id: string };
    messages: Array<{
      id: string;
      role: 'user' | 'assistant' | 'system';
      content: string;
      has_confirmation: boolean;
      pending_action: unknown;
      is_error: boolean;
      error_details: string | null;
      created_at: string;
      message_order: number;
    }>;
  };
  error?: string;
}

export interface SaveChatResult {
  success: boolean;
  error?: string;
}

export interface ClearChatResult {
  success: boolean;
  error?: string;
}

/**
 * Load chat history from database
 */
export async function loadChatHistory(companyId: string, userId: string): Promise<ChatHistoryResult> {
  try {
    const response = await api.get(`/api/ai/chat/history?companyId=${companyId}&userId=${userId}`);
    const data = await response.json();

    if (!response.ok) {
      return {
        success: false,
        error: data.error || 'Failed to load chat history'
      };
    }

    return {
      success: true,
      data: data
    };
  } catch (error) {
    console.error('Error loading chat history:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

/**
 * Save chat state to database
 */
export async function saveChatState(companyId: string, userId: string, messages: Message[]): Promise<SaveChatResult> {
  try {
    const response = await api.post('/api/ai/chat/history', {
      companyId,
      userId,
      messages
    });
    const data = await response.json();

    if (!response.ok) {
      return {
        success: false,
        error: data.error || 'Failed to save chat state'
      };
    }

    return {
      success: true
    };
  } catch (error) {
    console.error('Error saving chat state:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

/**
 * Clear chat session from database
 */
export async function clearChatSession(sessionId: string): Promise<ClearChatResult> {
  try {
    const response = await api.delete(`/api/ai/chat/history/${sessionId}`);
    const data = await response.json();

    if (!response.ok) {
      return {
        success: false,
        error: data.error || 'Failed to clear chat session'
      };
    }

    return {
      success: true
    };
  } catch (error) {
    console.error('Error clearing chat session:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
} 