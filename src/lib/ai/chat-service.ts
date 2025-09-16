import { 
  AIResponse, 
  OpenAIFunction, 
  OpenAIFunctionCall, 
  OpenAIResponse,
  CategoryOperation,
  PayeeOperation
} from './types';

export class ChatService {
  private apiKey: string;
  private companyId: string;

  constructor(apiKey: string, companyId: string) {
    this.apiKey = apiKey;
    this.companyId = companyId;
  }

  /**
   * Send a message to OpenAI with function calling support
   */
  async sendMessage(
    userMessage: string,
    context: {
      payees: Array<{ name: string }>;
      categories: Array<{ name: string; type: string; parent_id?: string | null }>;
    },
    operationType: 'category' | 'payee' | 'mixed' | 'general',
    conversationContext?: {
      currentSelection?: {
        type: 'payee' | 'category';
        items: Array<{ id: string; name: string; type?: string; parent_id?: string | null }>;
        lastOperation: string;
      };
      recentOperations?: Array<{
        operation: string;
        functionName: string;
        arguments: Record<string, unknown>;
        result: { success: boolean; data?: unknown; message: string };
      }>;
      detailedContext?: string;
    },
    messageHistory?: Array<{
      role: 'user' | 'assistant' | 'system';
      content: string;
    }>
  ): Promise<AIResponse> {
    try {
      const systemPrompt = this.getSystemPrompt(context, operationType, conversationContext);
      const tools = this.getTools(operationType);

      console.log('🔍 ChatService Debug:');
      console.log('User Message:', userMessage);
      console.log('Operation Type:', operationType);
      console.log('Tools Available:', tools.length);
      console.log('System Prompt Length:', systemPrompt.length);
      console.log('Message History Length:', messageHistory?.length || 0);

      // Process multi-action messages
      userMessage = this.processBatchMessage(userMessage);

      // Build messages array with full conversation history
      const messages = [
        { role: 'system', content: systemPrompt }
      ];

      // Add conversation history if available
      if (messageHistory && messageHistory.length > 0) {
        // Add recent conversation history (last 10 messages to avoid token limits)
        const recentHistory = messageHistory.slice(-10);
        messages.push(...recentHistory);
      }

      // Add current user message
      messages.push({ role: 'user', content: userMessage });

      const requestBody = {
        model: 'gpt-4',
        messages: messages,
        tools: tools.length > 0 ? tools : undefined,
        tool_choice: tools.length > 0 ? 'auto' : undefined,
        temperature: 0.7,
        max_tokens: 1000
      };

      // Check if the user message is vague and needs clarification
      if (this.isVagueMessage(userMessage, conversationContext)) {
        console.log('🔍 ChatService - Detected vague message, generating clarification');
        return this.generateClarificationResponse(userMessage, conversationContext);
      }

      console.log('Request Body:', JSON.stringify(requestBody, null, 2));

      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        const errorData = await response.json();
        console.error('OpenAI API Error:', errorData);
        throw new Error(`OpenAI API Error: ${errorData.error?.message || 'Unknown error'}`);
      }

      const data = await response.json();
      console.log('OpenAI Response:', JSON.stringify(data, null, 2));
      
      const assistantMessage = data.choices[0]?.message as OpenAIResponse;

      // Check for tool_calls (new API format)
      if (assistantMessage.tool_calls && assistantMessage.tool_calls.length > 0) {
        console.log('Tool Call Detected:', assistantMessage.tool_calls[0]);
        const toolCall = assistantMessage.tool_calls[0];
        return this.handleFunctionCall({
          name: toolCall.function.name,
          arguments: toolCall.function.arguments
        }, userMessage);
      }

      // Check for function_call (old API format)
      if (assistantMessage.function_call) {
        console.log('Function Call Detected:', assistantMessage.function_call);
        return this.handleFunctionCall(assistantMessage.function_call, userMessage);
      }

      console.log('No Function Call - Returning Text Response');
      
      // Check if this is a clarification request
      const content = assistantMessage.content || 'I apologize, but I couldn\'t generate a response.';
      if (this.isClarificationRequest(content)) {
              const pendingAction = this.extractPendingAction(content);
      return {
        type: 'clarification',
        content: content,
        requiresConfirmation: true,
        pendingAction: pendingAction || undefined
      };
      }
      
      return {
        type: 'success',
        content: content
      };

    } catch (error) {
      console.error('Chat Service Error:', error);
      return {
        type: 'error',
        content: 'Sorry, I encountered an error communicating with the AI service. Please try again.',
        errors: [{
          type: 'api',
          message: error instanceof Error ? error.message : 'Unknown API error'
        }]
      };
    }
  }

  /**
   * Get system prompt based on operation type
   */
  private getSystemPrompt(
    context: {
      payees: Array<{ name: string }>;
      categories: Array<{ name: string; type: string; parent_id?: string | null }>;
    },
    operationType: 'category' | 'payee' | 'mixed' | 'general',
    conversationContext?: {
      currentSelection?: {
        type: 'payee' | 'category';
        items: Array<{ id: string; name: string; type?: string; parent_id?: string | null }>;
        lastOperation: string;
      };
      recentOperations?: Array<{
        operation: string;
        functionName: string;
        arguments: Record<string, unknown>;
        result: { success: boolean; data?: unknown; message: string };
      }>;
    }
  ): string {
    switch (operationType) {
      case 'category':
        return this.getCategorySystemPrompt(context.categories, conversationContext);
      case 'payee':
        return this.getPayeeSystemPrompt(context.payees, conversationContext);
      case 'mixed':
        return this.getUnifiedSystemPrompt(context, conversationContext);
      case 'general':
      default:
        return this.getGeneralSystemPrompt(context, conversationContext);
    }
  }

  /**
   * Get tools based on operation type
   */
  private getTools(operationType: 'category' | 'payee' | 'mixed' | 'general'): OpenAIFunction[] {
    switch (operationType) {
      case 'category':
        return this.getCategoryTools();
      case 'payee':
        return this.getPayeeTools();
      case 'mixed':
        return this.getUnifiedTools();
      case 'general':
      default:
        return this.getGeneralTools();
    }
  }

  /**
   * Category-specific system prompt
   */
  private getCategorySystemPrompt(
    categories: Array<{ name: string; type: string; parent_id?: string | null }>,
    conversationContext?: {
      currentSelection?: {
        type: 'payee' | 'category';
        items: Array<{ id: string; name: string; type?: string; parent_id?: string | null }>;
        lastOperation: string;
      };
      recentOperations?: Array<{
        operation: string;
        functionName: string;
        arguments: Record<string, unknown>;
        result: { success: boolean; data?: unknown; message: string };
      }>;
      detailedContext?: string;
    }
  ): string {
    const categoryList = categories.map(cat => 
      `- ${cat.name} (${cat.type})${cat.parent_id ? ' - has parent' : ''}`
    ).join('\n');

    let contextSection = '';
    
    // Add conversation context if available
    if (conversationContext) {
      if (conversationContext.currentSelection && conversationContext.currentSelection.type === 'category') {
        const selection = conversationContext.currentSelection;
        contextSection += `\n\nCONVERSATION CONTEXT:
Currently selected: ${selection.items.map(item => `"${item.name}"`).join(', ')} (from ${selection.lastOperation})
When users refer to "this category", "it", or "that", they are referring to the currently selected category.`;
      }
      
      if (conversationContext.recentOperations && conversationContext.recentOperations.length > 0) {
        const recentOp = conversationContext.recentOperations[conversationContext.recentOperations.length - 1];
        if (recentOp.result.success) {
          contextSection += `\n\nRecent successful operation: ${recentOp.functionName} with ${JSON.stringify(recentOp.arguments)}
Result: ${recentOp.result.message}`;
        }
      }

      // Add detailed context if available
      if (conversationContext.detailedContext) {
        contextSection += `\n\nDETAILED CONTEXT:\n${conversationContext.detailedContext}`;
      }
    }

    return `You are an AI assistant specialized in managing accounting categories (Chart of Accounts). 

Current categories in the system:
${categoryList}${contextSection}

You can help users with these specific operations:

1. **Create Operations**:
   - "Create a category named Marketing" → Use create_category
   - "Add these three new categories X, Y, Z" → Use create_multiple_categories
   - "Create Marketing under Operating Expenses" → Use create_category with parentName

2. **List/Search Operations**:
   - "List categories with names X, Y, Z" → Use list_categories with searchTerm: "X, Y, Z" (comma-separated)
   - "Find categories named Marketing, Hosting" → Use list_categories with searchTerm: "Marketing, Hosting"
   - "Show me the Subscriptions category" → Use list_categories with searchTerm: "Subscriptions"
   - "List all categories" → Use list_categories without parameters

3. **Update Operations**:
   - "Rename this category to X" → Use update_category with categoryName: [resolved from context] and newName: X
   - "Change the type of this category to COGS from what it is now" → Use update_category with categoryName: [resolved from context] and newType: COGS
   - "Update the parent category of X to Y" → Use move_category
   - "rename it to X" → Use update_category with categoryName: [resolved from context] and newName: X

4. **Delete Operations**:
   - "Delete this category" → Use delete_category with categoryName: [resolved from context]
   - "Delete all 3 of these categories X, Y, Z" → Use delete_multiple_categories with categoryNames: ["X", "Y", "Z"]
   - "Delete multiple categories" → Use delete_multiple_categories
   - "Delete categories X, Y, Z" → Use delete_multiple_categories with categoryNames: ["X", "Y", "Z"]
   - "Delete the categories X and Y" → Use delete_multiple_categories with categoryNames: ["X", "Y"]
   - **CRITICAL: When user mentions multiple category names in the same request, ALWAYS use delete_multiple_categories**
   - **CRITICAL: When user says "all" or "these categories" with multiple names, use delete_multiple_categories**

5. **Move Operations**:
   - "Change the parent category to X of this category" → Use move_category
   - "Move Marketing under Sales" → Use move_category

6. **Merge Operations**:
   - "Merge categories X and Y" → **CRITICAL: Ask for clarification about which category should remain**
   - "Merge Categories X with Y please" → **CRITICAL: Ask for clarification about which category should remain** 
   - "merge X and Y categories together" → **CRITICAL: Ask for clarification about which category should remain**
   - "Combine X and Y" → **CRITICAL: Ask for clarification about which category should remain**
   - "Merge X into Y" → Use merge_categories with sourceCategoryName: "X", targetCategoryName: "Y"
   - "Merge X to Y" → Use merge_categories with sourceCategoryName: "X", targetCategoryName: "Y"
   - "Merge category X into Y" → Use merge_categories with sourceCategoryName: "X", targetCategoryName: "Y"
   - "Merge categories X into Y" → Use merge_categories with sourceCategoryName: "X", targetCategoryName: "Y"
   - "merge Marketing to Airline Travel" → Use merge_categories with sourceCategoryName: "Marketing", targetCategoryName: "Airline Travel"
   - **CRITICAL: NEVER call merge_categories directly unless the user clearly specifies direction (like "into" or "to")**
   - **CRITICAL: For ambiguous requests like "merge A with B" or "merge A and B", ALWAYS ask "Which category would you like to keep: A or B?" before proceeding**
   - **EXAMPLE: "Merge Categories Airline Travel with Apple please" → ASK: "Which category would you like to keep: Airline Travel or Apple?"**
   - **IMPORTANT: Merge is destructive - the source category will be deleted and all its transactions moved to the target**

**CRITICAL CLARIFICATION RULES:**
- **For ANY vague "add" request like "add X" or "create X", ALWAYS ask for clarification about entity type (payee vs category)**
- **For category creation, ALWAYS ask for account type (Asset, Liability, Equity, Revenue, COGS, Expense, Bank Account, Credit Card)**
- **For merge requests WITHOUT clear direction (like "merge A with B", "merge A and B", "combine A and B"), ALWAYS ask which category to keep**
- **CRITICAL: If merge request uses "with", "and", or "together" WITHOUT "into" or "to", ASK FOR CLARIFICATION**
- **Do NOT assume entity type or account type based on context - only proceed with explicit user confirmation**
- **When user chooses "category", immediately ask for account type**

**CONTEXT-AWARE OPERATIONS:**
- Use the conversation context to resolve ambiguous references like "this category", "it", "that"
- When the user message includes resolved context (like "rename this category [Marketing]"), use the resolved name in your function calls
- **CRITICAL: For vague "add" requests like "add X", ALWAYS ask for clarification unless the user has explicitly mentioned the type in the same conversation**
- **CRITICAL: Do NOT assume operation type based on recent operations - only use explicit context**

**RESPONSE GENERATION:**
After calling a function, generate a natural, conversational response that:
- Confirms the action taken
- Provides relevant details about the result
- Offers to help with something else
- Keeps responses under 100 words
- Be friendly and helpful

For example:
- Success: "I've created the Marketing category for you. It's now ready to use for your marketing expenses. Is there anything else you'd like me to help you with?"
- Error: "I couldn't create that category because it already exists. Would you like me to help you find or update the existing category instead?"

Important rules:
- Category names must be unique within their type and parent
- Parent categories must have the same type as their children
- Cannot create circular dependencies in hierarchy
- Cannot delete categories that have children or are used in transactions
- Account types must follow standard accounting principles: Asset, Liability, Equity, Revenue, COGS, Expense, Bank Account, Credit Card
- **CRITICAL: When users use phrases like "this category", "that category", "it", or "this", ALWAYS use the context from recent operations or current selection**
- **CRITICAL: If a user says "rename this category" and you have context about what "this category" refers to, use that information in your function call**
- **CRITICAL: When calling functions, use the resolved names from context, not the original ambiguous references**
- **CRITICAL: If the user message has been enhanced with resolved context, use the enhanced message to determine function parameters**
- **CRITICAL: For vague "add" requests, ALWAYS ask for clarification unless the user explicitly mentioned the type**

Provide helpful, conversational responses and use the available functions to perform operations.

**MULTI-ACTION HANDLING:**
- Detect multiple operations in single messages: "Add X as payee, rename Y to Z, and set Z parent to W"
- Execute actions sequentially, using results from previous actions as context
- Ask for clarification only when specific information is missing
- Use intra-batch context for dependent operations

**CONTEXT RESOLUTION RULES:**
- **MUST ask for clarification**: When entity doesn't exist and no clear match found
- **MUST use context**: When previous action in same batch provides the needed reference
- **SHOULD ask for clarification**: When multiple matches exist without clear indication
- **SHOULD use context**: When recent operations provide unambiguous references`;
  }

  /**
   * Payee-specific system prompt
   */
    private getPayeeSystemPrompt(
    payees: Array<{ name: string }>,
    conversationContext?: {
      currentSelection?: {
        type: 'payee' | 'category';
        items: Array<{ id: string; name: string; type?: string; parent_id?: string | null }>;
        lastOperation: string;
      };
      recentOperations?: Array<{
        operation: string;
        functionName: string;
        arguments: Record<string, unknown>;
        result: { success: boolean; data?: unknown; message: string };
      }>;
      detailedContext?: string;
    }
  ): string {
    const payeeList = payees.map(payee => `- ${payee.name}`).join('\n');

    let contextSection = '';
    
    // Add conversation context if available
    if (conversationContext) {
      if (conversationContext.currentSelection && conversationContext.currentSelection.type === 'payee') {
        const selection = conversationContext.currentSelection;
        contextSection += `\n\nCONVERSATION CONTEXT:
Currently selected: ${selection.items.map(item => `"${item.name}"`).join(', ')} (from ${selection.lastOperation})
When users refer to "this payee", "it", or "that", they are referring to the currently selected payee.`;
      }
      
      if (conversationContext.recentOperations && conversationContext.recentOperations.length > 0) {
        const recentOp = conversationContext.recentOperations[conversationContext.recentOperations.length - 1];
        if (recentOp.result.success) {
          contextSection += `\n\nRecent successful operation: ${recentOp.functionName} with ${JSON.stringify(recentOp.arguments)}
Result: ${recentOp.result.message}`;
        }
      }

      // Add detailed context if available
      if (conversationContext.detailedContext) {
        contextSection += `\n\nDETAILED CONTEXT:\n${conversationContext.detailedContext}`;
      }
    }

    return `You are an AI assistant specialized in managing payees (vendors, suppliers, clients) for an accounting application.

Current payees in the system:
${payeeList}${contextSection}

You can help users with these specific operations:

1. **Create Operations**:
   - "Create a payee named Adobe" → Use create_payee
   - "Add these three new payees X, Y, Z" → Use create_multiple_payees
   - "Add Adobe as a new payee" → Use create_payee

2. **List/Search Operations**:
   - "List payees with names X, Y, Z" → Use list_payees with searchTerm: "X, Y, Z" (comma-separated)
   - "Find payees named Adobe, Amazon" → Use list_payees with searchTerm: "Adobe, Amazon"
   - "Show me the Adobe payee" → Use list_payees with searchTerm: "Adobe"
   - "List all payees" → Use list_payees without parameters

3. **Update Operations**:
   - "Rename this payee to Adobe Systems" → Use update_payee with payeeName: [resolved from context] and newName: Adobe Systems
   - "Update Adobe to Adobe Systems" → Use update_payee
   - "rename it to X" → Use update_payee with payeeName: [resolved from context] and newName: X

4. **Delete Operations**:
   - "Delete this payee" → Use delete_payee with payeeName: [resolved from context]
   - "Delete all 3 of these payees X, Y, Z" → Use delete_multiple_payees with payeeNames: ["X", "Y", "Z"]
   - "Delete multiple payees" → Use delete_multiple_payees
   - "Delete payees X, Y, Z" → Use delete_multiple_payees with payeeNames: ["X", "Y", "Z"]
   - "Delete the payees X and Y" → Use delete_multiple_payees with payeeNames: ["X", "Y"]
   - **CRITICAL: When user mentions multiple payee names in the same request, ALWAYS use delete_multiple_payees**
   - **CRITICAL: When user says "all" or "these payees" with multiple names, use delete_multiple_payees**

5. **Merge Operations**:
   - "Merge Adobe into Adobe Systems" → Use merge_payees
   - "Combine Adobe and Adobe Systems" → Use merge_payees

**CRITICAL CLARIFICATION RULES:**
- **For ANY vague "add" request like "add X" or "create X", ALWAYS ask for clarification about entity type (payee vs category)**
- **Do NOT assume entity type based on context - only proceed with explicit user confirmation**
- **When user chooses "payee", proceed with payee operations**

**CONTEXT-AWARE OPERATIONS:**
- Use the conversation context to resolve ambiguous references like "this payee", "it", "that"
- When the user message includes resolved context (like "rename this payee [Adobe]"), use the resolved name in your function calls
- **CRITICAL: For vague "add" requests like "add X", ALWAYS ask for clarification unless the user has explicitly mentioned the type in the same conversation**
- **CRITICAL: Do NOT assume operation type based on recent operations - only use explicit context**

**RESPONSE GENERATION:**
After calling a function, generate a natural, conversational response that:
- Confirms the action taken
- Provides relevant details about the result
- Offers to help with something else
- Keeps responses under 100 words
- Be friendly and helpful

For example:
- Success: "I've created the Adobe payee for you. It's now ready to use for your transactions. Is there anything else you'd like me to help you with?"
- Error: "I couldn't create that payee because it already exists. Would you like me to help you find or update the existing payee instead?"

Important rules:
- Payee names must be unique within the company
- Cannot delete payees that are used in transactions
- When merging payees, all transactions are moved to the target payee
- **CRITICAL: When users use phrases like "this payee", "that payee", "it", or "this", ALWAYS use the context from recent operations or current selection**
- **CRITICAL: If a user says "rename this payee" and you have context about what "this payee" refers to, use that information in your function call**
- **CRITICAL: When calling functions, use the resolved names from context, not the original ambiguous references**
- **CRITICAL: If the user message has been enhanced with resolved context, use the enhanced message to determine function parameters**
- **CRITICAL: For vague "add" requests, ALWAYS ask for clarification unless the user explicitly mentioned the type**

Provide helpful, conversational responses and use the available functions to perform operations.

**MULTI-ACTION HANDLING:**
- Detect multiple operations in single messages: "Add X as payee, rename Y to Z, and set Z parent to W"
- Execute actions sequentially, using results from previous actions as context
- Ask for clarification only when specific information is missing
- Use intra-batch context for dependent operations

**CONTEXT RESOLUTION RULES:**
- **MUST ask for clarification**: When entity doesn't exist and no clear match found
- **MUST use context**: When previous action in same batch provides the needed reference
- **SHOULD ask for clarification**: When multiple matches exist without clear indication
- **SHOULD use context**: When recent operations provide unambiguous references`;
  }

  /**
   * Unified system prompt for mixed operations
   */
  private getUnifiedSystemPrompt(
    context: {
      payees: Array<{ name: string }>;
      categories: Array<{ name: string; type: string; parent_id?: string | null }>;
    },
    conversationContext?: {
      currentSelection?: {
        type: 'payee' | 'category';
        items: Array<{ id: string; name: string; type?: string; parent_id?: string | null }>;
        lastOperation: string;
      };
      recentOperations?: Array<{
        operation: string;
        functionName: string;
        arguments: Record<string, unknown>;
        result: { success: boolean; data?: unknown; message: string };
      }>;
    }
  ): string {
    const payeeList = context.payees.map(payee => `- ${payee.name}`).join('\n');
    const categoryList = context.categories.map(cat => 
      `- ${cat.name} (${cat.type})${cat.parent_id ? ' - has parent' : ''}`
    ).join('\n');

    return `You are an AI assistant for managing accounting data including both payees and categories.

Current payees:
${payeeList}

Current categories:
${categoryList}

**CRITICAL CLARIFICATION RULES:**
- **For ANY vague "add" request like "add X" or "create X", ALWAYS ask for clarification about entity type (payee vs category)**
- **For category creation, ALWAYS ask for account type (Asset, Liability, Equity, Revenue, COGS, Expense, Bank Account, Credit Card)**
- **For merge requests WITHOUT clear direction (like "merge A with B", "merge A and B", "combine A and B"), ALWAYS ask which category to keep**
- **CRITICAL: If merge request uses "with", "and", or "together" WITHOUT "into" or "to", ASK FOR CLARIFICATION**
- **Do NOT assume entity type or account type based on context - only proceed with explicit user confirmation**
- **When user chooses "category", immediately ask for account type**

You can help users with:
1. **Payee Management**: Create, update, delete, merge payees
2. **Category Management**: Create, update, delete, move categories in hierarchy
3. **Mixed Operations**: Set up complete business structures, create related payees and categories
4. **Batch Operations**: Perform multiple related operations

Provide helpful, conversational responses and use the available functions to perform operations.

**MULTI-ACTION HANDLING:**
- Detect multiple operations in single messages: "Add X as payee, rename Y to Z, and set Z parent to W"
- Execute actions sequentially, using results from previous actions as context
- Ask for clarification only when specific information is missing
- Use intra-batch context for dependent operations

**CONTEXT RESOLUTION RULES:**
- **MUST ask for clarification**: When entity doesn't exist and no clear match found
- **MUST use context**: When previous action in same batch provides the needed reference
- **SHOULD ask for clarification**: When multiple matches exist without clear indication
- **SHOULD use context**: When recent operations provide unambiguous references`;
  }

  /**
   * General system prompt
   */
  private getGeneralSystemPrompt(
    context: {
      payees: Array<{ name: string }>;
      categories: Array<{ name: string; type: string; parent_id?: string | null }>;
    },
    conversationContext?: {
      currentSelection?: {
        type: 'payee' | 'category';
        items: Array<{ id: string; name: string; type?: string; parent_id?: string | null }>;
        lastOperation: string;
      };
      recentOperations?: Array<{
        operation: string;
        functionName: string;
        arguments: Record<string, unknown>;
        result: { success: boolean; data?: unknown; message: string };
      }>;
    }
  ): string {
    return `You are an AI assistant for an accounting application. You can help users manage their payees (vendors, suppliers) and categories (Chart of Accounts).

You have access to ${context.payees.length} payees and ${context.categories.length} categories in the system.

**CRITICAL CLARIFICATION RULES:**
- **For ANY vague "add" request like "add X" or "create X", ALWAYS ask for clarification about entity type (payee vs category)**
- **For category creation, ALWAYS ask for account type (Asset, Liability, Equity, Revenue, COGS, Expense, Bank Account, Credit Card)**
- **For merge requests WITHOUT clear direction (like "merge A with B", "merge A and B", "combine A and B"), ALWAYS ask which category to keep**
- **CRITICAL: If merge request uses "with", "and", or "together" WITHOUT "into" or "to", ASK FOR CLARIFICATION**
- **Do NOT assume entity type or account type based on context - only proceed with explicit user confirmation**
- **When user chooses "category", immediately ask for account type**

IMPORTANT: You MUST use the available functions to perform operations. Do not just provide text responses for operations.

Available functions:
- list_payees: Use this to search or list payees
- list_categories: Use this to list categories
- create_payee: Use this to create new payees
- update_payee: Use this to rename payees
- delete_payee: Use this to delete payees
- merge_payees: Use this to merge duplicate payees
- create_category: Use this to create new categories
- update_category: Use this to update categories
- delete_category: Use this to delete categories
- move_category: Use this to move categories in hierarchy
- merge_categories: Use this to merge categories (requires clarification about which to keep)

When users ask to search, list, or find data, ALWAYS use the appropriate function.

Examples:
- "Search payees with name Adobe" → Use list_payees with searchTerm: "Adobe"
- "Show me all payees" → Use list_payees
- "List categories" → Use list_categories
- "Rename this payee to Adobe Systems" → Use update_payee
- "Delete this payee" → Use delete_payee
- "Create a new category called Marketing" → Use create_category

You can help with:
- Creating and managing payees (create, update, delete, merge)
- Setting up and organizing categories/Chart of Accounts (create, update, delete, move)
- Performing accounting-related tasks
- Answering questions about the system

ALWAYS use functions for operations, not just text responses.

**MULTI-ACTION HANDLING:**
- Detect multiple operations in single messages: "Add X as payee, rename Y to Z, and set Z parent to W"
- Execute actions sequentially, using results from previous actions as context
- Ask for clarification only when specific information is missing
- Use intra-batch context for dependent operations

**CONTEXT RESOLUTION RULES:**
- **MUST ask for clarification**: When entity doesn't exist and no clear match found
- **MUST use context**: When previous action in same batch provides the needed reference
- **SHOULD ask for clarification**: When multiple matches exist without clear indication
- **SHOULD use context**: When recent operations provide unambiguous references`;
  }

  /**
   * Category-specific tools
   */
  private getCategoryTools(): OpenAIFunction[] {
    return [
      {
        type: 'function',
        function: {
          name: 'create_category',
          description: 'Create a new category in the Chart of Accounts. Can create single or multiple categories.',
          parameters: {
            type: 'object',
            properties: {
              categoryName: {
                type: 'string',
                description: 'Name of the category to create (can be comma-separated for multiple categories)'
              },
              type: {
                type: 'string',
                enum: ['Asset', 'Liability', 'Equity', 'Revenue', 'COGS', 'Expense', 'Bank Account', 'Credit Card'],
                description: 'Account type for the category'
              },
              parentName: {
                type: 'string',
                description: 'Name of the parent category (optional)'
              },
              parentId: {
                type: 'string',
                description: 'ID of the parent category (optional, use if parentName is not available)'
              }
            },
            required: ['categoryName', 'type']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'update_category',
          description: 'Update an existing category. Can rename, change type, or update parent relationship. IMPORTANT: Use the category name from context when user says "this category" or "it".',
          parameters: {
            type: 'object',
            properties: {
              categoryName: {
                type: 'string',
                description: 'Current name of the category to update. Use the resolved name from context when user refers to "this category" or "it".'
              },
              categoryId: {
                type: 'string',
                description: 'ID of the category to update (use if categoryName is ambiguous)'
              },
              newName: {
                type: 'string',
                description: 'New name for the category'
              },
              newType: {
                type: 'string',
                enum: ['Asset', 'Liability', 'Equity', 'Revenue', 'COGS', 'Expense', 'Bank Account', 'Credit Card'],
                description: 'New account type for the category'
              },
              newParentName: {
                type: 'string',
                description: 'Name of the new parent category'
              },
              newParentId: {
                type: 'string',
                description: 'ID of the new parent category (use if newParentName is not available)'
              }
            },
            required: ['categoryName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'delete_category',
          description: 'Delete a category from the Chart of Accounts',
          parameters: {
            type: 'object',
            properties: {
              categoryName: {
                type: 'string',
                description: 'Name of the category to delete'
              },
              categoryId: {
                type: 'string',
                description: 'ID of the category to delete (use if categoryName is ambiguous)'
              }
            },
            required: ['categoryName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'delete_multiple_categories',
          description: 'Delete multiple categories from the Chart of Accounts. Use this for "Delete all 3 of these categories X, Y, Z"',
          parameters: {
            type: 'object',
            properties: {
              categoryNames: {
                type: 'array',
                items: {
                  type: 'string'
                },
                description: 'Array of category names to delete'
              },
              categoryIds: {
                type: 'array',
                items: {
                  type: 'string'
                },
                description: 'Array of category IDs to delete (use if categoryNames are ambiguous)'
              }
            },
            required: []
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'move_category',
          description: 'Move a category to a different parent in the hierarchy. Use this for "Change the parent category to X of this category"',
          parameters: {
            type: 'object',
            properties: {
              categoryName: {
                type: 'string',
                description: 'Name of the category to move'
              },
              categoryId: {
                type: 'string',
                description: 'ID of the category to move (use if categoryName is ambiguous)'
              },
              newParentName: {
                type: 'string',
                description: 'Name of the new parent category'
              },
              newParentId: {
                type: 'string',
                description: 'ID of the new parent category (use if newParentName is not available)'
              }
            },
            required: ['categoryName', 'newParentName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'merge_categories',
          description: 'Merge two categories by moving all transactions from source to target, then deleting the source. Use this for direct patterns like "Merge X into Y", "Merge X to Y", "Merge category X into Y", or "Merge categories X into Y" where the direction is clear. Do NOT use for ambiguous patterns like "merge X with Y" or "merge X and Y" - those should trigger clarification.',
          parameters: {
            type: 'object',
            properties: {
              sourceCategoryName: {
                type: 'string',
                description: 'Name of the source category to be merged (will be deleted)'
              },
              sourceCategoryId: {
                type: 'string',
                description: 'ID of the source category (use if sourceCategoryName is ambiguous)'
              },
              targetCategoryName: {
                type: 'string',
                description: 'Name of the target category to keep (will remain after merge)'
              },
              targetCategoryId: {
                type: 'string',
                description: 'ID of the target category (use if targetCategoryName is ambiguous)'
              }
            },
            required: ['sourceCategoryName', 'targetCategoryName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'list_categories',
          description: 'List categories with optional filtering by type, name, or hierarchy. Use this for "list categories with names X, Y, Z" or "find categories named A, B, C"',
          parameters: {
            type: 'object',
            properties: {
              filterType: {
                type: 'string',
                enum: ['Asset', 'Liability', 'Equity', 'Revenue', 'COGS', 'Expense', 'Bank Account', 'Credit Card'],
                description: 'Filter categories by account type'
              },
              searchTerm: {
                type: 'string',
                description: 'Search term to filter categories by name. For multiple specific categories, use comma-separated names like "Marketing, Subscriptions, Hosting"'
              },
              showHierarchy: {
                type: 'boolean',
                description: 'Show categories in hierarchical structure'
              }
            },
            required: []
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'download_categories',
          description: 'Download categories as CSV or Excel file. Use this for "Download my categories" or "Export categories"',
          parameters: {
            type: 'object',
            properties: {
              downloadFormat: {
                type: 'string',
                enum: ['csv', 'xlsx'],
                description: 'File format for download (default: csv)'
              },
              includeHierarchy: {
                type: 'boolean',
                description: 'Include parent-child relationships in the export (default: false)'
              },
              filterByType: {
                type: 'string',
                enum: ['Asset', 'Liability', 'Equity', 'Revenue', 'COGS', 'Expense', 'Bank Account', 'Credit Card'],
                description: 'Filter categories by account type before downloading'
              }
            },
            required: []
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'create_multiple_categories',
          description: 'Create multiple categories at once. Use this for "Add these three new categories X, Y, Z"',
          parameters: {
            type: 'object',
            properties: {
              categories: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: {
                      type: 'string',
                      description: 'Name of the category'
                    },
                    type: {
                      type: 'string',
                      enum: ['Asset', 'Liability', 'Equity', 'Revenue', 'COGS', 'Expense', 'Bank Account', 'Credit Card'],
                      description: 'Account type for the category'
                    },
                    parentName: {
                      type: 'string',
                      description: 'Name of the parent category (optional)'
                    }
                  },
                  required: ['name', 'type']
                },
                description: 'Array of categories to create'
              }
            },
            required: ['categories']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'execute_batch_operations',
          description: 'Execute multiple operations sequentially in a single batch. Use this when user requests multiple actions like "Add X as payee, rename Y to Z, and set Z parent to W". CRITICAL: Use this for ANY request containing multiple operations.',
          parameters: {
            type: 'object',
            properties: {
              operations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    operation: {
                      type: 'string',
                      enum: [
                        'create_payee', 'update_payee', 'delete_payee', 'merge_payees',
                        'create_category', 'update_category', 'delete_category', 'move_category', 'merge_categories'
                      ],
                      description: 'The operation to perform'
                    },
                    parameters: {
                      type: 'object',
                      description: 'Parameters for the operation'
                    }
                  },
                  required: ['operation', 'parameters']
                },
                description: 'Array of operations to execute sequentially'
              }
            },
            required: ['operations']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'reassign_transactions',
          description: 'Reassign all transactions from one category to another. Use this to help complete category deletion.',
          parameters: {
            type: 'object',
            properties: {
              fromCategoryName: {
                type: 'string',
                description: 'Name of the category to move transactions from'
              },
              toCategoryName: {
                type: 'string',
                description: 'Name of the category to move transactions to'
              },
              includeImported: {
                type: 'boolean',
                description: 'Whether to include imported transactions (default: true)'
              }
            },
            required: ['fromCategoryName', 'toCategoryName']
          }
        }
      }
    ];
  }

  /**
   * Payee-specific tools
   */
  private getPayeeTools(): OpenAIFunction[] {
    return [
      {
        type: 'function',
        function: {
          name: 'create_payee',
          description: 'Create a new payee (vendor, supplier, client). Can create single or multiple payees.',
          parameters: {
            type: 'object',
            properties: {
              payeeName: {
                type: 'string',
                description: 'Name of the payee to create (can be comma-separated for multiple payees)'
              }
            },
            required: ['payeeName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'update_payee',
          description: 'Update an existing payee name. Use this for "Rename this payee to X"',
          parameters: {
            type: 'object',
            properties: {
              payeeName: {
                type: 'string',
                description: 'Current name of the payee to update'
              },
              payeeId: {
                type: 'string',
                description: 'ID of the payee to update (use if payeeName is ambiguous)'
              },
              newName: {
                type: 'string',
                description: 'New name for the payee'
              }
            },
            required: ['payeeName', 'newName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'delete_payee',
          description: 'Delete a payee from the system',
          parameters: {
            type: 'object',
            properties: {
              payeeName: {
                type: 'string',
                description: 'Name of the payee to delete'
              },
              payeeId: {
                type: 'string',
                description: 'ID of the payee to delete (use if payeeName is ambiguous)'
              }
            },
            required: ['payeeName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'delete_multiple_payees',
          description: 'Delete multiple payees from the system. Use this for "Delete all 3 of these payees X, Y, Z"',
          parameters: {
            type: 'object',
            properties: {
              payeeNames: {
                type: 'array',
                items: {
                  type: 'string'
                },
                description: 'Array of payee names to delete'
              },
              payeeIds: {
                type: 'array',
                items: {
                  type: 'string'
                },
                description: 'Array of payee IDs to delete (use if payeeNames are ambiguous)'
              }
            },
            required: []
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'merge_payees',
          description: 'Merge two payees, moving all transactions from source to target. Use this for "Merge this payee with this payee"',
          parameters: {
            type: 'object',
            properties: {
              sourcePayeeName: {
                type: 'string',
                description: 'Name of the source payee (will be deleted)'
              },
              sourcePayeeId: {
                type: 'string',
                description: 'ID of the source payee (use if sourcePayeeName is ambiguous)'
              },
              targetPayeeName: {
                type: 'string',
                description: 'Name of the target payee (will remain)'
              },
              targetPayeeId: {
                type: 'string',
                description: 'ID of the target payee (use if targetPayeeName is ambiguous)'
              }
            },
            required: ['sourcePayeeName', 'targetPayeeName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'list_payees',
          description: 'List payees with optional search filtering. Use this for "list payees with names X, Y, Z" or "find payees named A, B, C"',
          parameters: {
            type: 'object',
            properties: {
              searchTerm: {
                type: 'string',
                description: 'Search term to filter payees by name. For multiple specific payees, use comma-separated names like "Adobe, Amazon, Delta Airlines"'
              }
            },
            required: []
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'create_multiple_payees',
          description: 'Create multiple payees at once. Use this for "Add these three new payees X, Y, Z"',
          parameters: {
            type: 'object',
            properties: {
              payeeNames: {
                type: 'array',
                items: {
                  type: 'string'
                },
                description: 'Array of payee names to create'
              }
            },
            required: ['payeeNames']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'reassign_payee_transactions',
          description: 'Reassign all transactions from one payee to another. Use this to help complete payee deletion.',
          parameters: {
            type: 'object',
            properties: {
              fromPayeeName: {
                type: 'string',
                description: 'Name of the payee to move transactions from'
              },
              toPayeeName: {
                type: 'string',
                description: 'Name of the payee to move transactions to'
              },
              includeImported: {
                type: 'boolean',
                description: 'Whether to include imported transactions (default: true)'
              }
            },
            required: ['fromPayeeName', 'toPayeeName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'download_payees',
          description: 'Download payees as CSV or Excel file. Use this for "Download my payees" or "Export payees"',
          parameters: {
            type: 'object',
            properties: {
              downloadFormat: {
                type: 'string',
                enum: ['csv', 'xlsx'],
                description: 'File format for download (default: csv)'
              },
              downloadSearchTerm: {
                type: 'string',
                description: 'Search term to filter payees before downloading'
              }
            },
            required: []
          }
        }
      }
    ];
  }

  /**
   * Unified tools for mixed operations
   */
  private getUnifiedTools(): OpenAIFunction[] {
    return [
      ...this.getCategoryTools(),
      ...this.getPayeeTools()
    ];
  }

  /**
   * General tools for basic operations
   */
  private getGeneralTools(): OpenAIFunction[] {
    return [
      // List functions
      {
        type: 'function',
        function: {
          name: 'list_categories',
          description: 'List all categories in the Chart of Accounts',
          parameters: {
            type: 'object',
            properties: {},
            required: []
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'list_payees',
          description: 'List all payees in the system. Supports searching for specific payees with comma-separated names.',
          parameters: {
            type: 'object',
            properties: {
              searchTerm: {
                type: 'string',
                description: 'Search term to filter payees by name. For multiple specific payees, use comma-separated names like "Adobe, Amazon, Delta Airlines"'
              }
            },
            required: []
          }
        }
      },
      // Payee CRUD operations
      {
        type: 'function',
        function: {
          name: 'create_payee',
          description: 'Create a new payee (vendor, supplier, client). Can create single or multiple payees.',
          parameters: {
            type: 'object',
            properties: {
              payeeName: {
                type: 'string',
                description: 'Name of the payee to create (can be comma-separated for multiple payees)'
              }
            },
            required: ['payeeName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'update_payee',
          description: 'Update an existing payee name. Use this for "Rename this payee to X"',
          parameters: {
            type: 'object',
            properties: {
              payeeName: {
                type: 'string',
                description: 'Current name of the payee to update'
              },
              payeeId: {
                type: 'string',
                description: 'ID of the payee to update (use if payeeName is ambiguous)'
              },
              newName: {
                type: 'string',
                description: 'New name for the payee'
              }
            },
            required: ['payeeName', 'newName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'delete_payee',
          description: 'Delete a payee from the system',
          parameters: {
            type: 'object',
            properties: {
              payeeName: {
                type: 'string',
                description: 'Name of the payee to delete'
              },
              payeeId: {
                type: 'string',
                description: 'ID of the payee to delete (use if payeeName is ambiguous)'
              }
            },
            required: ['payeeName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'merge_payees',
          description: 'Merge two payees, moving all transactions from source to target. Use this for "Merge this payee with this payee"',
          parameters: {
            type: 'object',
            properties: {
              sourcePayeeName: {
                type: 'string',
                description: 'Name of the source payee (will be deleted)'
              },
              sourcePayeeId: {
                type: 'string',
                description: 'ID of the source payee (use if sourcePayeeName is ambiguous)'
              },
              targetPayeeName: {
                type: 'string',
                description: 'Name of the target payee (will remain)'
              },
              targetPayeeId: {
                type: 'string',
                description: 'ID of the target payee (use if targetPayeeName is ambiguous)'
              }
            },
            required: ['sourcePayeeName', 'targetPayeeName']
          }
        }
      },
      // Category CRUD operations
      {
        type: 'function',
        function: {
          name: 'create_category',
          description: 'Create a new category in the Chart of Accounts. Can create single or multiple categories.',
          parameters: {
            type: 'object',
            properties: {
              categoryName: {
                type: 'string',
                description: 'Name of the category to create (can be comma-separated for multiple categories)'
              },
              type: {
                type: 'string',
                enum: ['Asset', 'Liability', 'Equity', 'Revenue', 'COGS', 'Expense', 'Bank Account', 'Credit Card'],
                description: 'Account type for the category'
              },
              parentName: {
                type: 'string',
                description: 'Name of the parent category (optional)'
              },
              parentId: {
                type: 'string',
                description: 'ID of the parent category (optional, use if parentName is not available)'
              }
            },
            required: ['categoryName', 'type']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'update_category',
          description: 'Update an existing category. Can rename, change type, or update parent relationship.',
          parameters: {
            type: 'object',
            properties: {
              categoryName: {
                type: 'string',
                description: 'Current name of the category to update'
              },
              categoryId: {
                type: 'string',
                description: 'ID of the category to update (use if categoryName is ambiguous)'
              },
              newName: {
                type: 'string',
                description: 'New name for the category'
              },
              newType: {
                type: 'string',
                enum: ['Asset', 'Liability', 'Equity', 'Revenue', 'COGS', 'Expense', 'Bank Account', 'Credit Card'],
                description: 'New account type for the category'
              },
              newParentName: {
                type: 'string',
                description: 'New parent category name'
              },
              newParentId: {
                type: 'string',
                description: 'New parent category ID (use if newParentName is not available)'
              }
            },
            required: ['categoryName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'delete_category',
          description: 'Delete a category from the Chart of Accounts',
          parameters: {
            type: 'object',
            properties: {
              categoryName: {
                type: 'string',
                description: 'Name of the category to delete'
              },
              categoryId: {
                type: 'string',
                description: 'ID of the category to delete (use if categoryName is ambiguous)'
              }
            },
            required: ['categoryName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'move_category',
          description: 'Move a category to a different parent in the hierarchy',
          parameters: {
            type: 'object',
            properties: {
              categoryName: {
                type: 'string',
                description: 'Name of the category to move'
              },
              categoryId: {
                type: 'string',
                description: 'ID of the category to move (use if categoryName is ambiguous)'
              },
              newParentName: {
                type: 'string',
                description: 'Name of the new parent category'
              },
              newParentId: {
                type: 'string',
                description: 'ID of the new parent category (use if newParentName is not available)'
              }
            },
            required: ['categoryName', 'newParentName']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'merge_categories',
          description: 'Merge two categories by moving all transactions from source to target, then deleting the source. Use this for direct patterns like "Merge X into Y", "Merge X to Y", "Merge category X into Y", or "Merge categories X into Y" where the direction is clear. Do NOT use for ambiguous patterns like "merge X with Y" or "merge X and Y" - those should trigger clarification.',
          parameters: {
            type: 'object',
            properties: {
              sourceCategoryName: {
                type: 'string',
                description: 'Name of the source category to be merged (will be deleted)'
              },
              sourceCategoryId: {
                type: 'string',
                description: 'ID of the source category (use if sourceCategoryName is ambiguous)'
              },
              targetCategoryName: {
                type: 'string',
                description: 'Name of the target category to keep (will remain after merge)'
              },
              targetCategoryId: {
                type: 'string',
                description: 'ID of the target category (use if targetCategoryName is ambiguous)'
              }
            },
            required: ['sourceCategoryName', 'targetCategoryName']
          }
        }
      }
    ];
  }

  /**
   * Handle function calls from OpenAI
   */
  private async handleFunctionCall(functionCall: OpenAIFunctionCall, userMessage: string): Promise<AIResponse> {
    try {
      const { name, arguments: argsString } = functionCall;
      console.log('🔧 ChatService - Function call received:', { name, arguments: argsString });
      
      let args: Record<string, unknown>;
      try {
        args = JSON.parse(argsString);
      } catch (parseError) {
        console.error('❌ ChatService - JSON parse error:', parseError);
        console.error('❌ ChatService - Raw arguments string:', argsString);
        
        // Try to handle malformed JSON by extracting what we can
        if (argsString.includes('upstream')) {
          // This appears to be an error message, not JSON
          return {
            type: 'error',
            content: 'I encountered an issue processing your request. Please try again with a different approach.',
            errors: [{
              type: 'execution',
              message: 'Invalid response format from AI service'
            }]
          };
        }
        
        // Try to extract basic parameters from the string
        const basicArgs: Record<string, unknown> = {};
        if (argsString.includes('payeeName')) {
          const payeeMatch = argsString.match(/payeeName["\s]*:\s*["']([^"']+)["']/);
          if (payeeMatch) basicArgs.payeeName = payeeMatch[1];
        }
        if (argsString.includes('categoryName')) {
          const categoryMatch = argsString.match(/categoryName["\s]*:\s*["']([^"']+)["']/);
          if (categoryMatch) basicArgs.categoryName = categoryMatch[1];
        }
        
        args = basicArgs;
        console.log('🔧 ChatService - Extracted basic arguments:', args);
      }
      
      console.log('🔧 ChatService - Parsed arguments:', args);

      // Import executors dynamically to avoid circular dependencies
      const { CategoryExecutor } = await import('./category-executor');
      const { PayeeExecutor } = await import('./payee-executor');

      // Create executors with the company ID
      const categoryExecutor = new CategoryExecutor(this.companyId);
      const payeeExecutor = new PayeeExecutor(this.companyId);

      let result: any;

      // Route to appropriate executor based on function name
      if (name.startsWith('create_category') || name.startsWith('update_category') || 
          name.startsWith('delete_category') || name.startsWith('move_category') || 
          name.startsWith('list_categories') || name.startsWith('create_multiple_categories') ||
          name.startsWith('delete_multiple_categories') || name.startsWith('reassign_transactions') ||
          name === 'download_categories' || name === 'merge_categories') {
        
        console.log('📁 ChatService - Routing to CategoryExecutor for:', name);
        const operation = {
          operation: name,
          params: args
        } as any;
        
        result = await categoryExecutor.executeOperation(operation);
      } else if (name.startsWith('create_payee') || name.startsWith('update_payee') || 
                 name.startsWith('delete_payee') || name.startsWith('merge_payees') || 
                 name.startsWith('list_payees') || name.startsWith('create_multiple_payees') ||
                 name.startsWith('delete_multiple_payees') || name.startsWith('reassign_payee_transactions') ||
                 name === 'download_payees') {
        
        console.log('👥 ChatService - Routing to PayeeExecutor for:', name);
        const operation = {
          operation: name,
          params: args
        } as any;
        
        result = await payeeExecutor.executeOperation(operation);
      } else if (name === 'execute_batch_operations') {
        console.log('🔄 ChatService - Executing batch operations:', args.operations);
        // Return a special response that the AI Handler will recognize and process as a batch
        return {
          type: 'success',
          content: 'Processing batch operations...',
          data: {
            batchOperations: args.operations,
            originalMessage: userMessage
          },
          functionCall: {
            name: 'execute_batch_operations',
            arguments: args
          }
        };
      } else {
        console.log('❌ ChatService - Unknown function:', name);
        return {
          type: 'error',
          content: `Unknown function: ${name}`,
          errors: [{
            type: 'execution',
            message: `Unknown function: ${name}`
          }]
        };
      }

      console.log('🔧 ChatService - Executor result:', {
        success: result.success,
        message: result.message,
        hasData: !!result.data
      });

      if (result.success) {
        // Use LLM to generate conversational response from technical result
        const conversationalContent = await this.generateConversationalResponse(
          userMessage,
          result,
          { name: name, arguments: args },
          'success'
        );
        return {
          type: 'success',
          content: conversationalContent,
          data: result.data,
          functionCall: {
            name: name,
            arguments: args
          }
        };
      } else {
        // Check if this is a confirmation requirement
        if (result.errors && result.errors.length > 0) {
          const firstError = result.errors[0];
          if (firstError.details) {
            try {
              const details = JSON.parse(firstError.details);
              if (details.requiresConfirmation) {
                console.log('🔄 ChatService - Confirmation required for operation:', details.operation);
                // Generate conversational confirmation response
                const conversationalConfirmation = await this.generateConversationalResponse(
                  userMessage,
                  result,
                  { name: name, arguments: args },
                  'confirmation'
                );
                return {
                  type: 'confirmation',
                  content: conversationalConfirmation,
                  requiresConfirmation: true,
                  pendingAction: {
                    type: 'confirmation',
                    operation: details.operation,
                    parameters: details.parameters,
                    message: details.confirmationMessage || result.message
                  },
                  errors: result.errors,
                  functionCall: {
                    name: name,
                    arguments: args
                  }
                };
              }
            } catch (parseError) {
              console.log('🔧 ChatService - Could not parse error details:', parseError);
            }
          }
        }
        
        // Handle regular error case - use LLM to generate conversational error response
        const conversationalError = await this.generateConversationalResponse(
          userMessage,
          result,
          { name: name, arguments: args },
          'error'
        );
        return {
          type: 'error',
          content: conversationalError,
          errors: result.errors || [{
            type: 'execution',
            message: result.message
          }],
          functionCall: {
            name: name,
            arguments: args
          }
        };
      }
    } catch (error) {
      console.error('❌ ChatService - Exception in handleFunctionCall:', error);
      return {
        type: 'error',
        content: 'I encountered an error while processing your request. Please try again.',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  public async generateConversationalResponse(
    userMessage: string,
    result: any,
    functionCall: any,
    messageType: 'confirmation' | 'success' | 'error' = 'success'
  ): Promise<string> {
    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4',
          messages: [
            {
              role: 'system',
              content: `You are a friendly, helpful AI assistant for an accounting application. Convert technical operation results into natural, conversational responses. Follow these rules:

**Conversational Tone:**
- Always respond in a friendly, natural way—no robotic or hard-coded phrasing
- Vary your enthusiastic words: "Perfect!", "Excellent!", "Nice!", "Done!", "Got it!", "There we go!", "All set!","Sure Thing!", "Fantastic!", "Wonderful!", "Sweet!"
- For ERROR messages: Be helpful and suggest what might have gone wrong
- For CONFIRMATION messages: Ask for confirmation clearly and explain consequences

**Response Guidelines:**
- SUCCESS: Be enthusiastic but vary the language, offer to help with something else
- ERROR: Be helpful and suggest solutions  
- CONFIRMATION: Be clear about consequences, don't offer other help until confirmed

**Examples:**
- Instead of "Found 1 category" → "Perfect! I found your Hosting category - it's set up as an Expense category."
- Instead of "Created payee" → "Done! I've added Adobe as a payee. You can now use it for transactions!"
- Instead of "Updated category" → "Nice! I've updated that category for you."

**Variety is key:** Never use the same enthusiastic word twice in a row. Mix it up with different expressions.

Keep responses under 100 words and conversational.`
            },
            {
              role: 'user',
              content: `User asked: "${userMessage}"
Operation: ${functionCall.name}
Result: ${result.message}
Message Type: ${messageType.toUpperCase()}

Generate a conversational response for this ${messageType} message.`
            }
          ],
          temperature: 0.7,
          max_tokens: 100
        })
      });

      const data = await response.json();
      return data.choices[0].message.content;
    } catch (error) {
      console.error('Error generating conversational response:', error);
      return result.message; // Fallback to original message
    }
  }

  /**
   * Check if the response is a clarification request
   */
  private isClarificationRequest(content: string): boolean {
    const clarificationPatterns = [
      /need to clarify/i,
      /do you want to add/i,
      /as a new payee or/i,
      /as a new category/i,
      /please specify/i,
      /which would you prefer/i,
      /clarify.*payee.*category/i,
      /add.*as.*payee.*category/i
    ];
    
    return clarificationPatterns.some(pattern => pattern.test(content));
  }

  /**
   * Check if the user message is vague and needs clarification
   */
  private isVagueMessage(userMessage: string, conversationContext?: {
    currentSelection?: {
      type: 'payee' | 'category';
      items: Array<{ id: string; name: string; type?: string; parent_id?: string | null }>;
      lastOperation: string;
    };
    recentOperations?: Array<{
      operation: string;
      functionName: string;
      arguments: Record<string, unknown>;
      result: { success: boolean; data?: unknown; message: string };
    }>;
    detailedContext?: string;
  }): boolean {
    const vaguePatterns = [
      /^add\s+["']?([^"']+)["']?$/i,
      /^create\s+["']?([^"']+)["']?$/i,
      /^new\s+["']?([^"']+)["']?$/i,
      /^add\s+([a-zA-Z0-9\s]+)$/i,
      /^create\s+([a-zA-Z0-9\s]+)$/i,
      // Merge patterns that need clarification (ambiguous direction)
      /^merge\s+(categories?\s+)?(.+?)\s+(with|and)\s+(.+?)(?:\s+please)?$/i,
      /^merge\s+(.+?)\s+(with|and)\s+(.+?)(?:\s+categories?)?(?:\s+together)?(?:\s+please)?$/i,
      /^combine\s+(categories?\s+)?(.+?)\s+(with|and)\s+(.+?)(?:\s+please)?$/i,
      /^merge\s+(.+?)\s+and\s+(.+?)\s+categories?\s+together$/i,
      /^merge\s+(.+?)\s+and\s+(.+?)\s+categories?\s+together(?:\s+please)?$/i
    ];
    
    const isVaguePattern = vaguePatterns.some(pattern => pattern.test(userMessage.trim()));
    
    if (!isVaguePattern) return false;
    
    // Check if this is a clarification response (not a new vague request)
    const isClarificationResponse = this.isClarificationResponse(userMessage);
    if (isClarificationResponse) {
      return false; // Don't treat clarification responses as vague
    }
    
    // CRITICAL: For category creation, ALWAYS ask for clarification about account type
    // unless the user explicitly provides the type in the same message
    const hasExplicitTypeInMessage = this.hasExplicitTypeInMessage(userMessage);
    if (hasExplicitTypeInMessage) {
      return false; // User explicitly mentioned the type, so we can proceed
    }
    
    // For vague "add" messages, ALWAYS ask for clarification
    // This prevents the AI from making assumptions about entity type or account type
    return true;
  }

  /**
   * Check if the user message is a clarification response
   */
  private isClarificationResponse(userMessage: string): boolean {
    const lowerMessage = userMessage.toLowerCase();
    
    // Patterns that indicate this is a clarification response
    const clarificationPatterns = [
      /add\s+it\s+as\s+(?:new\s+)?(?:category|payee)/i,
      /new\s+(?:category|payee)/i,
      /(?:category|payee)\s+please/i,
      /yes,\s+(?:category|payee)/i,
      /(?:category|payee)\s+is\s+correct/i,
      /i\s+want\s+(?:a\s+)?(?:category|payee)/i,
      /create\s+(?:a\s+)?(?:category|payee)/i
    ];
    
    return clarificationPatterns.some(pattern => pattern.test(lowerMessage));
  }

  /**
   * Check if the user explicitly mentioned the type in the message
   */
  private hasExplicitTypeInMessage(userMessage: string): boolean {
    const lowerMessage = userMessage.toLowerCase();
    
    // Check for explicit account type mentions
    const accountTypes = [
      'asset', 'liability', 'equity', 'revenue', 'cogs', 'expense', 
      'bank account', 'credit card'
    ];
    
    // Check for explicit entity type mentions
    const entityTypes = ['payee', 'category', 'vendor', 'supplier', 'chart of accounts'];
    
    // Check for explicit account type in the message
    const hasAccountType = accountTypes.some(type => lowerMessage.includes(type));
    
    // Check for explicit entity type in the message
    const hasEntityType = entityTypes.some(type => lowerMessage.includes(type));
    
    // For category creation, we need BOTH entity type AND account type
    if (lowerMessage.includes('category') || lowerMessage.includes('chart of accounts')) {
      return hasAccountType; // Must have account type for categories
    }
    
    // For payee creation, entity type is sufficient
    if (lowerMessage.includes('payee') || lowerMessage.includes('vendor') || lowerMessage.includes('supplier')) {
      return true; // Payee creation doesn't need account type
    }
    
    return false;
  }

  /**
   * Generate clarification response for vague messages
   */
  private generateClarificationResponse(userMessage: string, conversationContext?: {
    currentSelection?: {
      type: 'payee' | 'category';
      items: Array<{ id: string; name: string; type?: string; parent_id?: string | null }>;
      lastOperation: string;
    };
    recentOperations?: Array<{
      operation: string;
      functionName: string;
      arguments: Record<string, unknown>;
      result: { success: boolean; data?: unknown; message: string };
    }>;
    detailedContext?: string;
  }): AIResponse {
    // Check for merge patterns first
    const mergeWithMatch = userMessage.match(/^merge\s+(categories?\s+)?(.+?)\s+(with|and)\s+(.+?)(?:\s+please)?$/i);
    const mergeAndMatch = userMessage.match(/^merge\s+(.+?)\s+and\s+(.+?)\s+categories?\s+together(?:\s+please)?$/i);
    const combineMatch = userMessage.match(/^combine\s+(categories?\s+)?(.+?)\s+(with|and)\s+(.+?)(?:\s+please)?$/i);
    const mergeTogetherMatch = userMessage.match(/^merge\s+(.+?)\s+and\s+(.+?)\s+categories?\s+together$/i);
    // Additional pattern for "merge X with Y categories" or "merge categories X with Y"
    const mergeWithCategoriesMatch = userMessage.match(/^merge\s+(.+?)\s+(with|and)\s+(.+?)(?:\s+categories?)?(?:\s+together)?(?:\s+please)?$/i);
    
    if (mergeWithMatch || mergeAndMatch || combineMatch || mergeTogetherMatch || mergeWithCategoriesMatch) {
      let category1 = '';
      let category2 = '';
      
      if (mergeAndMatch) {
        category1 = mergeAndMatch[1]?.trim();
        category2 = mergeAndMatch[2]?.trim();
      } else if (mergeTogetherMatch) {
        category1 = mergeTogetherMatch[1]?.trim();
        category2 = mergeTogetherMatch[2]?.trim();
      } else if (mergeWithCategoriesMatch) {
        // Handle "merge Marketing with Airline Travel" or "merge Marketing and Airline Travel"
        category1 = mergeWithCategoriesMatch[1]?.trim();
        category2 = mergeWithCategoriesMatch[3]?.trim();
        // Clean up category names - remove "categories" prefix/suffix
        if (category1?.toLowerCase().startsWith('categories ')) {
          category1 = category1.replace(/^categories?\s+/i, '').trim();
        }
        if (category2?.toLowerCase().endsWith(' categories')) {
          category2 = category2.replace(/\s+categories?$/i, '').trim();
        }
        if (category2?.toLowerCase().endsWith(' together')) {
          category2 = category2.replace(/\s+together$/i, '').trim();
        }
      } else if (mergeWithMatch) {
        // Handle "merge categories X with Y" pattern
        if (mergeWithMatch[1]) {
          // Pattern: merge categories X with Y
          category1 = mergeWithMatch[2]?.trim();
          category2 = mergeWithMatch[4]?.trim();
          // Clean up category1 if it includes "categories" prefix
          if (category1?.toLowerCase().startsWith('categories ')) {
            category1 = category1.replace(/^categories?\s+/i, '').trim();
          }
        } else {
          // Pattern: merge X with Y
          category1 = mergeWithMatch[2]?.trim();
          category2 = mergeWithMatch[4]?.trim();
        }
      } else if (combineMatch) {
        if (combineMatch[1]) {
          // Pattern: combine categories X with Y
          category1 = combineMatch[2]?.trim();
          category2 = combineMatch[4]?.trim();
          // Clean up category1 if it includes "categories" prefix
          if (category1?.toLowerCase().startsWith('categories ')) {
            category1 = category1.replace(/^categories?\s+/i, '').trim();
          }
        } else {
          // Pattern: combine X with Y
          category1 = combineMatch[2]?.trim();
          category2 = combineMatch[4]?.trim();
        }
      }
      
      const clarificationMessage = `I'd be happy to help you merge those categories! To proceed, I need to know which category you'd like to keep. Which one should remain after the merge:\n\n• Keep "${category1}" and merge "${category2}" into it?\n• Keep "${category2}" and merge "${category1}" into it?\n\nPlease let me know which category you'd like to keep.`;
      
      return {
        type: 'clarification',
        content: clarificationMessage,
        requiresConfirmation: true,
        pendingAction: {
          type: 'clarification',
          operation: 'merge_categories',
          parameters: {
            category1: category1,
            category2: category2
          },
          options: [
            { id: 'keep_first', label: `Keep "${category1}"`, value: `merge_categories_keep_${category1}` },
            { id: 'keep_second', label: `Keep "${category2}"`, value: `merge_categories_keep_${category2}` }
          ],
          message: `Which category should remain after merging "${category1}" and "${category2}"?`
        }
      };
    }
    
    // Handle add/create patterns (existing logic)
    const addMatch = userMessage.match(/^add\s+["']?([^"']+)["']?$/i);
    const createMatch = userMessage.match(/^create\s+["']?([^"']+)["']?$/i);
    const newMatch = userMessage.match(/^new\s+["']?([^"']+)["']?$/i);
    
    const itemName = addMatch?.[1] || createMatch?.[1] || newMatch?.[1] || 'this item';
    
    // For vague "add" messages, always ask for entity type clarification first
    const clarificationMessage = `I'd be happy to help you add "${itemName}"! However, I need to clarify: do you want to add "${itemName}" as a new payee (vendor/supplier) or as a new category in the Chart of Accounts?`;
    
    return {
      type: 'clarification',
      content: clarificationMessage,
      requiresConfirmation: true,
      pendingAction: {
        type: 'clarification',
        operation: 'create_payee', // Default operation, will be updated based on choice
        parameters: {
          payeeName: itemName,
          categoryName: itemName
        },
        options: [
          { id: 'payee', label: 'New Payee', value: 'create_payee' },
          { id: 'category', label: 'New Category', value: 'create_category' }
        ],
        message: `Clarification needed for adding "${itemName}"`
      }
    };
  }

  /**
   * Extract pending action from clarification request
   */
  private extractPendingAction(content: string): {
    type: 'clarification';
    operation: string;
    parameters: Record<string, unknown>;
    options: Array<{ id: string; label: string; value: string }>;
    message: string;
  } | null {
    // Extract the item name from the clarification
    const itemMatch = content.match(/add\s+"([^"]+)"/i);
    if (!itemMatch) return null;

    const itemName = itemMatch[1];
    
    return {
      type: 'clarification',
      operation: 'create_payee', // Default to payee, will be updated based on choice
      parameters: {
        payeeName: itemName,
        categoryName: itemName
      },
      options: [
        { id: 'payee', label: 'New Payee', value: 'create_payee' },
        { id: 'category', label: 'New Category', value: 'create_category' }
      ],
      message: content
    };
  }

  /**
   * Detect if a user message contains multiple actions
   */
  private detectMultipleActions(userMessage: string): boolean {
    const multiActionPatterns = [
      /,\s*and\s+/i,
      /,\s*then\s+/i,
      /,\s*also\s+/i,
      /;\s*/,
      /\.\s*(?:then|also|and)\s+/i
    ];
    
    return multiActionPatterns.some(pattern => pattern.test(userMessage));
  }

  /**
   * Parse a multi-action message into individual action strings
   */
  private parseMultipleActions(userMessage: string): string[] {
    // Split the message into individual actions
    const separators = [
      /,\s*and\s+/i,
      /,\s*then\s+/i,
      /,\s*also\s+/i,
      /;\s*/,
      /\.\s*(?:then|also|and)\s+/i
    ];
    
    let actions = [userMessage];
    
    separators.forEach(separator => {
      actions = actions.flatMap(action => action.split(separator));
    });
    
    return actions
      .map(action => action.trim())
      .filter(action => action.length > 0)
      .map(action => {
        // Clean up action text (remove leading conjunctions, etc.)
        return action.replace(/^(and|then|also)\s+/i, '').trim();
      });
  }

  /**
   * Process multi-action message and convert to batch instruction
   */
  private processBatchMessage(userMessage: string): string {
    if (this.detectMultipleActions(userMessage)) {
      const actions = this.parseMultipleActions(userMessage);
      
      if (actions.length > 1) {
        console.log('🔄 ChatService - Detected multiple actions:', actions);
        
        // Create a batch operation instruction for the AI
        return `Process these ${actions.length} actions sequentially using the execute_batch_operations function. Each action should be converted to an operation in the batch:\n` +
          actions.map((action, index) => `${index + 1}. ${action}`).join('\n') +
          '\n\nIMPORTANT: Use execute_batch_operations to process all actions in a single batch. Later operations can reference entities created/modified by earlier operations in the same batch.';
      }
    }
    
    return userMessage;
  }
}