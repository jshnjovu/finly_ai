import { 
  AIHandlerConfig, 
  AIResponse, 
  OperationResult, 
  CategoryOperation, 
  PayeeOperation,
  BatchOperation,
  PayeesStore,
  CategoriesStore,
  ConversationContext,
  ContextResolution
} from './types';
import { CategoryExecutor } from './category-executor';
import { PayeeExecutor } from './payee-executor';
import { ChatService } from './chat-service';
import { ContextManager } from './context-manager';

export class AIHandler {
  private config: AIHandlerConfig;
  private payeesStore: PayeesStore;
  private categoriesStore: CategoriesStore;
  private categoryExecutor: CategoryExecutor;
  private payeeExecutor: PayeeExecutor;
  private chatService: ChatService;
  private contextManager: ContextManager;

  constructor(config: AIHandlerConfig) {
    this.config = config;
    this.payeesStore = config.payeesStore;
    this.categoriesStore = config.categoriesStore;
    this.categoryExecutor = new CategoryExecutor(config.companyId);
    this.payeeExecutor = new PayeeExecutor(config.companyId);
    this.chatService = new ChatService(config.apiKey, config.companyId);
    // Use a stable session ID based on company ID for persistence across requests
    this.contextManager = new ContextManager(`company-${config.companyId}`, config.companyId, config.serverStoreAdapter);
  }

  /**
   * Execute a resolved action from pending clarification
   */
  private async executeResolvedAction(resolvedAction: {
    operation: string;
    parameters: Record<string, unknown>;
  }): Promise<AIResponse> {
    try {
      console.log('🔧 AI Handler - Executing resolved action:', resolvedAction);
      
      // Check if this is a category creation that needs account type clarification
      if (resolvedAction.operation === 'create_category') {
        const categoryName = resolvedAction.parameters.categoryName as string;
        if (!resolvedAction.parameters.type) {
          // Ask for account type clarification
          console.log('🔧 AI Handler - Category creation needs account type clarification');
          return {
            type: 'clarification',
            content: `To create the category "${categoryName}", I need to know what type of account it should be. The options are Asset, Liability, Equity, Revenue, COGS, Expense, Bank Account, or Credit Card. Could you please specify the type for this category?`,
            requiresConfirmation: true,
            pendingAction: {
              type: 'clarification',
              operation: 'create_category',
              parameters: {
                categoryName: categoryName,
                needsAccountType: true
              },
              options: [
                { id: 'Asset', label: 'Asset', value: 'Asset' },
                { id: 'Liability', label: 'Liability', value: 'Liability' },
                { id: 'Equity', label: 'Equity', value: 'Equity' },
                { id: 'Revenue', label: 'Revenue', value: 'Revenue' },
                { id: 'COGS', label: 'COGS', value: 'COGS' },
                { id: 'Expense', label: 'Expense', value: 'Expense' },
                { id: 'Bank Account', label: 'Bank Account', value: 'Bank Account' },
                { id: 'Credit Card', label: 'Credit Card', value: 'Credit Card' }
              ],
              message: `Account type needed for category "${categoryName}"`
            }
          };
        }
      }
      
      // Route to appropriate executor based on operation
      if (resolvedAction.operation.startsWith('create_payee')) {
        const result = await this.payeeExecutor.executeOperation({
          operation: resolvedAction.operation as any,
          params: resolvedAction.parameters
        });
        
        if (result.success) {
          this.contextManager.recordOperation(
            resolvedAction.operation,
            resolvedAction.parameters,
            { success: true, data: result.data, message: result.message }
          );
          
          // Generate UI refresh instructions for resolved actions
          const uiRefresh = this.getUIRefreshInstructions(
            result.data, 
            this.getOperationTypeFromName(resolvedAction.operation), 
            undefined, 
            { name: resolvedAction.operation, arguments: resolvedAction.parameters }
          );
          
          // Generate conversational response for resolved actions
          const conversationalContent = await this.chatService.generateConversationalResponse(
            `Confirmed ${resolvedAction.operation.replace(/_/g, ' ')}`,
            result,
            { name: resolvedAction.operation, arguments: resolvedAction.parameters },
            'success'
          );
          
          return {
            type: 'success',
            content: conversationalContent,
            data: result.data,
            functionCall: {
              name: resolvedAction.operation,
              arguments: resolvedAction.parameters
            },
            uiRefresh
          };
        } else {
          return {
            type: 'error',
            content: result.message,
            errors: result.errors || [{
              type: 'execution',
              message: result.message
            }]
          };
        }
      } else if (resolvedAction.operation.startsWith('create_category')) {
        const result = await this.categoryExecutor.executeOperation({
          operation: resolvedAction.operation as any,
          params: resolvedAction.parameters
        });
        
        if (result.success) {
          this.contextManager.recordOperation(
            resolvedAction.operation,
            resolvedAction.parameters,
            { success: true, data: result.data, message: result.message }
          );
          
          // Generate UI refresh instructions for resolved actions
          const uiRefresh = this.getUIRefreshInstructions(
            result.data, 
            this.getOperationTypeFromName(resolvedAction.operation), 
            undefined, 
            { name: resolvedAction.operation, arguments: resolvedAction.parameters }
          );
          
          // Generate conversational response for resolved actions
          const conversationalContent = await this.chatService.generateConversationalResponse(
            `Confirmed ${resolvedAction.operation.replace(/_/g, ' ')}`,
            result,
            { name: resolvedAction.operation, arguments: resolvedAction.parameters },
            'success'
          );
          
          return {
            type: 'success',
            content: conversationalContent,
            data: result.data,
            functionCall: {
              name: resolvedAction.operation,
              arguments: resolvedAction.parameters
            },
            uiRefresh
          };
        } else {
          return {
            type: 'error',
            content: result.message,
            errors: result.errors || [{
              type: 'execution',
              message: result.message
            }]
          };
        }
      } else if (resolvedAction.operation.startsWith('delete_category') || 
                 resolvedAction.operation.startsWith('delete_multiple_categories') ||
                 resolvedAction.operation.startsWith('move_category') ||
                 resolvedAction.operation.startsWith('merge_categories')) {
        // For destructive operations, execute with confirmed flag
        const result = await this.categoryExecutor.executeOperation({
          operation: resolvedAction.operation as any,
          params: resolvedAction.parameters
        }, true); // confirmed = true
        
        if (result.success) {
          this.contextManager.recordOperation(
            resolvedAction.operation,
            resolvedAction.parameters,
            { success: true, data: result.data, message: result.message }
          );
          
          // Generate UI refresh instructions for resolved actions
          const uiRefresh = this.getUIRefreshInstructions(
            result.data, 
            this.getOperationTypeFromName(resolvedAction.operation), 
            undefined, 
            { name: resolvedAction.operation, arguments: resolvedAction.parameters }
          );
          
          // Generate conversational response for resolved actions
          const conversationalContent = await this.chatService.generateConversationalResponse(
            `Confirmed ${resolvedAction.operation.replace(/_/g, ' ')}`,
            result,
            { name: resolvedAction.operation, arguments: resolvedAction.parameters },
            'success'
          );
          
          return {
            type: 'success',
            content: conversationalContent,
            data: result.data,
            functionCall: {
              name: resolvedAction.operation,
              arguments: resolvedAction.parameters
            },
            uiRefresh
          };
        } else {
          return {
            type: 'error',
            content: result.message,
            errors: result.errors || [{
              type: 'execution',
              message: result.message
            }]
          };
        }
      } else if (resolvedAction.operation.startsWith('delete_payee') || 
                 resolvedAction.operation.startsWith('delete_multiple_payees') ||
                 resolvedAction.operation.startsWith('merge_payees')) {
        // For destructive payee operations, execute with confirmed flag
        const result = await this.payeeExecutor.executeOperation({
          operation: resolvedAction.operation as any,
          params: resolvedAction.parameters
        }, true); // confirmed = true
        
        if (result.success) {
          this.contextManager.recordOperation(
            resolvedAction.operation,
            resolvedAction.parameters,
            { success: true, data: result.data, message: result.message }
          );
          
          // Generate UI refresh instructions for resolved actions
          const uiRefresh = this.getUIRefreshInstructions(
            result.data, 
            this.getOperationTypeFromName(resolvedAction.operation), 
            undefined, 
            { name: resolvedAction.operation, arguments: resolvedAction.parameters }
          );
          
          // Generate conversational response for resolved actions
          const conversationalContent = await this.chatService.generateConversationalResponse(
            `Confirmed ${resolvedAction.operation.replace(/_/g, ' ')}`,
            result,
            { name: resolvedAction.operation, arguments: resolvedAction.parameters },
            'success'
          );
          
          return {
            type: 'success',
            content: conversationalContent,
            data: result.data,
            functionCall: {
              name: resolvedAction.operation,
              arguments: resolvedAction.parameters
            },
            uiRefresh
          };
        } else {
          return {
            type: 'error',
            content: result.message,
            errors: result.errors || [{
              type: 'execution',
              message: result.message
            }]
          };
        }
      } else {
        // Handle other operations
        const result = await this.categoryExecutor.executeOperation({
          operation: resolvedAction.operation as any,
          params: resolvedAction.parameters
        });
        
        if (result.success) {
          this.contextManager.recordOperation(
            resolvedAction.operation,
            resolvedAction.parameters,
            { success: true, data: result.data, message: result.message }
          );
          
          // Generate UI refresh instructions for resolved actions
          const uiRefresh = this.getUIRefreshInstructions(
            result.data, 
            this.getOperationTypeFromName(resolvedAction.operation), 
            undefined, 
            { name: resolvedAction.operation, arguments: resolvedAction.parameters }
          );
          
          // Generate conversational response for resolved actions
          const conversationalContent = await this.chatService.generateConversationalResponse(
            `Confirmed ${resolvedAction.operation.replace(/_/g, ' ')}`,
            result,
            { name: resolvedAction.operation, arguments: resolvedAction.parameters },
            'success'
          );
          
          return {
            type: 'success',
            content: conversationalContent,
            data: result.data,
            functionCall: {
              name: resolvedAction.operation,
              arguments: resolvedAction.parameters
            },
            uiRefresh
          };
        } else {
          return {
            type: 'error',
            content: result.message,
            errors: result.errors || [{
              type: 'execution',
              message: result.message
            }]
          };
        }
      }
      
    } catch (error) {
      console.error('❌ AI Handler - Error executing resolved action:', error);
      return {
        type: 'error',
        content: 'Failed to execute the resolved action. Please try again.',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Main entry point for processing user messages
   */
  async processUserMessage(userMessage: string): Promise<AIResponse> {
    try {
      console.log('🤖 AI Handler - Processing message:', userMessage);
      
      // Check if there's a pending action that needs to be resolved
      if (this.contextManager.hasPendingAction()) {
        console.log('🔄 AI Handler - Found pending action, attempting to resolve');
        const pendingAction = this.contextManager.getContext().pendingAction;
        console.log('🔄 AI Handler - Pending action details:', {
          type: pendingAction?.type,
          operation: pendingAction?.operation,
          parameters: pendingAction?.parameters
        });
        
        const resolvedAction = this.contextManager.resolvePendingAction(userMessage);
        if (resolvedAction) {
          console.log('🔄 AI Handler - Successfully resolved pending action:', resolvedAction);
          
          // Record the user choice
          this.contextManager.recordUserChoice(userMessage, 'Resolved pending action');
          
          // Execute the resolved action
          return await this.executeResolvedAction(resolvedAction);
        } else {
          console.log('🔄 AI Handler - Failed to resolve pending action for message:', userMessage);
          console.log('🔄 AI Handler - User message was:', userMessage);
          console.log('🔄 AI Handler - Will continue with normal processing');
        }
      } else {
        console.log('🔄 AI Handler - No pending action found');
      }
      
      // Add user message to conversation context
      this.contextManager.addMessage({
        role: 'user',
        content: userMessage
      });
      
      // Resolve ambiguous references using context
      const contextResolution = this.contextManager.resolveReferences(userMessage);
      console.log('🧠 AI Handler - Context resolution:', contextResolution);
      
      // Detect operation type based on user message
      const operationType = this.detectOperationType(userMessage);
      console.log('🔍 AI Handler - Detected operation type:', operationType);
      
      // Refresh data to ensure we have the latest information
      await this.refreshData();
      console.log('🔄 AI Handler - Data refreshed');
      
      // Use context manager data for AI processing
      const contextData = this.contextManager.getContextData();
      const context = {
        payees: contextData.payees,
        categories: contextData.categories
      };
      console.log('📊 AI Handler - Context prepared:', {
        payeesCount: context.payees.length,
        categoriesCount: context.categories.length,
        hasCurrentSelection: !!contextData.currentSelection,
        recentOperationsCount: contextData.recentOperations.length
      });
      
      // Get message history for conversation context
      const messageHistory = this.contextManager.getContext().messages.map(msg => ({
        role: msg.role,
        content: msg.content
      }));

      // Send message with context-aware enhancements and full conversation history
      const response = await this.sendMessageWithContext(userMessage, context, operationType, contextResolution, messageHistory);
      console.log('💬 AI Handler - ChatService response:', {
        type: response.type,
        content: response.content?.substring(0, 100) + '...',
        hasData: !!response.data
      });
      
      // Handle clarification responses
      if (response.type === 'clarification' && response.pendingAction) {
        console.log('🔄 AI Handler - Recording pending action for clarification');
        this.contextManager.recordPendingAction(response.pendingAction);
      }
      
      // Handle confirmation responses
      if (response.type === 'confirmation' && response.pendingAction) {
        console.log('🔄 AI Handler - Recording pending action for confirmation');
        this.contextManager.recordPendingAction(response.pendingAction);
      }
      
      // Record successful operations in context
      if (response.type === 'success' && response.functionCall) {
        this.contextManager.recordOperation(
          response.functionCall.name,
          response.functionCall.arguments,
          { success: true, data: response.data, message: response.content }
        );
        
        // Record search operations specifically
        if (response.functionCall.name === 'list_payees' && response.data && Array.isArray(response.data)) {
          const searchTerm = response.functionCall.arguments.searchTerm as string;
          if (searchTerm) {
            this.contextManager.recordSearch(searchTerm, 'payee', response.data);
          }
        } else if (response.functionCall.name === 'list_categories' && response.data && Array.isArray(response.data)) {
          const searchTerm = response.functionCall.arguments.searchTerm as string;
          if (searchTerm) {
            this.contextManager.recordSearch(searchTerm, 'category', response.data);
          }
        }
        
        // Refresh context data after operations to ensure it's up-to-date
        this.contextManager.refreshContext();
        
        // Log context for debugging
        console.log('🧠 AI Handler - Context after operation:', {
          currentSelection: this.contextManager.getContext().currentSelection,
          recentOperationsCount: this.contextManager.getContext().recentOperations.length,
          lastOperation: this.contextManager.getContext().recentOperations[this.contextManager.getContext().recentOperations.length - 1]
        });
      }
      
      // Add UI refresh instructions to the response
      if (response.type === 'success' && response.data) {
        console.log('🎯 AI Handler - Generating UI refresh instructions...');
        response.uiRefresh = this.getUIRefreshInstructions(response.data, operationType, userMessage, response.functionCall);
        console.log('🎨 AI Handler - UI refresh instructions:', response.uiRefresh);
      }
      
      // Add assistant message to conversation context
      this.contextManager.addMessage({
        role: 'assistant',
        content: response.content,
        isError: response.type === 'error'
      });
      
      console.log('✅ AI Handler - Processing completed');
      console.log('📋 AI Handler - Context summary:', this.contextManager.getContextSummary());
      return response;
      
    } catch (error) {
      console.error('❌ AI Handler - Error:', error);
      return {
        type: 'error',
        content: 'Sorry, I encountered an error processing your request. Please try again.',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error occurred'
        }]
      };
    }
  }

  /**
   * Send message with context-aware enhancements
   */
  private async sendMessageWithContext(
    userMessage: string,
    context: { payees: Array<{ name: string }>; categories: Array<{ name: string; type: string; parent_id?: string | null }> },
    operationType: 'category' | 'payee' | 'mixed' | 'general',
    contextResolution: ContextResolution,
    messageHistory?: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>
  ): Promise<AIResponse> {
    // Check if this is a search query (should not be enhanced with context)
    const isSearchQuery = this.isSearchQuery(userMessage);
    
    // Enhance user message with resolved context if available and not a search query
    let enhancedMessage = userMessage;
    
    if (!isSearchQuery && contextResolution.confidence !== 'low' && Object.keys(contextResolution.resolvedReferences).length > 0) {
      const resolved = contextResolution.resolvedReferences;
      console.log('🔧 AI Handler - Enhancing message with resolved context:', resolved);
      
      // Handle multiple item references first
      if (resolved.categoryNames && Array.isArray(resolved.categoryNames) && resolved.categoryNames.length > 1) {
        // Replace collective references with specific category names
        const categoryNamesList = resolved.categoryNames.map(name => `"${name}"`).join(', ');
        enhancedMessage = enhancedMessage.replace(/\b(all\s+of\s+them|them\s+all|all\s+them|all\s+\d+\s+of\s+them|them)\b/gi, categoryNamesList);
        enhancedMessage = enhancedMessage.replace(/\b(delete\s+all\s+\d+)\b/gi, `delete ${categoryNamesList}`);
        enhancedMessage = enhancedMessage.replace(/\b(remove\s+all\s+\d+)\b/gi, `remove ${categoryNamesList}`);
        console.log('🔧 AI Handler - Enhanced message with multiple categories:', enhancedMessage);
      } else if (resolved.payeeNames && Array.isArray(resolved.payeeNames) && resolved.payeeNames.length > 1) {
        // Replace collective references with specific payee names
        const payeeNamesList = resolved.payeeNames.map(name => `"${name}"`).join(', ');
        enhancedMessage = enhancedMessage.replace(/\b(all\s+of\s+them|them\s+all|all\s+them|all\s+\d+\s+of\s+them|them)\b/gi, payeeNamesList);
        enhancedMessage = enhancedMessage.replace(/\b(delete\s+all\s+\d+)\b/gi, `delete ${payeeNamesList}`);
        enhancedMessage = enhancedMessage.replace(/\b(remove\s+all\s+\d+)\b/gi, `remove ${payeeNamesList}`);
        console.log('🔧 AI Handler - Enhanced message with multiple payees:', enhancedMessage);
      } else if (resolved.payeeName) {
        // Replace various forms of payee references
        enhancedMessage = enhancedMessage.replace(/\b(it|this|that)\b/gi, `"${resolved.payeeName}"`);
        enhancedMessage = enhancedMessage.replace(/\b(this\s+payee|that\s+payee|the\s+payee)\b/gi, `"${resolved.payeeName}"`);
      } else if (resolved.categoryName) {
        // Replace various forms of category references
        enhancedMessage = enhancedMessage.replace(/\b(it|this|that)\b/gi, `"${resolved.categoryName}"`);
        enhancedMessage = enhancedMessage.replace(/\b(this\s+category|that\s+category|the\s+category)\b/gi, `"${resolved.categoryName}"`);
      }
      
      console.log('🔧 AI Handler - Enhanced message:', enhancedMessage);
    } else if (isSearchQuery) {
      console.log('🔍 AI Handler - Search query detected, skipping context enhancement');
    }
    
    // Send the enhanced message to the chat service with rich conversation context
    const conversationContext = {
      currentSelection: this.contextManager.getContext().currentSelection,
      recentOperations: this.contextManager.getContext().recentOperations,
      detailedContext: this.contextManager.getDetailedContext()
    };
    
    console.log('🔧 AI Handler - Final message being sent to AI:');
    console.log('   Original message:', userMessage);
    console.log('   Enhanced message:', enhancedMessage);
    console.log('   Context resolution:', contextResolution);
    console.log('   Conversation context:', conversationContext);
    
    // If we have resolved context, add it to the message for better AI understanding
    let finalMessage = enhancedMessage;
    if (contextResolution.confidence !== 'low' && Object.keys(contextResolution.resolvedReferences).length > 0) {
      const resolved = contextResolution.resolvedReferences;
      if (resolved.categoryNames && Array.isArray(resolved.categoryNames) && resolved.categoryNames.length > 1) {
        finalMessage += `\n\nContext: You are referring to multiple categories: ${resolved.categoryNames.map(name => `"${name}"`).join(', ')}. Use delete_multiple_categories to delete all of them at once.`;
      } else if (resolved.payeeNames && Array.isArray(resolved.payeeNames) && resolved.payeeNames.length > 1) {
        finalMessage += `\n\nContext: You are referring to multiple payees: ${resolved.payeeNames.map(name => `"${name}"`).join(', ')}. Use delete_multiple_payees to delete all of them at once.`;
      } else if (resolved.categoryName && resolved.parentCategoryName) {
        finalMessage += `\n\nContext: You are referring to the category "${resolved.categoryName}" (ID: ${resolved.categoryId}, Type: ${resolved.categoryType || 'unknown'}). Its parent category is "${resolved.parentCategoryName}" (ID: ${resolved.parentCategoryId}).`;
      } else if (resolved.categoryName) {
        finalMessage += `\n\nContext: You are referring to the category "${resolved.categoryName}" (ID: ${resolved.categoryId}, Type: ${resolved.categoryType || 'unknown'}).`;
      } else if (resolved.payeeName) {
        finalMessage += `\n\nContext: You are referring to the payee "${resolved.payeeName}" (ID: ${resolved.payeeId}).`;
      }
    }
    
          return await this.chatService.sendMessage(finalMessage, context, operationType, conversationContext, messageHistory);
  }

  /**
   * Check if the message is a search query
   */
  private isSearchQuery(userMessage: string): boolean {
    const lowerMessage = userMessage.toLowerCase();
    const searchPatterns = [
      /\b(look\s+for|search\s+for|find|show\s+me)\b/i,
      /\b(in\s+(payees|categories))\b/i,
      /\b(containing|with\s+name)\b/i
    ];
    
    return searchPatterns.some(pattern => pattern.test(lowerMessage));
  }

  /**
   * Detect the type of operation the user wants to perform
   */
  private detectOperationType(userMessage: string): 'category' | 'payee' | 'mixed' | 'general' {
    const lowerMessage = userMessage.toLowerCase();
    
    // Category keywords
    const categoryKeywords = [
      'category', 'categories', 'account', 'accounts', 'chart of accounts',
      'asset', 'assets', 'liability', 'liabilities', 'equity', 'revenue', 
      'expense', 'expenses', 'cogs', 'cost of goods sold', 'bank account',
      'credit card', 'parent category', 'subcategory', 'hierarchy'
    ];
    
    // Payee keywords
    const payeeKeywords = [
      'payee', 'payees', 'vendor', 'vendors', 'supplier', 'suppliers',
      'client', 'clients', 'customer', 'customers', 'merchant', 'merchants'
    ];
    
    // Specific operation patterns
    const categoryOperationPatterns = [
      'change the parent category',
      'rename this category',
      'change the type of this category',
      'update the parent category',
      'move this category',
      'add these categories',
      'create these categories',
      'delete this category',
      'remove this category',
      'update this category',
      'change this category',
      'delete category',
      'remove category',
      'update category',
      'rename category',
      'change category',
      'move category',
      'create category',
      'add category',
      // Multiple operations patterns
      'delete all',
      'delete them',
      'delete these',
      'remove all',
      'remove them',
      'remove these',
      'delete multiple',
      'remove multiple',
      'all of them',
      'them all',
      'both of them',
      'all 3 of them',
      'all 2 of them',
      'all 4 of them',
      'all 5 of them'
    ];
    
    const payeeOperationPatterns = [
      'merge this payee',
      'rename this payee',
      'delete this payee',
      'remove this payee',
      'update this payee',
      'change this payee',
      'combine payees',
      'add these payees',
      'create these payees',
      'delete payee',
      'remove payee',
      'update payee',
      'rename payee',
      'change payee',
      // Multiple operations patterns
      'delete all',
      'delete them',
      'delete these',
      'remove all',
      'remove them',
      'remove these',
      'delete multiple',
      'remove multiple',
      'all of them',
      'them all',
      'both of them',
      'all 3 of them',
      'all 2 of them',
      'all 4 of them',
      'all 5 of them'
    ];
    
    // Check for specific operation patterns first
    const categoryPatternMatches = categoryOperationPatterns.filter(pattern => 
      lowerMessage.includes(pattern)
    ).length;
    
    const payeePatternMatches = payeeOperationPatterns.filter(pattern => 
      lowerMessage.includes(pattern)
    ).length;
    
    // Count keyword matches
    const categoryMatches = categoryKeywords.filter(keyword => 
      lowerMessage.includes(keyword)
    ).length;
    
    const payeeMatches = payeeKeywords.filter(keyword => 
      lowerMessage.includes(keyword)
    ).length;
    
    // Determine operation type with pattern priority
    if (categoryPatternMatches > 0 && payeePatternMatches > 0) {
      return 'mixed';
    } else if (categoryPatternMatches > 0 || (categoryMatches > 0 && categoryMatches > payeeMatches)) {
      return 'category';
    } else if (payeePatternMatches > 0 || (payeeMatches > 0 && payeeMatches > categoryMatches)) {
      return 'payee';
    } else if (categoryMatches > 0 && payeeMatches > 0) {
      return 'mixed';
    } else {
      // For vague messages without explicit keywords, default to general
      // This will trigger clarification instead of making assumptions
      return 'general';
    }
  }

  /**
   * Refresh data from stores to ensure we have the latest information
   */
  private async refreshData(): Promise<void> {
    try {
      await Promise.all([
        this.payeesStore.refreshPayees(),
        this.categoriesStore.refreshCategories()
      ]);
    } catch (error) {
      console.error('Error refreshing data:', error);
      // Continue processing even if refresh fails
    }
  }

  /**
   * Execute a batch operation with dependencies
   */
  async executeBatchOperation(batchOperation: BatchOperation): Promise<AIResponse> {
    console.log('🔄 AIHandler - Executing batch operation with', batchOperation.operations.length, 'operations');
    
    // Start batch context tracking
    this.contextManager.startBatch();
    
    const results: OperationResult[] = [];
    const errors: string[] = [];
    let shouldStop = false;
    
    for (let i = 0; i < batchOperation.operations.length && !shouldStop; i++) {
      const operation = batchOperation.operations[i];
      console.log(`🔄 AIHandler - Executing operation ${i + 1}/${batchOperation.operations.length}:`, operation.operation);
      
      try {
        // Check if we need to resolve context from previous operations in this batch
        const batchContext = this.contextManager.resolveBatchContext(
          'batch operation', // Using generic message since BatchOperation doesn't have originalMessage
          i
        );
        
        // Merge batch context with operation parameters
        if (batchContext) {
          Object.assign(operation.params, batchContext);
          console.log('🔍 AIHandler - Applied batch context:', batchContext);
        }
        
        let result: OperationResult;
        
        if (this.isCategoryOperation(operation)) {
          result = await this.executeCategoryOperation(operation);
        } else if (this.isPayeeOperation(operation)) {
          result = await this.executePayeeOperation(operation);
        } else {
          result = {
            success: false,
            message: `Unknown operation type: ${(operation as any).operation}`,
            errors: [{ type: 'execution', message: 'Unknown operation type' }]
          };
        }
        
        // Record the operation in batch context
        this.contextManager.recordBatchOperation(
          operation.operation,
          operation.params,
          result,
          i
        );
        
        results.push(result);
        
        // If operation failed and it's critical for subsequent operations, stop
        if (!result.success && this.isOperationCriticalForBatch(operation, batchOperation.operations, i)) {
          console.log('🛑 AIHandler - Critical operation failed, stopping batch');
          errors.push(`Critical operation failed: ${result.message}`);
          shouldStop = true;
        }
        
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error(`❌ AIHandler - Error in operation ${i + 1}:`, error);
        errors.push(`Operation ${i + 1} failed: ${errorMessage}`);
        
        results.push({
          success: false,
          message: errorMessage,
          errors: [{ type: 'execution', message: errorMessage }]
        });
        
        // Stop batch if critical operation fails
        if (this.isOperationCriticalForBatch(operation, batchOperation.operations, i)) {
          shouldStop = true;
        }
      }
    }
    
    // Complete batch context tracking
    this.contextManager.completeBatch();
    
    // Generate comprehensive response
    return this.generateBatchResponse(results, errors, batchOperation);
  }

  private isOperationCriticalForBatch(
    failedOperation: CategoryOperation | PayeeOperation,
    allOperations: (CategoryOperation | PayeeOperation)[],
    failedIndex: number
  ): boolean {
    // Check if subsequent operations depend on this one
    // For example, if we're renaming a category and later operations reference the new name
    
    if (failedOperation.operation === 'update_category' && failedOperation.params.newName) {
      const newName = failedOperation.params.newName.toString().toLowerCase();
      
      // Check if any subsequent operations reference the new name
      for (let i = failedIndex + 1; i < allOperations.length; i++) {
        const nextOp = allOperations[i];
        const nextOpStr = JSON.stringify(nextOp.params).toLowerCase();
        if (nextOpStr.includes(newName)) {
          return true; // Subsequent operations depend on this rename
        }
      }
    }
    
    return false;
  }

  private generateBatchResponse(
    results: OperationResult[],
    errors: string[],
    batchOperation: BatchOperation
  ): AIResponse {
    const successCount = results.filter(r => r.success).length;
    const totalCount = results.length;
    
    let message = '';
    const uiRefreshData: any = {
      refreshPayees: false,
      refreshCategories: false,
      operationType: 'mixed'
    };
    
    if (successCount === totalCount) {
      message = `✅ Successfully completed all ${totalCount} operations:\n`;
      results.forEach((result, index) => {
        message += `${index + 1}. ${result.message}\n`;
      });
    } else if (successCount > 0) {
      message = `⚠️ Completed ${successCount} of ${totalCount} operations:\n`;
      results.forEach((result, index) => {
        const status = result.success ? '✅' : '❌';
        message += `${index + 1}. ${status} ${result.message}\n`;
      });
    } else {
      message = `❌ All operations failed:\n`;
      results.forEach((result, index) => {
        message += `${index + 1}. ${result.message}\n`;
      });
    }
    
    // Determine what UI refresh is needed
    results.forEach(result => {
      if (result.success && result.entityType === 'payee') {
        uiRefreshData.refreshPayees = true;
      }
      if (result.success && result.entityType === 'category') {
        uiRefreshData.refreshCategories = true;
      }
    });
    
    return {
      type: successCount === totalCount ? 'success' : (successCount > 0 ? 'partial_success' : 'error'),
      content: message.trim(),
      data: {
        results,
        completedOperations: successCount,
        totalOperations: totalCount,
        errors: errors.length > 0 ? errors : undefined
      },
      uiRefresh: uiRefreshData
    };
  }

  /**
   * Type guards for operation types
   */
  private isCategoryOperation(operation: CategoryOperation | PayeeOperation): operation is CategoryOperation {
    return operation.operation.startsWith('create_category') ||
           operation.operation.startsWith('update_category') ||
           operation.operation.startsWith('delete_category') ||
           operation.operation.startsWith('move_category') ||
           operation.operation.startsWith('merge_categories') ||
           operation.operation.startsWith('list_categories') ||
           operation.operation.startsWith('reassign_transactions') ||
           operation.operation.startsWith('download_categories');
  }

  private isPayeeOperation(operation: CategoryOperation | PayeeOperation): operation is PayeeOperation {
    return operation.operation.startsWith('create_payee') ||
           operation.operation.startsWith('update_payee') ||
           operation.operation.startsWith('delete_payee') ||
           operation.operation.startsWith('merge_payees') ||
           operation.operation.startsWith('list_payees');
  }

  /**
   * Execute category operations using the CategoryExecutor
   */
  private async executeCategoryOperation(operation: CategoryOperation): Promise<OperationResult> {
    return await this.categoryExecutor.executeOperation(operation);
  }

  /**
   * Execute payee operations using the PayeeExecutor
   */
  private async executePayeeOperation(operation: PayeeOperation): Promise<OperationResult> {
    return await this.payeeExecutor.executeOperation(operation);
  }

  /**
   * Generate UI refresh instructions based on the operation performed
   */
  private getUIRefreshInstructions(data: any, operationType: 'category' | 'payee' | 'mixed' | 'general', userMessage?: string, functionCall?: any): {
    refreshPayees?: boolean;
    refreshCategories?: boolean;
    highlightPayeeId?: string;
    highlightCategoryId?: string;
    operationType?: 'category' | 'payee' | 'mixed' | 'general';
    searchTerm?: string;
    searchType?: 'payee' | 'category';
    clearSearch?: boolean;
    searchResults?: {
      payees?: Array<{ id: string; name: string }>;
      categories?: Array<{ id: string; name: string; type: string; parent_id?: string | null }>;
    };
  } {
    console.log('🎯 AI Handler - getUIRefreshInstructions called with:', {
      data: data,
      dataType: typeof data,
      isArray: Array.isArray(data),
      operationType: operationType,
      userMessage: userMessage,
      functionCall: functionCall
    });

    const instructions: any = {};

    // Include the operation type in the instructions
    instructions.operationType = operationType;

    // Extract search term from function call arguments - ONLY for actual search operations
    const isSearchOperation = functionCall && (functionCall.name === 'list_payees' || functionCall.name === 'list_categories');
    
    if (isSearchOperation && functionCall) {
      if (functionCall.name === 'list_payees' && functionCall.arguments.searchTerm) {
        instructions.searchTerm = functionCall.arguments.searchTerm;
        instructions.searchType = 'payee';
        console.log('🔍 AI Handler - Extracted payee search term:', functionCall.arguments.searchTerm);
      } else if (functionCall.name === 'list_categories' && functionCall.arguments.searchTerm) {
        instructions.searchTerm = functionCall.arguments.searchTerm;
        instructions.searchType = 'category';
        console.log('🔍 AI Handler - Extracted category search term:', functionCall.arguments.searchTerm);
      }
    }

    // Determine what needs to be refreshed based on operation type and function call
    const functionName = functionCall?.name || '';
    
    if (operationType === 'payee' || operationType === 'mixed' || functionName.includes('payee')) {
      instructions.refreshPayees = true;
    }
    
    if (operationType === 'category' || operationType === 'mixed' || functionName.includes('category')) {
      instructions.refreshCategories = true;
    }

    // Clear search state for non-search operations to prevent persistence
    if (!isSearchOperation) {
      instructions.clearSearch = true;
      console.log('🧹 AI Handler - Clearing search state for non-search operation:', functionCall?.name);
    }

    // Add search results if available - ONLY for actual search operations
    if (isSearchOperation && Array.isArray(data) && data.length > 0) {
      if (operationType === 'payee' || functionName.includes('payee')) {
        instructions.searchResults = {
          payees: data.map((item: any) => ({ id: item.id, name: item.name }))
        };
      } else if (operationType === 'category' || functionName.includes('category')) {
        instructions.searchResults = {
          categories: data.map((item: any) => ({ 
            id: item.id, 
            name: item.name, 
            type: item.type, 
            parent_id: item.parent_id 
          }))
        };
      }
    }

    // Add highlighting instructions for created/updated items
    if (data.id && data.name) {
      // This is a created/updated item - determine type based on operation
      if (operationType === 'payee' || functionCall?.name?.includes('payee')) {
        instructions.highlightPayeeId = data.id;
        instructions.refreshPayees = true;
      } else if (operationType === 'category' || functionCall?.name?.includes('category')) {
        instructions.highlightCategoryId = data.id;
        instructions.refreshCategories = true;
      }
    } else if (data.payee && data.payee.id) {
      instructions.highlightPayeeId = data.payee.id;
    } else if (data.category && data.category.id) {
      instructions.highlightCategoryId = data.category.id;
    } else if (data.deletedCategories && Array.isArray(data.deletedCategories) && data.deletedCategories.length > 0) {
      // Handle multiple deleted categories
      console.log('📊 AI Handler - Found deleted categories array:', data.deletedCategories.length, 'items');
      instructions.refreshCategories = true;
      // For deletion, we don't highlight since items are gone, but we refresh the list
    } else if (data.deletedPayees && Array.isArray(data.deletedPayees) && data.deletedPayees.length > 0) {
      // Handle multiple deleted payees
      console.log('📊 AI Handler - Found deleted payees array:', data.deletedPayees.length, 'items');
      instructions.refreshPayees = true;
      // For deletion, we don't highlight since items are gone, but we refresh the list
    } else if (data.deletedCategory && data.deletedCategory.id) {
      // Handle single deleted category
      console.log('📊 AI Handler - Found single deleted category:', data.deletedCategory.name);
      instructions.refreshCategories = true;
    } else if (data.deletedPayee && data.deletedPayee.id) {
      // Handle single deleted payee
      console.log('📊 AI Handler - Found single deleted payee:', data.deletedPayee.name);
      instructions.refreshPayees = true;
    } else if (data.createdCategories && Array.isArray(data.createdCategories) && data.createdCategories.length > 0) {
      // Handle multiple created categories
      console.log('📊 AI Handler - Found created categories array:', data.createdCategories.length, 'items');
      instructions.refreshCategories = true;
      // Highlight the first created category
      if (data.createdCategories[0] && data.createdCategories[0].id) {
        instructions.highlightCategoryId = data.createdCategories[0].id;
      }
    } else if (data.createdPayees && Array.isArray(data.createdPayees) && data.createdPayees.length > 0) {
      // Handle multiple created payees
      console.log('📊 AI Handler - Found created payees array:', data.createdPayees.length, 'items');
      instructions.refreshPayees = true;
      // Highlight the first created payee
      if (data.createdPayees[0] && data.createdPayees[0].id) {
        instructions.highlightPayeeId = data.createdPayees[0].id;
      }
    } else if (data.createdCategory && data.createdCategory.id) {
      // Handle single created category
      console.log('📊 AI Handler - Found single created category:', data.createdCategory.name);
      instructions.refreshCategories = true;
      instructions.highlightCategoryId = data.createdCategory.id;
    } else if (data.createdPayee && data.createdPayee.id) {
      // Handle single created payee
      console.log('📊 AI Handler - Found single created payee:', data.createdPayee.name);
      instructions.refreshPayees = true;
      instructions.highlightPayeeId = data.createdPayee.id;
    } else if (data.updatedCategory && data.updatedCategory.id) {
      // Handle single updated category
      console.log('📊 AI Handler - Found single updated category:', data.updatedCategory.name);
      instructions.refreshCategories = true;
      instructions.highlightCategoryId = data.updatedCategory.id;
    } else if (data.updatedPayee && data.updatedPayee.id) {
      // Handle single updated payee
      console.log('📊 AI Handler - Found single updated payee:', data.updatedPayee.name);
      instructions.refreshPayees = true;
      instructions.highlightPayeeId = data.updatedPayee.id;
    } else if (data.movedCategory && data.movedCategory.id) {
      // Handle single moved category
      console.log('📊 AI Handler - Found single moved category:', data.movedCategory.name);
      instructions.refreshCategories = true;
      instructions.highlightCategoryId = data.movedCategory.id;
    } else if (data.updatedCategories && Array.isArray(data.updatedCategories) && data.updatedCategories.length > 0) {
      // Handle multiple updated categories
      console.log('📊 AI Handler - Found updated categories array:', data.updatedCategories.length, 'items');
      instructions.refreshCategories = true;
      // Highlight the first updated category
      if (data.updatedCategories[0] && data.updatedCategories[0].id) {
        instructions.highlightCategoryId = data.updatedCategories[0].id;
      }
    } else if (data.updatedPayees && Array.isArray(data.updatedPayees) && data.updatedPayees.length > 0) {
      // Handle multiple updated payees
      console.log('📊 AI Handler - Found updated payees array:', data.updatedPayees.length, 'items');
      instructions.refreshPayees = true;
      // Highlight the first updated payee
      if (data.updatedPayees[0] && data.updatedPayees[0].id) {
        instructions.highlightPayeeId = data.updatedPayees[0].id;
      }
    } else if (Array.isArray(data) && data.length > 0) {
      // Handle direct array data (for create/update/delete operations that return arrays)
      console.log('📊 AI Handler - Found direct data array:', data.length, 'items');
      if (operationType === 'payee' || functionCall?.name?.includes('payee')) {
        instructions.refreshPayees = true;
        // For delete operations, don't highlight since items are gone
        if (functionCall?.name?.includes('delete')) {
          console.log('🗑️ AI Handler - Delete operation detected, refreshing payees list without highlighting');
        } else {
          // Highlight the first item if it has an ID (for create/update operations)
          if (data[0] && data[0].id) {
            instructions.highlightPayeeId = data[0].id;
          }
        }
      } else if (operationType === 'category' || functionCall?.name?.includes('category')) {
        instructions.refreshCategories = true;
        // For delete operations, don't highlight since items are gone
        if (functionCall?.name?.includes('delete')) {
          console.log('🗑️ AI Handler - Delete operation detected, refreshing categories list without highlighting');
        } else {
          // Highlight the first item if it has an ID (for create/update operations)
          if (data[0] && data[0].id) {
            instructions.highlightCategoryId = data[0].id;
          }
        }
      }
    } else if (data && typeof data === 'object' && data.id && data.name) {
      // Handle single item data (for single delete operations)
      console.log('📊 AI Handler - Found single item data:', data);
      if (operationType === 'payee' || functionCall?.name?.includes('payee')) {
        instructions.refreshPayees = true;
        // For delete operations, don't highlight since items are gone
        if (functionCall?.name?.includes('delete')) {
          console.log('🗑️ AI Handler - Single delete operation detected, refreshing payees list without highlighting');
        } else {
          instructions.highlightPayeeId = data.id;
        }
      } else if (operationType === 'category' || functionCall?.name?.includes('category')) {
        instructions.refreshCategories = true;
        // For delete operations, don't highlight since items are gone
        if (functionCall?.name?.includes('delete')) {
          console.log('🗑️ AI Handler - Single delete operation detected, refreshing categories list without highlighting');
        } else {
          instructions.highlightCategoryId = data.id;
        }
      }
    }



    // Handle download operations
    if (functionCall?.name === 'download_categories' || functionCall?.name === 'download_payees') {
      console.log('📥 AI Handler - Processing download operation:', functionCall.name);
      
      // Set download trigger flag
      instructions.triggerDownload = true;
      instructions.downloadType = functionCall.name === 'download_categories' ? 'categories' : 'payees';
      
      // Set download data from the operation result
      if (data) {
        if (functionCall.name === 'download_categories' && data.categories) {
          instructions.downloadData = { categories: data.categories };
          instructions.downloadCount = data.categories.length;
          instructions.downloadFilename = data.filename || `categories_export_${new Date().toISOString().split('T')[0]}.csv`;
        } else if (functionCall.name === 'download_payees' && data.payees) {
          instructions.downloadData = { payees: data.payees };
          instructions.downloadCount = data.payees.length;
          instructions.downloadFilename = data.filename || `payees_export_${new Date().toISOString().split('T')[0]}.csv`;
        }
      }
      
      console.log('📥 AI Handler - Download instructions prepared:', {
        triggerDownload: instructions.triggerDownload,
        downloadType: instructions.downloadType,
        downloadCount: instructions.downloadCount,
        downloadFilename: instructions.downloadFilename
      });
    }

    console.log('🎨 AI Handler - Final UI refresh instructions:', instructions);
    return instructions;
  }



  /**
   * Helper to determine operation type from operation name
   */
  private getOperationTypeFromName(operationName: string): 'category' | 'payee' | 'mixed' | 'general' {
    const lowerName = operationName.toLowerCase();

    // Category keywords
    const categoryKeywords = [
      'category', 'categories', 'account', 'accounts', 'chart of accounts',
      'asset', 'assets', 'liability', 'liabilities', 'equity', 'revenue', 
      'expense', 'expenses', 'cogs', 'cost of goods sold', 'bank account',
      'credit card', 'parent category', 'subcategory', 'hierarchy'
    ];
    
    // Payee keywords
    const payeeKeywords = [
      'payee', 'payees', 'vendor', 'vendors', 'supplier', 'suppliers',
      'client', 'clients', 'customer', 'customers', 'merchant', 'merchants'
    ];

    // Check for specific operation patterns first
    const categoryPatternMatches = categoryKeywords.filter(keyword => 
      lowerName.includes(keyword)
    ).length;
    
    const payeePatternMatches = payeeKeywords.filter(keyword => 
      lowerName.includes(keyword)
    ).length;
    
    // Count keyword matches
    const categoryMatches = categoryKeywords.filter(keyword => 
      lowerName.includes(keyword)
    ).length;
    
    const payeeMatches = payeeKeywords.filter(keyword => 
      lowerName.includes(keyword)
    ).length;
    
    // Determine operation type with pattern priority
    if (categoryPatternMatches > 0 && payeePatternMatches > 0) {
      return 'mixed';
    } else if (categoryPatternMatches > 0 || (categoryMatches > 0 && categoryMatches > payeeMatches)) {
      return 'category';
    } else if (payeePatternMatches > 0 || (payeeMatches > 0 && payeeMatches > categoryMatches)) {
      return 'payee';
    } else if (categoryMatches > 0 && payeeMatches > 0) {
      return 'mixed';
    } else {
      // For vague names without explicit keywords, default to general
      // This will trigger clarification instead of making assumptions
      return 'general';
    }
  }
} 