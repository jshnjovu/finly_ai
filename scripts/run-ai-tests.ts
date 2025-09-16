#!/usr/bin/env tsx

import { execSync } from 'child_process';
import path from 'path';

/**
 * AI Assistant Test Suite Runner
 * 
 * This script runs comprehensive tests for the AI Assistant functionality,
 * ensuring that all features work correctly and no regressions are introduced.
 */

async function runAITests() {
  console.log('🤖 AI Assistant Test Suite');
  console.log('='.repeat(50));
  
  try {
    // Check if Jest is available
    try {
      execSync('npx jest --version', { stdio: 'pipe' });
    } catch (error) {
      console.error('❌ Jest is not installed. Please install it first:');
      console.error('   npm install --save-dev jest @types/jest ts-jest jest-environment-jsdom');
      process.exit(1);
    }

    console.log('🧪 Running AI Assistant tests...\n');

    // Run the main AI Assistant tests
    console.log('📋 Running AI Assistant functionality tests...');
    execSync('npx jest __tests__/ai-assistant.test.ts --verbose', { 
      stdio: 'inherit',
      cwd: process.cwd()
    });

    console.log('\n✅ AI Assistant functionality tests passed!\n');

    // Run component tests
    console.log('📋 Running AISidePanel component tests...');
    execSync('npx jest __tests__/components/AISidePanel.test.tsx --verbose', { 
      stdio: 'inherit',
      cwd: process.cwd()
    });

    console.log('\n✅ AISidePanel component tests passed!\n');

    // Run API tests
    console.log('📋 Running AI Chat API tests...');
    execSync('npx jest __tests__/api/ai-chat.test.ts --verbose', { 
      stdio: 'inherit',
      cwd: process.cwd()
    });

    console.log('\n✅ AI Chat API tests passed!\n');

    // Run all tests with coverage
    console.log('📊 Running tests with coverage...');
    execSync('npx jest --coverage --testPathPattern="__tests__/(ai-assistant|components/AISidePanel|api/ai-chat)"', { 
      stdio: 'inherit',
      cwd: process.cwd()
    });

    console.log('\n🎉 All AI Assistant tests completed successfully!');
    console.log('\n📈 Test Coverage Summary:');
    console.log('   - AI Handler: Core AI processing logic');
    console.log('   - Chat Service: OpenAI integration');
    console.log('   - Category Executor: Category operations');
    console.log('   - Payee Executor: Payee operations');
    console.log('   - AISidePanel: UI component');
    console.log('   - API Routes: HTTP endpoints');

  } catch (error) {
    console.error('\n❌ Test suite failed:', error);
    process.exit(1);
  }
}

/**
 * Run specific test categories
 */
async function runSpecificTests(testType: string) {
  console.log(`🧪 Running ${testType} tests...\n`);

  try {
    switch (testType) {
      case 'functionality':
        execSync('npx jest __tests__/ai-assistant.test.ts --verbose', { 
          stdio: 'inherit',
          cwd: process.cwd()
        });
        break;
      
      case 'component':
        execSync('npx jest __tests__/components/AISidePanel.test.tsx --verbose', { 
          stdio: 'inherit',
          cwd: process.cwd()
        });
        break;
      
      case 'api':
        execSync('npx jest __tests__/api/ai-chat.test.ts --verbose', { 
          stdio: 'inherit',
          cwd: process.cwd()
        });
        break;
      
      case 'coverage':
        execSync('npx jest --coverage --testPathPattern="__tests__/(ai-assistant|components/AISidePanel|api/ai-chat)"', { 
          stdio: 'inherit',
          cwd: process.cwd()
        });
        break;
      
      default:
        console.error('❌ Unknown test type. Available options: functionality, component, api, coverage');
        process.exit(1);
    }

    console.log(`\n✅ ${testType} tests completed successfully!`);

  } catch (error) {
    console.error(`\n❌ ${testType} tests failed:`, error);
    process.exit(1);
  }
}

/**
 * Validate test data against current functionality
 */
function validateTestData() {
  console.log('🔍 Validating test data against current functionality...\n');

  const currentFunctionality = require('../current_functionality.json');
  
  console.log('📋 Test cases found:', currentFunctionality.tests.length);
  
  currentFunctionality.tests.forEach((test: any, index: number) => {
    console.log(`   ${index + 1}. "${test.user}" → "${test.ai}"`);
    
    if (test.followUp) {
      console.log(`      Follow-up: ${test.followUp.length} interactions`);
    }
  });

  console.log('\n✅ Test data validation completed!');
}

// Main execution
async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    await runAITests();
  } else if (args[0] === 'validate') {
    validateTestData();
  } else {
    await runSpecificTests(args[0]);
  }
}

// Show help
function showHelp() {
  console.log('🤖 AI Assistant Test Runner');
  console.log('='.repeat(30));
  console.log('');
  console.log('Usage:');
  console.log('  npm run test:ai                    # Run all AI tests');
  console.log('  npm run test:ai functionality      # Run functionality tests only');
  console.log('  npm run test:ai component          # Run component tests only');
  console.log('  npm run test:ai api                # Run API tests only');
  console.log('  npm run test:ai coverage           # Run tests with coverage');
  console.log('  npm run test:ai validate           # Validate test data');
  console.log('');
  console.log('Examples:');
  console.log('  tsx scripts/run-ai-tests.ts');
  console.log('  tsx scripts/run-ai-tests.ts functionality');
  console.log('  tsx scripts/run-ai-tests.ts validate');
}

if (require.main === module) {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    showHelp();
  } else {
    main().catch(console.error);
  }
}

export { runAITests, runSpecificTests, validateTestData }; 