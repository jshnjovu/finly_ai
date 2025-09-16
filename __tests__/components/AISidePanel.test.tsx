import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import AISidePanel from '@/components/AISidePanel';
import { useAIStore } from '@/zustand/aiStore';
import { usePayeesStore } from '@/zustand/payeesStore';
import { useCategoriesStore } from '@/zustand/categoriesStore';

// Mock the stores
jest.mock('@/zustand/aiStore');
jest.mock('@/zustand/payeesStore');
jest.mock('@/zustand/categoriesStore');
jest.mock('@/lib/api');

const mockUseAIStore = useAIStore as jest.MockedFunction<typeof useAIStore>;
const mockUsePayeesStore = usePayeesStore as jest.MockedFunction<typeof usePayeesStore>;
const mockUseCategoriesStore = useCategoriesStore as jest.MockedFunction<typeof useCategoriesStore>;

// Mock the API
const mockApi = {
  post: jest.fn()
};
jest.mock('@/lib/api', () => ({
  api: mockApi
}));

describe('AISidePanel Component', () => {
  const mockAddMessage = jest.fn();
  const mockSetPanelOpen = jest.fn();
  const mockSetPayees = jest.fn();
  const mockSetCategories = jest.fn();
  const mockHighlightPayee = jest.fn();
  const mockHighlightCategory = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Setup default mock implementations
    mockUseAIStore.mockReturnValue({
      isPanelOpen: true,
      setPanelOpen: mockSetPanelOpen,
      messages: [],
      addMessage: mockAddMessage
    });

    mockUsePayeesStore.mockReturnValue({
      setPayees: mockSetPayees,
      highlightPayee: mockHighlightPayee
    });

    mockUseCategoriesStore.mockReturnValue({
      setCategories: mockSetCategories,
      highlightCategory: mockHighlightCategory
    });

    // Mock window.aiDownloadFunction
    (window as any).aiDownloadFunction = jest.fn();
  });

  test('renders AI Assistant panel when open', () => {
    render(<AISidePanel />);
    
    expect(screen.getByText('AI Assistant')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Ask me anything...')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument();
  });

  test('does not render when panel is closed', () => {
    mockUseAIStore.mockReturnValue({
      isPanelOpen: false,
      setPanelOpen: mockSetPanelOpen,
      messages: [],
      addMessage: mockAddMessage
    });

    render(<AISidePanel />);
    
    expect(screen.queryByText('AI Assistant')).not.toBeInTheDocument();
  });

  test('displays user and assistant messages', () => {
    const mockMessages = [
      { role: 'user', content: 'Hello AI' },
      { role: 'assistant', content: 'Hello! How can I help you?' }
    ];

    mockUseAIStore.mockReturnValue({
      isPanelOpen: true,
      setPanelOpen: mockSetPanelOpen,
      messages: mockMessages,
      addMessage: mockAddMessage
    });

    render(<AISidePanel />);
    
    expect(screen.getByText('Hello AI')).toBeInTheDocument();
    expect(screen.getByText('Hello! How can I help you?')).toBeInTheDocument();
  });

  test('sends message when user types and clicks send', async () => {
    mockApi.post.mockResolvedValue({
      ok: true,
      json: async () => ({
        content: 'I can help you with that!',
        errors: []
      })
    });

    render(<AISidePanel />);
    
    const input = screen.getByPlaceholderText('Ask me anything...');
    const sendButton = screen.getByRole('button', { name: 'Send' });
    
    fireEvent.change(input, { target: { value: 'Search for categories' } });
    fireEvent.click(sendButton);
    
    await waitFor(() => {
      expect(mockAddMessage).toHaveBeenCalledWith({
        role: 'user',
        content: 'Search for categories'
      });
    });
    
    await waitFor(() => {
      expect(mockApi.post).toHaveBeenCalledWith('/api/ai/chat', {
        message: 'Search for categories'
      });
    });
  });

  test('sends message when user presses Enter', async () => {
    mockApi.post.mockResolvedValue({
      ok: true,
      json: async () => ({
        content: 'I can help you with that!',
        errors: []
      })
    });

    render(<AISidePanel />);
    
    const input = screen.getByPlaceholderText('Ask me anything...');
    
    fireEvent.change(input, { target: { value: 'Search for categories' } });
    fireEvent.keyPress(input, { key: 'Enter', code: 'Enter' });
    
    await waitFor(() => {
      expect(mockAddMessage).toHaveBeenCalledWith({
        role: 'user',
        content: 'Search for categories'
      });
    });
  });

  test('shows loading state while processing', async () => {
    // Mock a delayed response
    mockApi.post.mockImplementation(() => 
      new Promise(resolve => 
        setTimeout(() => resolve({
          ok: true,
          json: async () => ({ content: 'Response' })
        }), 100)
      )
    );

    render(<AISidePanel />);
    
    const input = screen.getByPlaceholderText('Ask me anything...');
    const sendButton = screen.getByRole('button', { name: 'Send' });
    
    fireEvent.change(input, { target: { value: 'Test message' } });
    fireEvent.click(sendButton);
    
    // Should show loading state
    expect(screen.getByText('...')).toBeInTheDocument();
    expect(sendButton).toBeDisabled();
  });

  test('handles API errors gracefully', async () => {
    mockApi.post.mockResolvedValue({
      ok: false,
      json: async () => ({
        error: 'Something went wrong'
      })
    });

    render(<AISidePanel />);
    
    const input = screen.getByPlaceholderText('Ask me anything...');
    const sendButton = screen.getByRole('button', { name: 'Send' });
    
    fireEvent.change(input, { target: { value: 'Test message' } });
    fireEvent.click(sendButton);
    
    await waitFor(() => {
      expect(mockAddMessage).toHaveBeenCalledWith({
        role: 'assistant',
        content: 'Something went wrong'
      });
    });
  });

  test('handles network errors gracefully', async () => {
    mockApi.post.mockRejectedValue(new Error('Network error'));

    render(<AISidePanel />);
    
    const input = screen.getByPlaceholderText('Ask me anything...');
    const sendButton = screen.getByRole('button', { name: 'Send' });
    
    fireEvent.change(input, { target: { value: 'Test message' } });
    fireEvent.click(sendButton);
    
    await waitFor(() => {
      expect(mockAddMessage).toHaveBeenCalledWith({
        role: 'assistant',
        content: 'Sorry, I encountered an error. Please try again.'
      });
    });
  });

  test('formats validation errors into user-friendly messages', async () => {
    mockApi.post.mockResolvedValue({
      ok: true,
      json: async () => ({
        errors: [{
          type: 'validation',
          message: 'A payee named "Adobe" already exists'
        }]
      })
    });

    render(<AISidePanel />);
    
    const input = screen.getByPlaceholderText('Ask me anything...');
    const sendButton = screen.getByRole('button', { name: 'Send' });
    
    fireEvent.change(input, { target: { value: 'Add payee Adobe' } });
    fireEvent.click(sendButton);
    
    await waitFor(() => {
      expect(mockAddMessage).toHaveBeenCalledWith({
        role: 'assistant',
        content: 'A payee named "Adobe" already exists. Would you like me to help you find or update the existing payee instead?'
      });
    });
  });

  test('shows download button when download instructions are provided', async () => {
    mockApi.post.mockResolvedValue({
      ok: true,
      json: async () => ({
        content: 'Prepared 24 categories for download',
        uiRefresh: {
          triggerDownload: true,
          downloadType: 'categories',
          downloadData: { categories: [] },
          downloadFilename: 'categories.csv'
        }
      })
    });

    render(<AISidePanel />);
    
    const input = screen.getByPlaceholderText('Ask me anything...');
    const sendButton = screen.getByRole('button', { name: 'Send' });
    
    fireEvent.change(input, { target: { value: 'Download categories' } });
    fireEvent.click(sendButton);
    
    await waitFor(() => {
      expect(screen.getByText(/Download.*CSV file/)).toBeInTheDocument();
    });
  });

  test('handles download button click', async () => {
    mockApi.post.mockResolvedValue({
      ok: true,
      json: async () => ({
        content: 'Prepared 24 categories for download',
        uiRefresh: {
          triggerDownload: true,
          downloadType: 'categories',
          downloadData: { categories: [] },
          downloadFilename: 'categories.csv'
        }
      })
    });

    render(<AISidePanel />);
    
    const input = screen.getByPlaceholderText('Ask me anything...');
    const sendButton = screen.getByRole('button', { name: 'Send' });
    
    fireEvent.change(input, { target: { value: 'Download categories' } });
    fireEvent.click(sendButton);
    
    await waitFor(() => {
      const downloadButton = screen.getByText(/Download.*CSV file/);
      fireEvent.click(downloadButton);
      expect((window as any).aiDownloadFunction).toHaveBeenCalled();
    });
  });

  test('dispatches search events for UI refresh', async () => {
    const mockDispatchEvent = jest.spyOn(window, 'dispatchEvent');
    
    mockApi.post.mockResolvedValue({
      ok: true,
      json: async () => ({
        content: 'Found categories',
        uiRefresh: {
          searchTerm: 'Hosting',
          searchType: 'category'
        }
      })
    });

    render(<AISidePanel />);
    
    const input = screen.getByPlaceholderText('Ask me anything...');
    const sendButton = screen.getByRole('button', { name: 'Send' });
    
    fireEvent.change(input, { target: { value: 'Search category Hosting' } });
    fireEvent.click(sendButton);
    
    await waitFor(() => {
      expect(mockDispatchEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'ai-search-update',
          detail: {
            searchTerm: 'Hosting',
            searchTerms: ['Hosting'],
            searchType: 'category'
          }
        })
      );
    });
  });

  test('closes panel when X button is clicked', () => {
    render(<AISidePanel />);
    
    const closeButton = screen.getByRole('button', { name: 'Close panel' });
    fireEvent.click(closeButton);
    
    expect(mockSetPanelOpen).toHaveBeenCalledWith(false);
  });

  test('prevents sending empty messages', () => {
    render(<AISidePanel />);
    
    const sendButton = screen.getByRole('button', { name: 'Send' });
    fireEvent.click(sendButton);
    
    expect(mockAddMessage).not.toHaveBeenCalled();
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  test('prevents sending messages while loading', async () => {
    // Mock a delayed response
    mockApi.post.mockImplementation(() => 
      new Promise(resolve => 
        setTimeout(() => resolve({
          ok: true,
          json: async () => ({ content: 'Response' })
        }), 100)
      )
    );

    render(<AISidePanel />);
    
    const input = screen.getByPlaceholderText('Ask me anything...');
    const sendButton = screen.getByRole('button', { name: 'Send' });
    
    fireEvent.change(input, { target: { value: 'First message' } });
    fireEvent.click(sendButton);
    
    // Try to send another message while loading
    fireEvent.change(input, { target: { value: 'Second message' } });
    fireEvent.click(sendButton);
    
    // Should only send the first message
    await waitFor(() => {
      expect(mockAddMessage).toHaveBeenCalledTimes(1);
      expect(mockAddMessage).toHaveBeenCalledWith({
        role: 'user',
        content: 'First message'
      });
    });
  });
}); 