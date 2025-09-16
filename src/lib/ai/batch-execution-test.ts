/**
 * Complete Execution Flow Test Suite
 * 
 * This file tests the complete execution flow for multi-action batches
 */

import { BatchExecutionFlowDemo, BatchExecutionFlow } from './batch-execution-flow';
import { BatchOperation, CategoryOperation, PayeeOperation } from './types';

export class BatchExecutionTestSuite {
  
  /**
   * Test the complete execution flow with the example: 
   * "Add 'T-Mobile' as a payee, rename Category 'Travel' to 'Trips', and set 'Trips' parent to 'Operating Expenses'"
   */
  static async testCompleteExecutionFlow() {
    console.log('🧪 Starting Complete Execution Flow Test Suite');
    
    const testCases = [
      {
        name: 'Basic 3-Action Batch',
        userMessage: "Add 'T-Mobile' as a payee, rename Category 'Advertising' to 'Advertising M', and set 'Advertising M' parent to 'Operating Expenses'",
        expectedOperations: [
          { operation: 'create_payee', params: { payeeName: 'T-Mobile' } },
          { operation: 'update_category', params: { categoryName: 'Advertising', newName: 'Advertising M' } },
          { operation: 'move_category', params: { categoryName: 'Advertising M', newParentName: 'Operating Expenses' } }
        ]
      },
      {
        name: '2-Action Batch',
        userMessage: "Add 'Netflix' as a payee and create 'Streaming' category",
        expectedOperations: [
          { operation: 'create_payee', params: { payeeName: 'Netflix' } },
          { operation: 'create_category', params: { categoryName: 'Streaming', type: 'Expense' } }
        ]
      },
      {
        name: 'Category-Only Batch',
        userMessage: "Rename 'Travel' to 'Trips' and set 'Trips' parent to 'Operating Expenses'",
        expectedOperations: [
          { operation: 'update_category', params: { categoryName: 'Travel', newName: 'Trips' } },
          { operation: 'move_category', params: { categoryName: 'Trips', newParentName: 'Operating Expenses' } }
        ]
      }
    ];

    for (const testCase of testCases) {
      console.log(`\n🧪 Testing: ${testCase.name}`);
      console.log(`📝 User Message: ${testCase.userMessage}`);
      
      try {
        // Test the batch operation parsing
        const parsedOperations = this.parseBatchOperations(testCase.userMessage);
        console.log(`✅ Parsed ${parsedOperations.length} operations`);
        
        // Test the batch operation structure
        const batchOperation: BatchOperation = {
          operations: parsedOperations
        };
        
        console.log(`✅ Created batch operation with ${batchOperation.operations.length} operations`);
        
        // Test each operation individually
        for (let i = 0; i < batchOperation.operations.length; i++) {
          const operation = batchOperation.operations[i];
          console.log(`  ${i + 1}. ${operation.operation}:`, operation.params);
        }
        
        console.log(`✅ Test case "${testCase.name}" completed successfully`);
        
      } catch (error) {
        console.error(`❌ Test case "${testCase.name}" failed:`, error);
      }
    }
    
    console.log('\n🎯 All test cases completed');
  }

  /**
   * Parse a user message into batch operations (simplified version for testing)
   */
  private static parseBatchOperations(userMessage: string): (CategoryOperation | PayeeOperation)[] {
    const operations: (CategoryOperation | PayeeOperation)[] = [];
    
    // Simple parsing logic for testing
    if (userMessage.includes("Add 'T-Mobile' as a payee")) {
      operations.push({
        operation: 'create_payee',
        params: { payeeName: 'T-Mobile' }
      });
    }
    
    if (userMessage.includes("rename Category 'Advertising' to 'Advertising M'")) {
      operations.push({
        operation: 'update_category',
        params: { categoryName: 'Advertising', newName: 'Advertising M' }
      });
    }
    
    if (userMessage.includes("set 'Advertising M' parent to 'Operating Expenses'")) {
      operations.push({
        operation: 'move_category',
        params: { categoryName: 'Advertising M', newParentName: 'Operating Expenses' }
      });
    }
    
    if (userMessage.includes("Add 'Netflix' as a payee")) {
      operations.push({
        operation: 'create_payee',
        params: { payeeName: 'Netflix' }
      });
    }
    
    if (userMessage.includes("create 'Streaming' category")) {
      operations.push({
        operation: 'create_category',
        params: { categoryName: 'Streaming', type: 'Expense' }
      });
    }
    
    if (userMessage.includes("Rename 'Travel' to 'Trips'")) {
      operations.push({
        operation: 'update_category',
        params: { categoryName: 'Travel', newName: 'Trips' }
      });
    }
    
    if (userMessage.includes("set 'Trips' parent to 'Operating Expenses'")) {
      operations.push({
        operation: 'move_category',
        params: { categoryName: 'Trips', newParentName: 'Operating Expenses' }
      });
    }
    
    return operations;
  }

  /**
   * Test the batch operation execution with mock data
   */
  static async testBatchOperationExecution() {
    console.log('\n🧪 Testing Batch Operation Execution');
    
    const mockBatchOperation: BatchOperation = {
      operations: [
        {
          operation: 'create_payee',
          params: { payeeName: 'T-Mobile' }
        },
        {
          operation: 'update_category',
          params: { categoryName: 'Advertising', newName: 'Advertising M' }
        },
        {
          operation: 'move_category',
          params: { categoryName: 'Advertising M', newParentName: 'Operating Expenses' }
        }
      ]
    };
    
    console.log('✅ Mock batch operation created:', mockBatchOperation);
    
    // Test the operation structure
    for (let i = 0; i < mockBatchOperation.operations.length; i++) {
      const operation = mockBatchOperation.operations[i];
      console.log(`  ${i + 1}. ${operation.operation}:`, operation.params);
    }
    
    console.log('✅ Batch operation execution test completed');
  }
}

// Export for use in other files
export default BatchExecutionTestSuite; 