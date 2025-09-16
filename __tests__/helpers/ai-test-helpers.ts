import { AIResponse, AIHandlerConfig } from '@/lib/ai/types';

// Test data constants
export const TEST_COMPANY_ID = 'test-company-id';
export const TEST_API_KEY = 'test-api-key';

// Mock response generators
export const createMockAIResponse = (
  content: string,
  type: 'success' | 'error' | 'clarification' = 'success',
  uiRefresh?: any
): AIResponse => ({
  type,
  content,
  uiRefresh,
  requiresConfirmation: false,
  pendingAction: undefined
});

export const createMockOpenAIResponse = (
  content: string,
  toolCalls: any[] = []
) => ({
  choices: [{
    message: {
      content,
      tool_calls: toolCalls
    }
  }]
});

// Mock store factories
export const createMockPayeesStore = (initialPayees: any[] = []) => {
  const payees = [...initialPayees];
  
  return {
    getPayees: jest.fn().mockResolvedValue(payees),
    setPayees: jest.fn(),
    refreshPayees: jest.fn().mockResolvedValue(payees),
    highlightPayee: jest.fn(),
    addPayee: jest.fn().mockImplementation((payee) => {
      const newPayee = { 
        ...payee, 
        id: Date.now().toString(), 
        created_at: new Date().toISOString(), 
        updated_at: new Date().toISOString() 
      };
      payees.push(newPayee);
      return Promise.resolve(newPayee);
    }),
    updatePayee: jest.fn().mockImplementation((id, updates) => {
      const index = payees.findIndex(p => p.id === id);
      if (index !== -1) {
        payees[index] = { ...payees[index], ...updates, updated_at: new Date().toISOString() };
        return Promise.resolve(payees[index]);
      }
      return Promise.reject(new Error('Payee not found'));
    }),
    deletePayee: jest.fn().mockImplementation((id) => {
      const index = payees.findIndex(p => p.id === id);
      if (index !== -1) {
        payees.splice(index, 1);
        return Promise.resolve(true);
      }
      return Promise.reject(new Error('Payee not found'));
    })
  };
};

export const createMockCategoriesStore = (initialCategories: any[] = []) => {
  const categories = [...initialCategories];
  
  return {
    getCategories: jest.fn().mockResolvedValue(categories),
    setCategories: jest.fn(),
    refreshCategories: jest.fn().mockResolvedValue(categories),
    highlightCategory: jest.fn(),
    addCategory: jest.fn().mockImplementation((category) => {
      const newCategory = { 
        ...category, 
        id: Date.now().toString(), 
        created_at: new Date().toISOString(), 
        updated_at: new Date().toISOString() 
      };
      categories.push(newCategory);
      return Promise.resolve(newCategory);
    }),
    updateCategory: jest.fn().mockImplementation((id, updates) => {
      const index = categories.findIndex(c => c.id === id);
      if (index !== -1) {
        categories[index] = { ...categories[index], ...updates, updated_at: new Date().toISOString() };
        return Promise.resolve(categories[index]);
      }
      return Promise.reject(new Error('Category not found'));
    }),
    deleteCategory: jest.fn().mockImplementation((id) => {
      const index = categories.findIndex(c => c.id === id);
      if (index !== -1) {
        categories.splice(index, 1);
        return Promise.resolve(true);
      }
      return Promise.reject(new Error('Category not found'));
    })
  };
};

export const createMockServerStoreAdapter = () => ({
  get: jest.fn(),
  set: jest.fn(),
  delete: jest.fn(),
  clear: jest.fn()
});

// Test configuration factory
export const createTestConfig = (
  payeesStore: any,
  categoriesStore: any,
  serverStoreAdapter: any
): AIHandlerConfig => ({
  apiKey: TEST_API_KEY,
  companyId: TEST_COMPANY_ID,
  payeesStore,
  categoriesStore,
  serverStoreAdapter
});

// Validation helpers
export const expectSuccessResponse = (response: AIResponse, expectedContent: string) => {
  expect(response.type).toBe('success');
  expect(response.content).toContain(expectedContent);
};

export const expectErrorResponse = (response: AIResponse, expectedContent: string) => {
  expect(response.type).toBe('error');
  expect(response.content).toContain(expectedContent);
};

export const expectClarificationResponse = (response: AIResponse, expectedContent: string) => {
  expect(response.type).toBe('clarification');
  expect(response.content).toContain(expectedContent);
};

// Mock fetch helpers
export const mockOpenAIResponse = (content: string, toolCalls: any[] = []) => {
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: true,
    json: async () => createMockOpenAIResponse(content, toolCalls)
  });
};

export const mockOpenAIError = (error: string) => {
  (global.fetch as jest.Mock).mockRejectedValueOnce(new Error(error));
};

// Test data
export const mockPayees = [
  { id: '1', name: 'Adobe', created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '2', name: 'ADP', created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '3', name: 'Want', created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '4', name: 'Pala', created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '5', name: 'Paka', created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '6', name: 'Paja', created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' }
];

export const mockCategories = [
  { id: '1', name: 'Hosting', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '2', name: 'Current Assets', type: 'Asset', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '3', name: 'Equipment', type: 'Asset', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '4', name: 'Fixed Assets', type: 'Asset', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '5', name: 'Airfare', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '6', name: 'Bank Charges', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '7', name: 'Lodging', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '8', name: 'Meals & Entertainment', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '9', name: 'Operating Expenses', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '10', name: 'Payroll Expenses', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '11', name: 'Payroll Taxes', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '12', name: 'Payroll Tips', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '13', name: 'Payroll Wages', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '14', name: 'Software', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '15', name: 'Supplies', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '16', name: 'Travel', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '17', name: 'Marketing', type: 'COGS', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
  { id: '18', name: 'Subscriptions', type: 'Equity', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' }
]; 