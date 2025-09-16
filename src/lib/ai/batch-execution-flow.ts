/**
 * Complete Execution Flow for Multi-Action Batches
 * 
 * This file demonstrates the complete execution flow for handling multi-action
 * requests like "Add T-Mobile as payee, rename Travel to Trips, and set Trips parent to Operating Expenses"
 */

import { BatchOperation, CategoryOperation, PayeeOperation, OperationResult, AIResponse } from './types';

export interface BatchExecutionFlow {
  // Input
  userMessage: string;
  originalActions: string[];
  
  // Processing
  parsedOperations: (CategoryOperation | PayeeOperation)[];
  batchOperation: BatchOperation;
  
  // Execution
  executionResults: OperationResult[];
  contextResolutions: Array<{
    operationIndex: number;
    resolvedContext: any;
    applied: boolean;
  }>;
  
  // Output
  finalResponse: AIResponse;
  highlights: {
    payeeIds: string[];
    categoryIds: string[];
  };
  errors: string[];
  warnings: string[];
}

export class BatchExecutionFlowDemo {
  
  /**
   * Demonstrate the complete execution flow for a multi-action request
   */
  static async demonstrateCompleteFlow(
    userMessage: string,
    aiHandler: any,
    contextManager: any
  ): Promise<BatchExecutionFlow> {
    
    console.log('🚀 Starting Complete Execution Flow Demo');
    console.log('📝 User Message:', userMessage);
    
    const flow: BatchExecutionFlow = {
      userMessage,
      originalActions: [],
      parsedOperations: [],
      batchOperation: { operations: [] },
      executionResults: [],
      contextResolutions: [],
      finalResponse: {} as AIResponse,
      highlights: { payeeIds: [], categoryIds: [] },
      errors: [],
      warnings: []
    };
    
    // Step 1: Parse multiple actions
    flow.originalActions = this.parseMultipleActions(userMessage);
    console.log('🔍 Step 1 - Parsed Actions:', flow.originalActions);
    
    // Step 2: Convert actions to operations
    flow.parsedOperations = await this.convertActionsToOperations(flow.originalActions);
    console.log('🔧 Step 2 - Parsed Operations:', flow.parsedOperations);
    
    // Step 3: Create batch operation
    flow.batchOperation = {
      operations: flow.parsedOperations
    };
    console.log('📦 Step 3 - Batch Operation Created:', flow.batchOperation);
    
    // Step 4: Pre-validate operations
    flow.warnings = await this.preValidateOperations(flow.parsedOperations);
    if (flow.warnings.length > 0) {
      console.log('⚠️ Step 4 - Pre-validation Warnings:', flow.warnings);
    }
    
    // Step 5: Execute batch operation
    const executionResult = await aiHandler.executeBatchOperation(flow.batchOperation);
    flow.finalResponse = executionResult;
    flow.executionResults = executionResult.data?.results || [];
    flow.errors = executionResult.data?.errors || [];
    flow.highlights = executionResult.data?.highlights || { payeeIds: [], categoryIds: [] };
    
    console.log('✅ Step 5 - Execution Complete:', {
      successCount: flow.executionResults.filter(r => r.success).length,
      totalCount: flow.executionResults.length,
      errors: flow.errors.length,
      highlights: flow.highlights
    });
    
    return flow;
  }
  
  /**
   * Parse multiple actions from a user message
   */
  private static parseMultipleActions(userMessage: string): string[] {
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
      .map(action => action.replace(/^(and|then|also)\s+/i, '').trim());
  }
  
  /**
   * Convert parsed actions to operations
   */
  private static async convertActionsToOperations(actions: string[]): Promise<(CategoryOperation | PayeeOperation)[]> {
    const operations: (CategoryOperation | PayeeOperation)[] = [];
    
    for (const action of actions) {
      const operation = await this.parseActionToOperation(action);
      if (operation) {
        operations.push(operation);
      }
    }
    
    return operations;
  }
  
  /**
   * Parse a single action to an operation
   */
  private static async parseActionToOperation(action: string): Promise<CategoryOperation | PayeeOperation | null> {
    const lowerAction = action.toLowerCase();
    
    // Payee operations
    if (lowerAction.includes('add') && lowerAction.includes('payee')) {
      const payeeName = this.extractQuotedString(action);
      if (payeeName) {
        return {
          operation: 'create_payee',
          params: { payeeName }
        } as PayeeOperation;
      }
    }
    
    if (lowerAction.includes('rename') && lowerAction.includes('payee')) {
      const [oldName, newName] = this.extractRenameNames(action);
      if (oldName && newName) {
        return {
          operation: 'update_payee',
          params: { payeeName: oldName, newName }
        } as PayeeOperation;
      }
    }
    
    // Category operations
    if (lowerAction.includes('create') && lowerAction.includes('category')) {
      const categoryName = this.extractQuotedString(action);
      const type = this.extractCategoryType(action);
      const parentName = this.extractParentName(action);
      
      if (categoryName && type) {
        return {
          operation: 'create_category',
          params: { 
            categoryName, 
            type,
            parentName: parentName || undefined
          }
        } as CategoryOperation;
      }
    }
    
    if (lowerAction.includes('rename') && lowerAction.includes('category')) {
      const [oldName, newName] = this.extractRenameNames(action);
      if (oldName && newName) {
        return {
          operation: 'update_category',
          params: { categoryName: oldName, newName }
        } as CategoryOperation;
      }
    }
    
    if (lowerAction.includes('set') && lowerAction.includes('parent')) {
      const categoryName = this.extractQuotedString(action);
      const parentName = this.extractParentName(action);
      
      if (categoryName && parentName) {
        return {
          operation: 'move_category',
          params: { categoryName, newParentName: parentName }
        } as CategoryOperation;
      }
    }
    
    return null;
  }
  
  /**
   * Extract quoted string from action
   */
  private static extractQuotedString(action: string): string | null {
    const match = action.match(/"([^"]+)"/);
    return match ? match[1] : null;
  }
  
  /**
   * Extract rename names from action
   */
  private static extractRenameNames(action: string): [string | null, string | null] {
    const renameMatch = action.match(/rename\s+(?:category\s+)?["']?([^"']+)["']?\s+to\s+["']?([^"']+)["']?/i);
    if (renameMatch) {
      return [renameMatch[1], renameMatch[2]];
    }
    return [null, null];
  }
  
  /**
   * Extract category type from action
   */
  private static extractCategoryType(action: string): string {
    const types = ['Asset', 'Liability', 'Equity', 'Revenue', 'COGS', 'Expense', 'Bank Account', 'Credit Card'];
    for (const type of types) {
      if (action.toLowerCase().includes(type.toLowerCase())) {
        return type;
      }
    }
    return 'Expense'; // Default type
  }
  
  /**
   * Extract parent name from action
   */
  private static extractParentName(action: string): string | null {
    const parentMatch = action.match(/under\s+["']?([^"']+)["']?/i) || 
                       action.match(/parent\s+to\s+["']?([^"']+)["']?/i);
    return parentMatch ? parentMatch[1] : null;
  }
  
  /**
   * Pre-validate operations
   */
  private static async preValidateOperations(operations: (CategoryOperation | PayeeOperation)[]): Promise<string[]> {
    const warnings: string[] = [];
    
    for (let i = 0; i < operations.length; i++) {
      const operation = operations[i];
      
      // Check for potential circular dependencies
      if (operation.operation === 'move_category') {
        const params = operation.params as any;
        if (params.categoryName && params.newParentName && 
            params.categoryName.toLowerCase() === params.newParentName.toLowerCase()) {
          warnings.push(`Operation ${i + 1}: Cannot move category "${params.categoryName}" to itself`);
        }
      }
      
      // Check for duplicate operations
      for (let j = i + 1; j < operations.length; j++) {
        const nextOp = operations[j];
        if (operation.operation === nextOp.operation) {
          const opParams = operation.params as any;
          const nextOpParams = nextOp.params as any;
          
          if (operation.operation === 'create_payee' && 
              opParams.payeeName && nextOpParams.payeeName &&
              opParams.payeeName.toLowerCase() === nextOpParams.payeeName.toLowerCase()) {
            warnings.push(`Operations ${i + 1} and ${j + 1}: Duplicate payee creation for "${opParams.payeeName}"`);
          }
          
          if (operation.operation === 'create_category' && 
              opParams.categoryName && nextOpParams.categoryName &&
              opParams.categoryName.toLowerCase() === nextOpParams.categoryName.toLowerCase()) {
            warnings.push(`Operations ${i + 1} and ${j + 1}: Duplicate category creation for "${opParams.categoryName}"`);
          }
        }
      }
    }
    
    return warnings;
  }
  
  /**
   * Generate a comprehensive report of the execution flow
   */
  static generateExecutionReport(flow: BatchExecutionFlow): string {
    let report = `# Batch Execution Flow Report\n\n`;
    
    report += `## Input\n`;
    report += `- **User Message**: "${flow.userMessage}"\n`;
    report += `- **Parsed Actions**: ${flow.originalActions.length}\n`;
    flow.originalActions.forEach((action, index) => {
      report += `  ${index + 1}. ${action}\n`;
    });
    
    report += `\n## Processing\n`;
    report += `- **Parsed Operations**: ${flow.parsedOperations.length}\n`;
    flow.parsedOperations.forEach((op, index) => {
      report += `  ${index + 1}. ${op.operation}: ${JSON.stringify(op.params)}\n`;
    });
    
    if (flow.warnings.length > 0) {
      report += `\n## Warnings\n`;
      flow.warnings.forEach(warning => {
        report += `- ⚠️ ${warning}\n`;
      });
    }
    
    report += `\n## Execution Results\n`;
    const successCount = flow.executionResults.filter(r => r.success).length;
    const totalCount = flow.executionResults.length;
    report += `- **Success Rate**: ${successCount}/${totalCount} (${Math.round(successCount/totalCount*100)}%)\n`;
    
    flow.executionResults.forEach((result, index) => {
      const status = result.success ? '✅' : '❌';
      report += `  ${index + 1}. ${status} ${result.message}\n`;
    });
    
    if (flow.errors.length > 0) {
      report += `\n## Errors\n`;
      flow.errors.forEach(error => {
        report += `- ❌ ${error}\n`;
      });
    }
    
    if (flow.highlights.payeeIds.length > 0 || flow.highlights.categoryIds.length > 0) {
      report += `\n## Highlights\n`;
      if (flow.highlights.payeeIds.length > 0) {
        report += `- **Payees**: ${flow.highlights.payeeIds.join(', ')}\n`;
      }
      if (flow.highlights.categoryIds.length > 0) {
        report += `- **Categories**: ${flow.highlights.categoryIds.join(', ')}\n`;
      }
    }
    
    report += `\n## Final Response\n`;
    report += `- **Type**: ${flow.finalResponse.type}\n`;
    report += `- **Content**: ${flow.finalResponse.content?.substring(0, 200)}...\n`;
    
    return report;
  }
}

// Example usage and testing
export const exampleFlows = {
  // Example 1: Basic 3-action batch
  basicThreeAction: {
    userMessage: "Add 'T-Mobile' as a payee, rename Category 'Travel' to 'Trips', and set 'Trips' parent to 'Operating Expenses'",
    expectedOperations: [
      { operation: 'create_payee', params: { payeeName: 'T-Mobile' } },
      { operation: 'update_category', params: { categoryName: 'Travel', newName: 'Trips' } },
      { operation: 'move_category', params: { categoryName: 'Trips', newParentName: 'Operating Expenses' } }
    ]
  },
  
  // Example 2: Complex 5-action batch
  complexFiveAction: {
    userMessage: "Add Adobe, Microsoft, Google as payees, create Software category under Operating Expenses, and create Subscriptions category under Software",
    expectedOperations: [
      { operation: 'create_multiple_payees', params: { payeeNames: ['Adobe', 'Microsoft', 'Google'] } },
      { operation: 'create_category', params: { categoryName: 'Software', type: 'Expense', parentName: 'Operating Expenses' } },
      { operation: 'create_category', params: { categoryName: 'Subscriptions', type: 'Expense', parentName: 'Software' } }
    ]
  },
  
  // Example 3: Error handling example
  errorHandling: {
    userMessage: "Add 'Test Payee' as payee, rename 'NonExistentCategory' to 'NewName', and set 'NewName' parent to 'Operating Expenses'",
    expectedOperations: [
      { operation: 'create_payee', params: { payeeName: 'Test Payee' } },
      { operation: 'update_category', params: { categoryName: 'NonExistentCategory', newName: 'NewName' } },
      { operation: 'move_category', params: { categoryName: 'NewName', newParentName: 'Operating Expenses' } }
    ]
  }
}; 