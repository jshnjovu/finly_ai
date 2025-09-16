// Core AI Types and Interfaces
export interface AIError {
  type: 'validation' | 'execution' | 'api' | 'database' | 'unknown';
  message: string;
  details?: string;
  suggestions?: string[];
}
// Base operation interfaces
export interface BaseOperation {
  operation: string;
  params: Record<string, unknown>;
}
// Category-specific types
export interface CategoryOperation extends BaseOperation {
  operation: 'create_category' | 'create_multiple_categories' | 'update_category' | 'update_multiple_categories' | 'delete_category' | 'delete_multiple_categories' | 'move_category' | 'merge_categories' | 'list_categories' | 'reassign_transactions' | 'download_categories';
}
export interface CategoryOperationParams {
  // Common parameters
  categoryName?: string;
  categoryId?: string;
  type?: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'COGS' | 'Expense' | 'Bank Account' | 'Credit Card';
  parentId?: string | null;
  parentName?: string;
  
  // Specific operation parameters
  newName?: string;
  newType?: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'COGS' | 'Expense' | 'Bank Account' | 'Credit Card';
  newParentId?: string | null;
  newParentName?: string;
  
  // Filter parameters for listing
  filterType?: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'COGS' | 'Expense' | 'Bank Account' | 'Credit Card';
  searchTerm?: string; // Search term to filter categories by name
  showHierarchy?: boolean;
  
  // Multiple categories creation
  categoriesToCreate?: Array<{
    name: string;
    type: string;
    parentName?: string;
    parentId?: string | null;
  }>;
  
  // AI function call format for multiple categories creation
  categories?: Array<{
    name: string;
    type: string;
    parentName?: string;
    parentId?: string | null;
  }>;
  
  // Multiple categories deletion
  categoryNames?: string[];
  categoryIds?: string[];
  
  // Multiple categories update
  categoriesToUpdate?: Array<{
    categoryName: string;
    categoryId?: string;
    newName?: string;
    newType?: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'COGS' | 'Expense' | 'Bank Account' | 'Credit Card';
    newParentName?: string;
    newParentId?: string | null;
  }>;
  
  // Transaction reassignment
  fromCategoryName?: string;
  toCategoryName?: string;
  includeImported?: boolean;
  
  // Category merge parameters
  sourceCategoryName?: string;
  sourceCategoryId?: string;
  targetCategoryName?: string;
  targetCategoryId?: string;
  
  // Download parameters
  downloadFormat?: 'csv' | 'xlsx';
  includeHierarchy?: boolean;
  filterByType?: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'COGS' | 'Expense' | 'Bank Account' | 'Credit Card';
}
export interface CategoryValidationContext {
  existingCategories: Array<{
    id: string;
    name: string;
    type: string;
    parent_id?: string | null;
  }>;
  operation: CategoryOperation;
  companyId: string;
  // Enhanced context for better guidance
  transactions?: Array<{
    id: string;
    description: string;
    date: string;
    selected_category_id: string;
  }>;
  importedTransactions?: Array<{
    id: string;
    description: string;
    date: string;
    selected_category_id: string;
  }>;
}
export interface CategoryError {
  type: 'validation' | 'database' | 'execution';
  message: string;
  categoryName?: string;
  categoryId?: string;
  details?: any; // Allow any details for flexible error information
}
// Payee-specific types
export interface PayeeOperation extends BaseOperation {
  operation: 'create_payee' | 'create_multiple_payees' | 'update_payee' | 'update_multiple_payees' | 'delete_payee' | 'delete_multiple_payees' | 'merge_payees' | 'list_payees' | 'reassign_payee_transactions' | 'download_payees';
}
export interface PayeeOperationParams {
  // Common parameters
  payeeName?: string;
  payeeId?: string;
  
  // Specific operation parameters
  newName?: string;
  targetPayeeId?: string;
  targetPayeeName?: string;
  sourcePayeeId?: string;
  sourcePayeeName?: string;
  
  // Filter parameters for listing
  searchTerm?: string; // Search term to filter payees by name
  
  // Multiple payees creation and deletion
  payeeNames?: string[];
  
  // Multiple payees deletion
  payeeIds?: string[];
  
  // Multiple payees update
  payeesToUpdate?: Array<{
    payeeName: string;
    payeeId?: string;
    newName?: string;
  }>;
  
  // Payee transaction reassignment
  fromPayeeName?: string;
  toPayeeName?: string;
  includeImported?: boolean;
  
  // Download parameters
  downloadFormat?: 'csv' | 'xlsx';
  downloadSearchTerm?: string; // For filtering payees in download
}
export interface PayeeValidationContext {
  existingPayees: Array<{
    id: string;
    name: string;
  }>;
  operation: PayeeOperation;
  companyId: string;
  // Enhanced context for better guidance
  transactions?: Array<{
    id: string;
    description: string;
    date: string;
    payee_id: string;
  }>;
  importedTransactions?: Array<{
    id: string;
    description: string;
    date: string;
    payee_id: string;
  }>;
}
export interface PayeeError {
  type: 'validation' | 'execution' | 'api' | 'database' | 'unknown';
  message: string;
  payeeName?: string;
  payeeId?: string;
  conflictingPayee?: {
    id: string;
    name: string;
  };
  details?: any; // Allow any details for flexible error information
}
// Mixed operations
export interface BatchOperation {
  operations: (CategoryOperation | PayeeOperation)[];
  dependencies?: {
    [key: string]: string[]; // operationId -> dependentOperationIds
  };
}
// AI Handler types
export interface AIHandlerConfig {
  companyId: string;
  apiKey: string;
  payeesStore: any; // Will be properly typed when stores are available
  categoriesStore: any; // Will be properly typed when stores are available
  serverStoreAdapter?: any; // Server-side store adapter for API routes
}
export interface AIResponse {
  type: 'success' | 'error' | 'confirmation' | 'clarification' | 'partial_success';
  content: string;
  data?: unknown;
  errors?: AIError[];
  requiresConfirmation?: boolean;
  pendingAction?: {
    type: 'clarification' | 'confirmation';
    operation: string;
    parameters: Record<string, unknown>;
    options?: Array<{ id: string; label: string; value: string }>;
    message: string;
  };
  functionCall?: {
    name: string;
    arguments: Record<string, unknown>;
  }; 
  uiRefresh?: {
    refreshPayees?: boolean;
    refreshCategories?: boolean;
    highlightPayeeId?: string;
    highlightCategoryId?: string;
    operationType?: 'category' | 'payee' | 'mixed' | 'general'; // Add operation type for UI updates
    searchTerm?: string; // Search term for filtering
    searchType?: 'payee' | 'category'; // Type of search being performed
    clearSearch?: boolean; // Flag to clear search state for non-search operations
    searchResults?: {
      payees?: Array<{ id: string; name: string }>;
      categories?: Array<{ id: string; name: string; type: string; parent_id?: string | null }>;
    };
    navigateToPage?: 'payees' | 'categories' | 'transactions';
    downloadUrl?: string; // URL for the download (legacy, not used anymore)
    downloadFilename?: string; // Suggested filename for the download
    triggerDownload?: boolean; // Flag to trigger browser download
    downloadData?: any; // Data for client-side blob creation
    downloadType?: 'payees' | 'categories'; // Type of data being downloaded
    downloadCount?: number; // Number of items being downloaded
  };
}
export interface OperationResult {
  success: boolean;
  data?: unknown;
  errors?: AIError[];
  message: string;
  operation?: string;
  entityType?: string;
}
// Store interfaces (to be extended when stores are available)
export interface PayeesStore {
  payees: Array<{ id: string; name: string }>;
  refreshPayees: () => Promise<void>;
  createPayee: (name: string) => Promise<OperationResult>;
  updatePayee: (id: string, name: string) => Promise<OperationResult>;
  deletePayee: (id: string) => Promise<OperationResult>;
  mergePayees: (sourceId: string, targetId: string) => Promise<OperationResult>;
}
export interface CategoriesStore {
  categories: Array<{ id: string; name: string; type: string; parent_id?: string | null }>;
  refreshCategories: () => Promise<void>;
  createCategory: (name: string, type: string, parentId?: string | null) => Promise<OperationResult>;
  updateCategory: (id: string, updates: { name?: string; type?: string; parentId?: string | null }) => Promise<OperationResult>;
  deleteCategory: (id: string) => Promise<OperationResult>;
  moveCategory: (id: string, newParentId: string | null) => Promise<OperationResult>;
}
// OpenAI function calling types
export interface OpenAIFunction {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: string;
      properties: Record<string, unknown>;
      required: string[];
    };
  };
}
export interface OpenAIFunctionCall {
  name: string;
  arguments: string;
}
export interface OpenAIToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}
export interface OpenAIResponse {
  role: 'assistant';
  content: string | null;
  function_call?: OpenAIFunctionCall;
  tool_calls?: OpenAIToolCall[];
}
// Message interface for chat history
export interface Message {
  id?: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  showConfirmation?: boolean;
  pendingAction?: {
    action: string;
    [key: string]: unknown;
  };
  isError?: boolean;
  errorDetails?: string;
  createdAt?: Date;
  messageOrder?: number;
}
// Conversation context interfaces for maintaining state between requests
export interface ConversationContext {
  sessionId: string;
  companyId: string;
  messages: Message[];
  currentSelection?: {
    type: 'payee' | 'category';
    items: Array<{
      id: string;
      name: string;
      type?: string;
      parent_id?: string | null;
    }>;
    lastOperation: string;
    timestamp: Date;
  };
  recentOperations: Array<{
    operation: string;
    functionName: string;
    arguments: Record<string, unknown>;
    result: {
      success: boolean;
      data?: unknown;
      message: string;
    };
    timestamp: Date;
  }>;
  searchHistory: Array<{
    searchTerm: string;
    searchType: 'payee' | 'category';
    results: Array<{
      id: string;
      name: string;
      type?: string;
      parent_id?: string | null;
    }>;
    timestamp: Date;
  }>;
  // Full application state for context
  payees: Array<{ id: string; name: string }>;
  categories: Array<{ id: string; name: string; type: string; parent_id?: string | null }>;
  transactions: Array<{ id: string; description: string; date: string; amount: number; payee_id: string; category_id: string }>;
  // Multi-conversational context support
  pendingAction?: {
    type: 'clarification' | 'confirmation';
    operation: string;
    parameters: Record<string, unknown>;
    options?: Array<{ id: string; label: string; value: string }>;
    message: string;
    timestamp: Date;
  };
  userChoices?: Array<{
    choice: string;
    context: string;
    timestamp: Date;
  }>;
}
export interface ContextAwareRequest {
  userMessage: string;
  conversationContext: ConversationContext;
  currentData: {
    payees: Array<{ id:string; name: string }>;
    categories: Array<{ id: string; name: string; type: string; parent_id?: string | null }>;
  };
}
export interface ContextResolution {
  resolvedReferences: {
    payeeName?: string;
    payeeId?: string;
    categoryName?: string;
    categoryId?: string;
    categoryType?: string;
    parentId?: string | null;
    parentCategoryName?: string;
    parentCategoryId?: string;
    searchTerm?: string;
    // Multiple category support
    categoryNames?: string[];
    categoryIds?: string[];
    multipleCategories?: boolean;
    // Multiple payee support
    payeeNames?: string[];
    payeeIds?: string[];
    multiplePayees?: boolean;
    operationType?: string;
    // Confirmation support
    confirmationResponse?: 'confirm' | 'cancel';
    pendingAction?: {
      type: 'clarification' | 'confirmation';
      operation: string;
      parameters: Record<string, unknown>;
      options?: Array<{ id: string; label: string; value: string }>;
      message: string;
      timestamp: Date;
    };
  };
  contextUsed: {
    fromCurrentSelection: boolean;
    fromRecentOperations: boolean;
    fromSearchHistory: boolean;
  };
  confidence: 'high' | 'medium' | 'low';
}