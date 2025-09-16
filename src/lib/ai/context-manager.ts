import { useCategoriesStore } from '@/zustand/categoriesStore';
import { usePayeesStore } from '@/zustand/payeesStore';
import { useTransactionsStore } from '@/zustand/transactionsStore';
import { 
  ConversationContext, 
  ContextResolution, 
  Message,
  OpenAIFunctionCall,
  OperationResult 
} from './types';
import { ServerStoreAdapter } from './server-store-adapter';

// In-memory session store for context persistence across requests
const sessionStore = new Map<string, ConversationContext>();

export class ContextManager {
  private context: ConversationContext;
  private sessionId: string;
  private serverStoreAdapter?: ServerStoreAdapter;

  constructor(sessionId: string, companyId: string, serverStoreAdapter?: ServerStoreAdapter) {
    this.sessionId = sessionId;
    this.serverStoreAdapter = serverStoreAdapter;
    
    // Try to load existing context from session store
    const existingContext = sessionStore.get(sessionId);
    if (existingContext) {
      this.context = existingContext;
      // Refresh data from stores to ensure it's current
      this.loadContext();
    } else {
      // Create new context
      this.context = {
        sessionId,
        companyId,
        messages: [],
        recentOperations: [],
        searchHistory: [],
        payees: [],
        categories: [],
        transactions: [],
        pendingAction: undefined,
        userChoices: []
      };
      this.loadContext();
      // Save to session store
      sessionStore.set(sessionId, this.context);
    }
  }

  /**
   * Load data from stores into the context
   */
  public loadContext(): void {
    if (this.serverStoreAdapter) {
      // Use server-side store adapter
      const payeesStore = this.serverStoreAdapter.getPayeesStore();
      const categoriesStore = this.serverStoreAdapter.getCategoriesStore();
      const transactionsStore = this.serverStoreAdapter.getTransactionsStore();
      
      this.context.payees = payeesStore.getState().payees;
      this.context.categories = categoriesStore.getState().categories;
      const storeTransactions = transactionsStore.getState().transactions.slice(0, 100);
      this.context.transactions = storeTransactions.map((tx: any) => ({
        id: tx.id,
        description: tx.description,
        date: tx.date,
        amount: tx.spent ? parseFloat(tx.spent) : (tx.received ? parseFloat(tx.received) : 0),
        payee_id: tx.payee_id || '',
        category_id: tx.selected_category_id || ''
      }));
    } else {
      // Use client-side Zustand stores
      this.context.payees = usePayeesStore.getState().payees;
      this.context.categories = useCategoriesStore.getState().categories;
      const storeTransactions = useTransactionsStore.getState().transactions.slice(0, 100);
      this.context.transactions = storeTransactions.map((tx: any) => ({
        id: tx.id,
        description: tx.description,
        date: tx.date,
        amount: tx.spent ? parseFloat(tx.spent) : (tx.received ? parseFloat(tx.received) : 0),
        payee_id: tx.payee_id || '',
        category_id: tx.selected_category_id || ''
      }));
    }
    
    // Update session store
    sessionStore.set(this.sessionId, this.context);
  }

  /**
   * Refresh the context from the stores
   */
  public refreshContext(): void {
    this.loadContext();
  }

  /**
   * Get the current conversation context
   */
  public getContext(): ConversationContext {
    return this.context;
  }

  /**
   * Add a message to the conversation history
   */
  public addMessage(message: Message): void {
    this.context.messages.push({
      ...message,
      createdAt: new Date(),
      messageOrder: this.context.messages.length
    });
    
    // Update session store
    sessionStore.set(this.sessionId, this.context);
  }

  /**
   * Record a successful operation for context
   */
  public recordOperation(
    functionName: string,
    arguments_: Record<string, unknown>,
    result: { success: boolean; data?: unknown; message: string }
  ): void {
    this.context.recentOperations.push({
      operation: this.getOperationType(functionName),
      functionName,
      arguments: arguments_,
      result,
      timestamp: new Date()
    });

    if (this.context.recentOperations.length > 10) {
      this.context.recentOperations = this.context.recentOperations.slice(-10);
    }

    this.updateCurrentSelection(functionName, arguments_, result);
    this.refreshContext(); // Refresh context after an operation
    
    // Update session store
    sessionStore.set(this.sessionId, this.context);
  }

  /**
   * Record search results for context
   */
  public recordSearch(
    searchTerm: string,
    searchType: 'payee' | 'category',
    results: Array<{ id: string; name: string; type?: string; parent_id?: string | null }>
  ): void {
    this.context.searchHistory.push({
      searchTerm,
      searchType,
      results,
      timestamp: new Date()
    });

    if (this.context.searchHistory.length > 5) {
      this.context.searchHistory = this.context.searchHistory.slice(-5);
    }
    
    // Update session store
    sessionStore.set(this.sessionId, this.context);
  }

  /**
   * Resolve ambiguous references in user messages
   */
  public resolveReferences(userMessage: string): ContextResolution {
    const lowerMessage = userMessage.toLowerCase();
    const resolution: ContextResolution = {
      resolvedReferences: {},
      contextUsed: {
        fromCurrentSelection: false,
        fromRecentOperations: false,
        fromSearchHistory: false
      },
      confidence: 'low'
    };

    const hasAmbiguousReference = this.hasAmbiguousReference(lowerMessage);
    
    if (!hasAmbiguousReference) {
      resolution.confidence = 'high';
      return resolution;
    }

    if (this.context.currentSelection) {
      const selectionResolution = this.resolveFromCurrentSelection(lowerMessage);
      if (selectionResolution) {
        Object.assign(resolution.resolvedReferences, selectionResolution);
        resolution.contextUsed.fromCurrentSelection = true;
        resolution.confidence = 'high';
        return resolution;
      }
    }

    const operationResolution = this.resolveFromRecentOperations(lowerMessage);
    if (operationResolution) {
      Object.assign(resolution.resolvedReferences, operationResolution);
      resolution.contextUsed.fromRecentOperations = true;
      resolution.confidence = 'medium';
      return resolution;
    }

    const searchResolution = this.resolveFromSearchHistory(lowerMessage);
    if (searchResolution) {
      Object.assign(resolution.resolvedReferences, searchResolution);
      resolution.contextUsed.fromSearchHistory = true;
      resolution.confidence = 'medium';
      return resolution;
    }

    return resolution;
  }

  private hasAmbiguousReference(message: string): boolean {
    const searchPatterns = [
      /(look\s+for|search\s+for|find|show\s+me)/i,
      /(in\s+(payees|categories))/i,
      /(containing|with\s+name)/i
    ];
    
    const isSearchQuery = searchPatterns.some(pattern => pattern.test(message));
    if (isSearchQuery) {
      return false;
    }

    const ambiguousPatterns = [
      // Category references
      /(this\s+category|that\s+category|the\s+category)/i,
      /(rename\s+this\s+category|update\s+this\s+category|modify\s+this\s+category)/i,
      /(change\s+the\s+type\s+of\s+this\s+category)/i,
      /(delete\s+this\s+category|remove\s+this\s+category)/i,
      /(move\s+this\s+category)/i,
      /(what\s+is\s+the\s+parent\s+category\s+of\s+this\s+category)/i,
      /(parent\s+category\s+of\s+this\s+category)/i,
      
      // Payee references
      /(this\s+payee|that\s+payee|the\s+payee)/i,
      /(rename\s+this\s+payee|update\s+this\s+payee)/i,
      /(delete\s+this\s+payee|remove\s+this\s+payee)/i,
      /(merge\s+this\s+payee)/i,
      
      // Generic references
      /(delete\s+it|remove\s+it|update\s+it|change\s+it)/i,
      /(rename\s+it|modify\s+it|move\s+it)/i,
      /(it|this|that)\s+(payee|category|item|one)/i,
      /(delete|update|rename|modify)\s+(it|this|that)/i,
      /(remove|change|edit)\s+(it|this|that)/i,
      
      // Question patterns
      /(what\s+is|tell\s+me\s+about|show\s+me\s+details\s+of)\s+(it|this|that)/i,
      /(parent\s+category|parent\s+of|type\s+of)\s+(it|this|that)/i
    ];

    return ambiguousPatterns.some(pattern => pattern.test(message));
  }

  private resolveFromCurrentSelection(message: string): Partial<ContextResolution['resolvedReferences']> | null {
    if (!this.context.currentSelection || this.context.currentSelection.items.length === 0) {
      return null;
    }

    const selection = this.context.currentSelection;
    const items = selection.items;

    // Check for collective references that should return all items
    const collectivePatterns = [
      /(all\s+of\s+them|them\s+all|all\s+them)/i,
      /(both\s+of\s+them|them\s+both)/i,
      /(all\s+\d+\s+of\s+them)/i,
      /(all\s+\d+\s+categories?)/i,
      /(all\s+\d+\s+payees?)/i,
      /(delete\s+all\s+\d+)/i,
      /(delete\s+\d+\s+of\s+them)/i,
      /(delete\s+them\s+all)/i,
      /(delete\s+both)/i,
      /(remove\s+all\s+\d+)/i,
      /(remove\s+\d+\s+of\s+them)/i,
      /(remove\s+them\s+all)/i,
      /(remove\s+both)/i
    ];

    const isCollectiveReference = collectivePatterns.some(pattern => pattern.test(message));
    
    if (isCollectiveReference && items.length > 1) {
      console.log('🔍 ContextManager - Detected collective reference, returning all items:', items.length);
      
      if (selection.type === 'payee') {
        return { 
          payeeNames: items.map(item => item.name),
          payeeIds: items.map(item => item.id)
        };
      } else if (selection.type === 'category') {
        return { 
          categoryNames: items.map(item => item.name),
          categoryIds: items.map(item => item.id)
        };
      }
    }

    // For single item references, return the first item (existing behavior)
    const item = items[0];

    if (selection.type === 'payee') {
      return { payeeName: item.name, payeeId: item.id };
    } else if (selection.type === 'category') {
      // For category questions, provide additional context
      const categoryInfo = {
        categoryName: item.name, 
        categoryId: item.id,
        categoryType: item.type,
        parentId: item.parent_id
      };
      
      // If asking about parent category, try to find the parent
      if (message.toLowerCase().includes('parent')) {
        const parentCategory = this.context.categories.find(cat => cat.id === item.parent_id);
        if (parentCategory) {
          return { 
            ...categoryInfo,
            parentCategoryName: parentCategory.name,
            parentCategoryId: parentCategory.id
          };
        }
      }
      
      return categoryInfo;
    }
    return null;
  }

  private resolveFromRecentOperations(message: string): Partial<ContextResolution['resolvedReferences']> | null {
    if (this.context.recentOperations.length === 0) return null;

    const recentOperation = this.context.recentOperations
      .filter(op => op.result.success)
      .pop();

    if (!recentOperation) return null;

    switch (recentOperation.functionName) {
      case 'list_payees':
        const searchTerm = recentOperation.arguments.searchTerm as string;
        if (searchTerm) return { searchTerm, payeeName: searchTerm };
        break;
      
      case 'create_payee':
      case 'update_payee':
      case 'delete_payee':
        const payeeName = recentOperation.arguments.payeeName as string;
        if (payeeName) return { payeeName };
        break;
      
      case 'create_multiple_payees':
        const payeeNames = recentOperation.arguments.payeeNames as string[];
        if (payeeNames && payeeNames.length > 0) return { payeeNames };
        break;
      
      case 'delete_multiple_payees':
        const deletePayeeNames = recentOperation.arguments.payeeNames as string[];
        if (deletePayeeNames && deletePayeeNames.length > 0) return { payeeNames: deletePayeeNames };
        break;
      
      case 'list_categories':
        const categorySearchTerm = recentOperation.arguments.searchTerm as string;
        if (categorySearchTerm) return { searchTerm: categorySearchTerm, categoryName: categorySearchTerm };
        break;
      
      case 'create_category':
      case 'update_category':
      case 'move_category':
      case 'delete_category':
        const categoryName = recentOperation.arguments.categoryName as string;
        if (categoryName) return { categoryName };
        break;
      
      case 'create_multiple_categories':
        const categoryNames = recentOperation.arguments.categories as Array<{name: string}>;
        if (categoryNames && categoryNames.length > 0) {
          return { categoryNames: categoryNames.map(cat => cat.name) };
        }
        break;
      
      case 'delete_multiple_categories':
        const deleteCategoryNames = recentOperation.arguments.categoryNames as string[];
        if (deleteCategoryNames && deleteCategoryNames.length > 0) {
          return { categoryNames: deleteCategoryNames };
        }
        break;
    }
    return null;
  }

  private resolveFromSearchHistory(message: string): Partial<ContextResolution['resolvedReferences']> | null {
    if (this.context.searchHistory.length === 0) return null;

    const recentSearch = this.context.searchHistory[this.context.searchHistory.length - 1];
    
    if (recentSearch.results.length === 1) {
      const result = recentSearch.results[0];
      
      if (recentSearch.searchType === 'payee') {
        return { payeeName: result.name, payeeId: result.id, searchTerm: recentSearch.searchTerm };
      } else if (recentSearch.searchType === 'category') {
        return { categoryName: result.name, categoryId: result.id, searchTerm: recentSearch.searchTerm };
      }
    }
    return null;
  }

  private updateCurrentSelection(
    functionName: string,
    arguments_: Record<string, unknown>,
    result: { success: boolean; data?: unknown; message: string }
  ): void {
    if (!result.success) return;

    switch (functionName) {
      case 'list_payees':
        if (result.data && Array.isArray(result.data) && result.data.length > 0) {
          this.context.currentSelection = {
            type: 'payee',
            items: result.data.map((item: any) => ({ id: item.id, name: item.name })),
            lastOperation: 'list_payees',
            timestamp: new Date()
          };
        }
        break;
      case 'create_payee':
      case 'update_payee':
      case 'delete_payee':
        const payeeName = arguments_.payeeName as string;
        if (payeeName) {
          this.context.currentSelection = {
            type: 'payee',
            items: [{ id: (result.data as any)?.id || 'unknown', name: payeeName }],
            lastOperation: functionName,
            timestamp: new Date()
          };
        }
        break;
      case 'create_multiple_payees':
        if (result.data && Array.isArray(result.data) && result.data.length > 0) {
          this.context.currentSelection = {
            type: 'payee',
            items: result.data.map((item: any) => ({ id: item.id, name: item.name })),
            lastOperation: functionName,
            timestamp: new Date()
          };
        }
        break;
      case 'delete_multiple_payees':
        const payeeNames = arguments_.payeeNames as string[];
        if (payeeNames && payeeNames.length > 0) {
          this.context.currentSelection = {
            type: 'payee',
            items: payeeNames.map(name => ({ id: 'unknown', name })),
            lastOperation: functionName,
            timestamp: new Date()
          };
        }
        break;
      case 'list_categories':
        if (result.data && Array.isArray(result.data) && result.data.length > 0) {
          this.context.currentSelection = {
            type: 'category',
            items: result.data.map((item: any) => ({
              id: item.id,
              name: item.name,
              type: item.type,
              parent_id: item.parent_id
            })),
            lastOperation: 'list_categories',
            timestamp: new Date()
          };
        }
        break;
      case 'create_category':
      case 'update_category':
      case 'move_category':
      case 'delete_category':
        const categoryName = arguments_.categoryName as string;
        if (categoryName) {
          this.context.currentSelection = {
            type: 'category',
            items: [{
              id: (result.data as any)?.id || 'unknown',
              name: categoryName,
              type: (result.data as any)?.type || arguments_.type as string,
              parent_id: (result.data as any)?.parent_id || arguments_.newParentId as string
            }],
            lastOperation: functionName,
            timestamp: new Date()
          };
        }
        break;
      case 'create_multiple_categories':
        if (result.data && Array.isArray(result.data) && result.data.length > 0) {
          this.context.currentSelection = {
            type: 'category',
            items: result.data.map((item: any) => ({
              id: item.id,
              name: item.name,
              type: item.type,
              parent_id: item.parent_id
            })),
            lastOperation: functionName,
            timestamp: new Date()
          };
        }
        break;
      case 'delete_multiple_categories':
        const categoryNames = arguments_.categoryNames as string[];
        if (categoryNames && categoryNames.length > 0) {
          this.context.currentSelection = {
            type: 'category',
            items: categoryNames.map(name => ({ id: 'unknown', name })),
            lastOperation: functionName,
            timestamp: new Date()
          };
        }
        break;
    }
  }

  private getOperationType(functionName: string): string {
    const operationMap: Record<string, string> = {
      'list_payees': 'search', 'list_categories': 'search',
      'create_payee': 'create', 'create_category': 'create',
      'create_multiple_payees': 'create', 'create_multiple_categories': 'create',
      'update_payee': 'update', 'update_category': 'update',
      'delete_payee': 'delete', 'delete_category': 'delete',
      'delete_multiple_payees': 'delete', 'delete_multiple_categories': 'delete',
      'move_category': 'move', 'merge_payees': 'merge', 'merge_categories': 'merge',
      'reassign_payee_transactions': 'reassign', 'reassign_transactions': 'reassign'
    };
    return operationMap[functionName] || 'unknown';
  }

  public clearContext(): void {
    this.context.messages = [];
    this.context.recentOperations = [];
    this.context.searchHistory = [];
    this.context.currentSelection = undefined;
    this.loadContext(); // Keep the stores loaded
    
    // Update session store
    sessionStore.set(this.sessionId, this.context);
  }

  /**
   * Clear old sessions (cleanup method)
   */
  public static clearOldSessions(maxAge: number = 30 * 60 * 1000): void { // 30 minutes default
    const now = Date.now();
    const entries = Array.from(sessionStore.entries());
    for (const [sessionId, context] of entries) {
      const lastActivity = context.messages.length > 0 
        ? context.messages[context.messages.length - 1].createdAt?.getTime() || 0
        : 0;
      
      if (now - lastActivity > maxAge) {
        sessionStore.delete(sessionId);
      }
    }
  }

  /**
   * Get session statistics
   */
  public static getSessionStats(): { totalSessions: number; activeSessions: number } {
    const now = Date.now();
    let activeSessions = 0;
    
    const values = Array.from(sessionStore.values());
    for (const context of values) {
      const lastActivity = context.messages.length > 0 
        ? context.messages[context.messages.length - 1].createdAt?.getTime() || 0
        : 0;
      
      if (now - lastActivity < 5 * 60 * 1000) { // 5 minutes
        activeSessions++;
      }
    }
    
    return {
      totalSessions: sessionStore.size,
      activeSessions
    };
  }

  /**
   * Get a rich context summary for the AI
   */
  public getContextSummary(): string {
    const context = this.context;
    const summary = {
      // Conversation state
      messagesCount: context.messages.length,
      recentOperationsCount: context.recentOperations.length,
      searchHistoryCount: context.searchHistory.length,
      
      // Current selection (most important for context)
      currentSelection: context.currentSelection ? {
        type: context.currentSelection.type,
        items: context.currentSelection.items,
        lastOperation: context.currentSelection.lastOperation,
        timestamp: context.currentSelection.timestamp
      } : null,
      
      // Recent operations for context
      recentOperations: context.recentOperations.slice(-3).map(op => ({
        operation: op.operation,
        functionName: op.functionName,
        arguments: op.arguments,
        result: op.result,
        timestamp: op.timestamp
      })),
      
      // Search history for context
      searchHistory: context.searchHistory.slice(-3).map(search => ({
        searchTerm: search.searchTerm,
        searchType: search.searchType,
        results: search.results,
        timestamp: search.timestamp
      })),
      
      // Application state
      payeesCount: context.payees.length,
      categoriesCount: context.categories.length,
      transactionsCount: context.transactions.length,
      
      // Sample data for context
      samplePayees: context.payees.slice(0, 5).map(p => ({ id: p.id, name: p.name })),
      sampleCategories: context.categories.slice(0, 5).map(c => ({ 
        id: c.id, 
        name: c.name, 
        type: c.type, 
        parent_id: c.parent_id 
      })),
      sampleTransactions: context.transactions.slice(0, 3).map(tx => ({
        id: tx.id,
        description: tx.description,
        date: tx.date,
        amount: tx.amount,
        payee_id: tx.payee_id,
        category_id: tx.category_id
      }))
    };
    return JSON.stringify(summary, null, 2);
  }

  /**
   * Get context data for AI processing
   */
  public getContextData(): {
    payees: Array<{ id: string; name: string }>;
    categories: Array<{ id: string; name: string; type: string; parent_id?: string | null }>;
    transactions: Array<{ id: string; description: string; date: string; amount: number; payee_id: string; category_id: string }>;
    currentSelection?: {
      type: 'payee' | 'category';
      items: Array<{ id: string; name: string; type?: string; parent_id?: string | null }>;
      lastOperation: string;
      timestamp: Date;
    };
    recentOperations: Array<{
      operation: string;
      functionName: string;
      arguments: Record<string, unknown>;
      result: { success: boolean; data?: unknown; message: string };
      timestamp: Date;
    }>;
  } {
    return {
      payees: this.context.payees,
      categories: this.context.categories,
      transactions: this.context.transactions,
      currentSelection: this.context.currentSelection,
      recentOperations: this.context.recentOperations
    };
  }

  /**
   * Get detailed context for AI processing with enhanced information
   */
  public getDetailedContext(): string {
    const context = this.context;
    let contextText = '';

    // Add current selection context
    if (context.currentSelection) {
      contextText += `\nCURRENT SELECTION:\n`;
      contextText += `Type: ${context.currentSelection.type}\n`;
      contextText += `Last Operation: ${context.currentSelection.lastOperation}\n`;
      contextText += `Items:\n`;
      context.currentSelection.items.forEach(item => {
        contextText += `  - ${item.name} (ID: ${item.id})`;
        if (item.type) contextText += ` [Type: ${item.type}]`;
        if (item.parent_id) contextText += ` [Parent: ${item.parent_id}]`;
        contextText += '\n';
      });
    }

    // Add recent operations context
    if (context.recentOperations.length > 0) {
      contextText += `\nRECENT OPERATIONS:\n`;
      context.recentOperations.slice(-3).forEach(op => {
        contextText += `- ${op.operation}: ${op.functionName} (${op.result.success ? 'SUCCESS' : 'FAILED'})\n`;
        if (op.arguments) {
          Object.entries(op.arguments).forEach(([key, value]) => {
            contextText += `  ${key}: ${value}\n`;
          });
        }
      });
    }

    // Add search history context
    if (context.searchHistory.length > 0) {
      contextText += `\nRECENT SEARCHES:\n`;
      context.searchHistory.slice(-3).forEach(search => {
        contextText += `- ${search.searchType}: "${search.searchTerm}" (${search.results.length} results)\n`;
        search.results.slice(0, 3).forEach(result => {
          contextText += `  - ${result.name} (ID: ${result.id})\n`;
        });
      });
    }

    // Add application state summary
    contextText += `\nAPPLICATION STATE:\n`;
    contextText += `- Payees: ${context.payees.length} total\n`;
    contextText += `- Categories: ${context.categories.length} total\n`;
    contextText += `- Transactions: ${context.transactions.length} total\n`;

    return contextText;
  }

  /**
   * Record a pending action that requires user clarification
   */
  public recordPendingAction(
    action: {
      type: 'clarification' | 'confirmation';
      operation: string;
      parameters: Record<string, unknown>;
      options?: Array<{ id: string; label: string; value: string }>;
      message: string;
    }
  ): void {
    this.context.pendingAction = {
      ...action,
      timestamp: new Date()
    };
    
    // Update session store
    sessionStore.set(this.sessionId, this.context);
  }

  /**
   * Resolve a pending action with user choice
   */
  public resolvePendingAction(choice: string): {
    operation: string;
    parameters: Record<string, unknown>;
  } | null {
    if (!this.context.pendingAction) {
      console.log('🔍 ContextManager - No pending action found');
      return null;
    }

    const pendingAction = this.context.pendingAction;
    console.log('🔍 ContextManager - Resolving pending action:', {
      choice,
      pendingAction: {
        operation: pendingAction.operation,
        parameters: pendingAction.parameters,
        options: pendingAction.options
      }
    });
    
    // Check if this is an account type selection for category creation
    if (pendingAction.operation === 'create_category' && pendingAction.parameters.needsAccountType) {
      const accountTypes = ['Asset', 'Liability', 'Equity', 'Revenue', 'COGS', 'Expense', 'Bank Account', 'Credit Card'];
      const selectedType = accountTypes.find(type => 
        choice.toLowerCase().includes(type.toLowerCase()) || 
        choice === type
      );
      
      if (selectedType) {
        const categoryName = pendingAction.parameters.categoryName as string;
        console.log('🔍 ContextManager - Account type selected:', selectedType);
        
        // Clear the pending action
        this.context.pendingAction = undefined;
        sessionStore.set(this.sessionId, this.context);
        
        return {
          operation: 'create_category',
          parameters: {
            categoryName: categoryName,
            type: selectedType
          }
        };
      }
      
      console.log('🔍 ContextManager - Invalid account type selection:', choice);
      return null;
    }
    
    // Check if this is a confirmation request
    if (pendingAction.type === 'confirmation') {
      const lowerChoice = choice.toLowerCase();
      const confirmationKeywords = ['yes', 'confirm', 'ok', 'okay', 'sure', 'proceed', 'continue', 'do it', 'go ahead'];
      const cancelKeywords = ['no', 'cancel', 'stop', 'abort', 'nevermind', 'never mind'];
      
      if (confirmationKeywords.some(keyword => lowerChoice.includes(keyword))) {
        console.log('🔍 ContextManager - Confirmation accepted');
        
        // Clear the pending action
        this.context.pendingAction = undefined;
        sessionStore.set(this.sessionId, this.context);
        
        return {
          operation: pendingAction.operation,
          parameters: pendingAction.parameters
        };
      } else if (cancelKeywords.some(keyword => lowerChoice.includes(keyword))) {
        console.log('🔍 ContextManager - Confirmation cancelled');
        
        // Clear the pending action
        this.context.pendingAction = undefined;
        sessionStore.set(this.sessionId, this.context);
        
        return null; // Return null to indicate cancellation
      }
      
      console.log('🔍 ContextManager - Unclear confirmation response:', choice);
      return null;
    }
    
    // Enhanced choice parsing for clarification responses
    const lowerChoice = choice.toLowerCase();
    
    // Handle merge category clarification first
    if (pendingAction.operation === 'merge_categories') {
      const category1 = pendingAction.parameters.category1 as string;
      const category2 = pendingAction.parameters.category2 as string;
      
      // Check which category the user wants to keep
      let targetCategory = '';
      let sourceCategory = '';
      
      // Pattern matching for merge responses
      if (lowerChoice.includes(category1.toLowerCase()) && !lowerChoice.includes(category2.toLowerCase())) {
        targetCategory = category1;
        sourceCategory = category2;
      } else if (lowerChoice.includes(category2.toLowerCase()) && !lowerChoice.includes(category1.toLowerCase())) {
        targetCategory = category2;
        sourceCategory = category1;
      } else if (lowerChoice.includes('keep') && lowerChoice.includes('first')) {
        targetCategory = category1;
        sourceCategory = category2;
      } else if (lowerChoice.includes('keep') && lowerChoice.includes('second')) {
        targetCategory = category2;
        sourceCategory = category1;
      } else if (lowerChoice.includes('first')) {
        targetCategory = category1;
        sourceCategory = category2;
      } else if (lowerChoice.includes('second')) {
        targetCategory = category2;
        sourceCategory = category1;
      }
      
      if (targetCategory && sourceCategory) {
        console.log('🔍 ContextManager - Merge choice resolved:', { targetCategory, sourceCategory });
        
        // Clear the pending action
        this.context.pendingAction = undefined;
        sessionStore.set(this.sessionId, this.context);
        
        return {
          operation: 'merge_categories',
          parameters: {
            sourceCategoryName: sourceCategory,
            targetCategoryName: targetCategory
          }
        };
      } else {
        console.log('🔍 ContextManager - Could not resolve merge choice:', choice);
        return null;
      }
    }
    
    // Extract the choice from various response patterns (existing logic for add/create)
    let selectedChoice: string | null = null;
    
    // Pattern 1: "Add it as new category please" -> extract "category"
    const categoryMatch = lowerChoice.match(/(?:add\s+)?(?:it\s+as\s+)?(?:new\s+)?(category|payee)/i);
    if (categoryMatch) {
      selectedChoice = categoryMatch[1];
      console.log('🔍 ContextManager - Pattern 1 match:', selectedChoice);
    }
    
    // Pattern 2: "New Category" or "New Payee" -> extract "category" or "payee"
    const newMatch = lowerChoice.match(/new\s+(category|payee)/i);
    if (newMatch) {
      selectedChoice = newMatch[1];
      console.log('🔍 ContextManager - Pattern 2 match:', selectedChoice);
    }
    
    // Pattern 3: Direct choice "category" or "payee"
    if (lowerChoice.includes('category') && !lowerChoice.includes('payee')) {
      selectedChoice = 'category';
      console.log('🔍 ContextManager - Pattern 3 match: category');
    } else if (lowerChoice.includes('payee') && !lowerChoice.includes('category')) {
      selectedChoice = 'payee';
      console.log('🔍 ContextManager - Pattern 3 match: payee');
    }
    
    // Pattern 4: Exact match with option values
    if (!selectedChoice) {
      const exactMatch = pendingAction.options?.find((option: { id: string; label: string; value: string }) => 
        option.id === choice || option.label === choice || option.value === choice
      );
      if (exactMatch) {
        selectedChoice = exactMatch.id;
        console.log('🔍 ContextManager - Pattern 4 match:', selectedChoice);
      }
    }
    
    if (!selectedChoice) {
      console.log('🔍 ContextManager - No choice pattern matched');
      return null;
    }
    
    console.log('🔍 ContextManager - Selected choice:', selectedChoice);
    
    // Find the selected option
    const selectedOption = pendingAction.options?.find((option: { id: string; label: string; value: string }) => 
      option.id === selectedChoice
    );

    if (!selectedOption) {
      console.log('🔍 ContextManager - No matching option found for choice:', selectedChoice);
      return null;
    }

    // Extract the original item name from pending action parameters
    const originalItemName = pendingAction.parameters.payeeName || pendingAction.parameters.categoryName;
    console.log('🔍 ContextManager - Original item name:', originalItemName);
    
    // Update parameters based on the choice and original item name
    const resolvedParameters = {
      ...pendingAction.parameters,
      resolvedChoice: selectedOption.value,
      // Ensure the correct parameter is set based on the choice
      ...(selectedChoice === 'category' ? { categoryName: originalItemName } : {}),
      ...(selectedChoice === 'payee' ? { payeeName: originalItemName } : {})
    };

    console.log('🔍 ContextManager - Resolved parameters:', resolvedParameters);

    // Clear the pending action
    this.context.pendingAction = undefined;
    
    // Update session store
    sessionStore.set(this.sessionId, this.context);

    return {
      operation: selectedOption.value, // Use the selected operation
      parameters: resolvedParameters
    };
  }

  /**
   * Check if there's a pending action that needs clarification
   */
  public hasPendingAction(): boolean {
    return !!this.context.pendingAction;
  }

  /**
   * Get the current pending action
   */
  public getPendingAction(): {
    type: 'clarification' | 'confirmation';
    operation: string;
    parameters: Record<string, unknown>;
    options?: Array<{ id: string; label: string; value: string }>;
    message: string;
    timestamp: Date;
  } | undefined {
    return this.context.pendingAction;
  }

  /**
   * Record user choice for context
   */
  public recordUserChoice(choice: string, context: string): void {
    this.context.userChoices = this.context.userChoices || [];
    this.context.userChoices.push({
      choice,
      context,
      timestamp: new Date()
    });

    // Keep only the last 5 choices
    if (this.context.userChoices.length > 5) {
      this.context.userChoices = this.context.userChoices.slice(-5);
    }
    
    // Update session store
    sessionStore.set(this.sessionId, this.context);
  }

  /**
   * Get recent user choices for context
   */
  public getRecentUserChoices(): Array<{
    choice: string;
    context: string;
    timestamp: Date;
  }> {
    return this.context.userChoices || [];
  }

  /**
 * Track operations within the current batch for intra-batch context resolution
 */
private batchOperations: Array<{
  operation: string;
  parameters: Record<string, unknown>;
  result: OperationResult;
  sequenceNumber: number;
}> = [];

public startBatch(): void {
  this.batchOperations = [];
}

public recordBatchOperation(
  operation: string,
  parameters: Record<string, unknown>,
  result: OperationResult,
  sequenceNumber: number
): void {
  this.batchOperations.push({
    operation,
    parameters,
    result,
    sequenceNumber
  });
}

public resolveBatchContext(userMessage: string, currentSequence: number): Partial<ContextResolution['resolvedReferences']> | null {
  // Look for references that previous operations in this batch can resolve
  const previousOperations = this.batchOperations.filter(op => op.sequenceNumber < currentSequence);
  
  // Process operations in reverse order (most recent first)
  for (const op of previousOperations.reverse()) {
    // Handle category operations
    if (op.operation === 'update_category' || op.operation === 'create_category') {
      const newName = op.parameters.newName || op.parameters.categoryName;
      if (newName && userMessage.toLowerCase().includes(newName.toString().toLowerCase())) {
        const resultData = op.result.data as any;
        return {
          categoryName: newName as string,
          categoryId: resultData?.id || resultData?.updatedCategory?.id || resultData?.createdCategory?.id,
          categoryType: resultData?.type || resultData?.updatedCategory?.type || resultData?.createdCategory?.type
        };
      }
    }
    
    // Handle payee operations
    if (op.operation === 'create_payee' || op.operation === 'update_payee') {
      const newName = op.parameters.newName || op.parameters.payeeName;
      if (newName && userMessage.toLowerCase().includes(newName.toString().toLowerCase())) {
        const resultData = op.result.data as any;
        return {
          payeeName: newName as string,
          payeeId: resultData?.id || resultData?.updatedPayee?.id || resultData?.createdPayee?.id
        };
      }
    }
  }
  
  return null;
}

public completeBatch(): void {
  // Move batch operations to regular operations history
  this.context.recentOperations.push(...this.batchOperations.map(batchOp => ({
    operation: this.getOperationType(batchOp.operation),
    functionName: batchOp.operation,
    arguments: batchOp.parameters,
    result: {
      success: batchOp.result.success,
      data: batchOp.result.data,
      message: batchOp.result.message
    },
    timestamp: new Date()
  })));
  
  this.batchOperations = [];
  this.refreshContext();
}
}
