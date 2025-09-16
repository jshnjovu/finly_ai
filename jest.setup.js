// Learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom'

// Mock environment variables
process.env.NEXT_PUBLIC_OPENAI_API_KEY = 'test-api-key'
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key'

// Mock fetch globally with proper OpenAI responses
global.fetch = jest.fn().mockImplementation((url, options) => {
  console.log('Mock fetch called with URL:', url);
  // Check if it's an OpenAI API call
  if (url.includes('api.openai.com') || url.includes('openai')) {
    const body = JSON.parse(options.body);
    const lastMessage = body.messages[body.messages.length - 1];
    
    console.log('Mock fetch: Processing message:', lastMessage.content);
    
    // Generate appropriate mock response based on the user message
    let mockResponse;
    if (lastMessage.content.includes('Search category') || lastMessage.content.includes('Find') && lastMessage.content.includes('Hosting')) {
      mockResponse = {
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'list_categories',
              function: {
                name: 'list_categories',
                arguments: JSON.stringify({ searchTerm: 'Hosting' })
              }
            }]
          }
        }]
      };
    } else if (lastMessage.content.includes('List Categories by type') || lastMessage.content.includes('Categories by type')) {
      mockResponse = {
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'list_categories',
              function: {
                name: 'list_categories',
                arguments: JSON.stringify({ filterType: 'Asset' })
              }
            }]
          }
        }]
      };
    } else if (lastMessage.content.includes('Download') && lastMessage.content.includes('categories')) {
      mockResponse = {
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'download_categories',
              function: {
                name: 'download_categories',
                arguments: JSON.stringify({ downloadFormat: 'csv' })
              }
            }]
          }
        }]
      };
    } else if (lastMessage.content.includes('Rename') && lastMessage.content.includes('Bank Charges')) {
      mockResponse = {
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'update_category',
              function: {
                name: 'update_category',
                arguments: JSON.stringify({ categoryName: 'Bank Charges', newName: 'Bank Fees' })
              }
            }]
          }
        }]
      };
    } else if (lastMessage.content.includes('Add new Payee named Want') || lastMessage.content.includes('Add new Payee named TestPayee')) {
      mockResponse = {
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'create_payee',
              function: {
                name: 'create_payee',
                arguments: JSON.stringify({ payeeName: lastMessage.content.includes('Want') ? 'Want' : 'TestPayee' })
              }
            }]
          }
        }]
      };
    } else if (lastMessage.content.includes('three new payees: Adobe, Microsoft, Google')) {
      mockResponse = {
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'create_multiple_payees',
              function: {
                name: 'create_multiple_payees',
                arguments: JSON.stringify({ payeeNames: ['Adobe', 'Microsoft', 'Google'] })
              }
            }]
          }
        }]
      };
    } else if (lastMessage.content.includes('Download my payees')) {
      mockResponse = {
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'download_payees',
              function: {
                name: 'download_payees',
                arguments: JSON.stringify({ downloadFormat: 'csv' })
              }
            }]
          }
        }]
      };
    } else if (lastMessage.content.includes('list for me Payees with name Adobe')) {
      mockResponse = {
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'list_payees',
              function: {
                name: 'list_payees',
                arguments: JSON.stringify({ searchTerm: 'Adobe' })
              }
            }]
          }
        }]
      };
    } else if (lastMessage.content.includes('Delete') && lastMessage.content.includes('payees')) {
      mockResponse = {
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'delete_multiple_payees',
              function: {
                name: 'delete_multiple_payees',
                arguments: JSON.stringify({ payeeNames: ['Paja', 'Pala', 'Paka'] })
              }
            }]
          }
        }]
      };
    } else if (lastMessage.content.includes('Create these three categories as Expense type')) {
      mockResponse = {
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'create_multiple_categories',
              function: {
                name: 'create_multiple_categories',
                arguments: JSON.stringify({ 
                  categories: [
                    { name: 'Marketing', type: 'Expense' },
                    { name: 'Hosting', type: 'Expense' },
                    { name: 'Subscriptions', type: 'Expense' }
                  ]
                })
              }
            }]
          }
        }]
      };
          } else {
        // Default response with debugging
        console.log('Mock fetch: No specific condition matched for message:', lastMessage.content);
        mockResponse = {
          choices: [{
            message: {
              content: "I'd be happy to help you with that! However, I need to clarify: do you want to add these as payees (vendors/suppliers) or as categories in the Chart of Accounts?",
              tool_calls: null
            }
          }]
        };
      }

    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve(mockResponse)
    });
  }
  
  // For other fetch calls, return a default mock
  console.log('Mock fetch: Non-OpenAI URL, returning default response');
  return Promise.resolve({
    ok: true,
    json: () => Promise.resolve({})
  });
})

// Mock Supabase
jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: jest.fn().mockImplementation((table) => {
      const mockData = {
        payees: [
          { id: '4', name: 'Pala', created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
          { id: '5', name: 'Paka', created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
          { id: '6', name: 'Paja', created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' }
        ],
        chart_of_accounts: [
          { id: '17', name: 'Marketing', type: 'COGS', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
          { id: '1', name: 'Hosting', type: 'Expense', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' },
          { id: '18', name: 'Subscriptions', type: 'Equity', parent_id: null, created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z' }
        ],
        transactions: [],
        imported_transactions: []
      };

      return {
        select: jest.fn().mockReturnThis(),
        insert: jest.fn().mockReturnThis(),
        update: jest.fn().mockReturnThis(),
        delete: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        ilike: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ 
          data: mockData[table]?.[0] || null, 
          error: null 
        }),
        then: jest.fn().mockResolvedValue({ 
          data: mockData[table] || [], 
          error: null 
        })
      };
    })
  }
}))

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: jest.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: jest.fn(), // deprecated
    removeListener: jest.fn(), // deprecated
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  })),
})

// Mock ResizeObserver
global.ResizeObserver = jest.fn().mockImplementation(() => ({
  observe: jest.fn(),
  unobserve: jest.fn(),
  disconnect: jest.fn(),
}))

// Mock IntersectionObserver
global.IntersectionObserver = jest.fn().mockImplementation(() => ({
  observe: jest.fn(),
  unobserve: jest.fn(),
  disconnect: jest.fn(),
}))

// Mock URL.createObjectURL
global.URL.createObjectURL = jest.fn(() => 'mock-url')
global.URL.revokeObjectURL = jest.fn()

// Mock document.createElement for download functionality
const originalCreateElement = document.createElement
document.createElement = jest.fn((tagName) => {
  if (tagName === 'a') {
    return {
      href: '',
      download: '',
      style: { display: 'none' },
      click: jest.fn(),
    }
  }
  return originalCreateElement.call(document, tagName)
}) 