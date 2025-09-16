import { NextRequest } from 'next/server';
import { POST } from '@/app/api/ai/chat/route';
import { AIHandler } from '@/lib/ai/ai-handler';

// Mock the AIHandler
jest.mock('@/lib/ai/ai-handler');
jest.mock('@/lib/ai/server-store-adapter');
jest.mock('@/zustand/payeesStore');
jest.mock('@/zustand/categoriesStore');

const mockAIHandler = AIHandler as jest.MockedClass<typeof AIHandler>;

describe('AI Chat API Route', () => {
  let mockProcessUserMessage: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    
    mockProcessUserMessage = jest.fn();
    mockAIHandler.prototype.processUserMessage = mockProcessUserMessage;
  });

  test('handles successful AI response', async () => {
    const mockResponse = {
      type: 'success',
      content: 'Found 1 category matching "Hosting"',
      uiRefresh: {
        searchTerm: 'Hosting',
        searchType: 'category'
      }
    };

    mockProcessUserMessage.mockResolvedValue(mockResponse);

    const request = new NextRequest('http://localhost:3000/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message: 'Search category Hosting' })
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.content).toBe('Found 1 category matching "Hosting"');
    expect(data.uiRefresh).toEqual({
      searchTerm: 'Hosting',
      searchType: 'category'
    });
  });

  test('handles validation errors', async () => {
    const mockResponse = {
      type: 'error',
      content: 'A payee named "Adobe" already exists',
      errors: [{
        type: 'validation',
        message: 'A payee named "Adobe" already exists'
      }]
    };

    mockProcessUserMessage.mockResolvedValue(mockResponse);

    const request = new NextRequest('http://localhost:3000/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message: 'Add payee Adobe' })
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.errors).toBeDefined();
    expect(data.errors[0].type).toBe('validation');
  });

  test('handles clarification requests', async () => {
    const mockResponse = {
      type: 'clarification',
      content: 'Do you want to add these as payees or as categories?',
      requiresConfirmation: true,
      pendingAction: {
        type: 'clarification',
        operation: 'create_category',
        parameters: { categoryName: 'Test' }
      }
    };

    mockProcessUserMessage.mockResolvedValue(mockResponse);

    const request = new NextRequest('http://localhost:3000/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message: 'Add Test' })
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.requiresConfirmation).toBe(true);
    expect(data.pendingAction).toBeDefined();
  });

  test('handles missing message in request body', async () => {
    const request = new NextRequest('http://localhost:3000/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({})
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe('Message is required');
  });

  test('handles empty message', async () => {
    const request = new NextRequest('http://localhost:3000/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message: '' })
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe('Message is required');
  });

  test('handles AI handler errors', async () => {
    mockProcessUserMessage.mockRejectedValue(new Error('AI Handler error'));

    const request = new NextRequest('http://localhost:3000/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message: 'Test message' })
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(500);
    expect(data.error).toBe('Internal server error');
  });

  test('handles malformed JSON in request body', async () => {
    const request = new NextRequest('http://localhost:3000/api/ai/chat', {
      method: 'POST',
      body: 'invalid json'
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe('Invalid JSON in request body');
  });

  test('handles download instructions in response', async () => {
    const mockResponse = {
      type: 'success',
      content: 'Prepared 24 categories for download',
      uiRefresh: {
        triggerDownload: true,
        downloadType: 'categories',
        downloadData: {
          categories: [
            { id: '1', name: 'Hosting', type: 'Expense' }
          ]
        },
        downloadFilename: 'categories.csv'
      }
    };

    mockProcessUserMessage.mockResolvedValue(mockResponse);

    const request = new NextRequest('http://localhost:3000/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message: 'Download categories' })
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.uiRefresh.triggerDownload).toBe(true);
    expect(data.uiRefresh.downloadType).toBe('categories');
    expect(data.uiRefresh.downloadData.categories).toHaveLength(1);
  });

  test('handles search results in response', async () => {
    const mockResponse = {
      type: 'success',
      content: 'Found 2 payees matching "Ad"',
      uiRefresh: {
        searchTerm: 'Ad',
        searchType: 'payee',
        searchResults: {
          payees: [
            { id: '1', name: 'Adobe' },
            { id: '2', name: 'ADP' }
          ]
        }
      }
    };

    mockProcessUserMessage.mockResolvedValue(mockResponse);

    const request = new NextRequest('http://localhost:3000/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message: 'Search payees Ad' })
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.uiRefresh.searchResults.payees).toHaveLength(2);
    expect(data.uiRefresh.searchResults.payees[0].name).toBe('Adobe');
  });

  test('handles highlight instructions in response', async () => {
    const mockResponse = {
      type: 'success',
      content: 'Created payee: TestPayee',
      uiRefresh: {
        highlightPayeeId: '123',
        refreshPayees: true
      }
    };

    mockProcessUserMessage.mockResolvedValue(mockResponse);

    const request = new NextRequest('http://localhost:3000/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message: 'Add payee TestPayee' })
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.uiRefresh.highlightPayeeId).toBe('123');
    expect(data.uiRefresh.refreshPayees).toBe(true);
  });

  test('handles mixed operations', async () => {
    const mockResponse = {
      type: 'success',
      content: 'Created 1 payee and 1 category',
      uiRefresh: {
        refreshPayees: true,
        refreshCategories: true,
        operationType: 'mixed'
      }
    };

    mockProcessUserMessage.mockResolvedValue(mockResponse);

    const request = new NextRequest('http://localhost:3000/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message: 'Add payee Test and category Test' })
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.uiRefresh.operationType).toBe('mixed');
    expect(data.uiRefresh.refreshPayees).toBe(true);
    expect(data.uiRefresh.refreshCategories).toBe(true);
  });
}); 