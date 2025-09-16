# AI Assistant Test Suite

This directory contains comprehensive tests for the AI Assistant functionality, ensuring that all features work correctly and no regressions are introduced when making changes to the AI system.

## Test Structure

### Core Test Files

- **`ai-assistant.test.ts`** - Main functionality tests for AI operations
- **`components/AISidePanel.test.tsx`** - UI component tests
- **`api/ai-chat.test.ts`** - API endpoint tests
- **`helpers/ai-test-helpers.ts`** - Shared test utilities and mocks

### Test Categories

#### 1. Category Operations
- Search categories by name
- List categories by type
- Create new categories
- Update category names and types
- Download categories
- Handle validation errors

#### 2. Payee Operations
- Search payees by name or prefix
- Create new payees (single and batch)
- Update payee information
- Download payees
- Handle validation errors

#### 3. Error Handling
- Validation errors (duplicate names, missing fields)
- API errors and network failures
- User-friendly error messages

#### 4. UI Integration
- Search result highlighting
- Download functionality
- UI refresh instructions
- Context management

#### 5. Multi-turn Conversations
- Clarification requests
- Follow-up interactions
- Context preservation

## Running Tests

### Prerequisites

Install testing dependencies:
```bash
npm install --save-dev jest @types/jest ts-jest jest-environment-jsdom @testing-library/react @testing-library/jest-dom
```

### Test Commands

```bash
# Run all AI tests
npm run test:ai

# Run specific test categories
npm run test:ai:functionality    # Core AI functionality
npm run test:ai:component        # UI component tests
npm run test:ai:api              # API endpoint tests
npm run test:ai:coverage         # Tests with coverage report
npm run test:ai:validate         # Validate test data

# Run all tests with Jest
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage
npm run test:coverage
```

### Manual Test Runner

```bash
# Run the test runner script directly
tsx scripts/run-ai-tests.ts
tsx scripts/run-ai-tests.ts functionality
tsx scripts/run-ai-tests.ts validate
```

## Test Data

The tests are based on the examples in `current_functionality.json`, which includes:

- **12 test cases** covering various AI operations
- **Multi-turn conversations** with follow-up interactions
- **Real-world scenarios** like category creation with type clarification
- **Error handling** examples

### Example Test Cases

```json
{
  "user": "Search category Hosting for me please",
  "ai": "Found 1 category matching \"Hosting\": \"Hosting\" (Expense)"
},
{
  "user": "Add three new categories: Marketing, Hosting, Subscriptions",
  "ai": "I'd be happy to help you add \"Marketing, Hosting, Subscriptions\"! However, I need to clarify: do you want to add these as payees or as categories?",
  "followUp": [
    {
      "user": "as new category",
      "ai": "To create the category, I need to know what type of account it should be. Options: Asset, Liability, Equity, Revenue, COGS, Expense, Bank Account, or Credit Card."
    }
  ]
}
```

## Mock Data

The tests use comprehensive mock data that mirrors real application data:

### Mock Payees
- Adobe, ADP, Want, Pala, Paka, Paja
- Includes creation and update timestamps
- Supports CRUD operations

### Mock Categories
- 18 categories across different types (Asset, Expense, COGS, Equity)
- Includes parent-child relationships
- Supports type changes and updates

## Test Coverage

The test suite covers:

- ✅ **AI Handler** - Core processing logic
- ✅ **Chat Service** - OpenAI integration
- ✅ **Category Executor** - Category operations
- ✅ **Payee Executor** - Payee operations
- ✅ **AISidePanel** - UI component
- ✅ **API Routes** - HTTP endpoints
- ✅ **Error Handling** - Validation and API errors
- ✅ **UI Integration** - Search, download, highlighting
- ✅ **Context Management** - Multi-turn conversations

## Adding New Tests

### 1. Add to Test Data

Update `current_functionality.json` with new test cases:

```json
{
  "user": "Your test query",
  "ai": "Expected AI response"
}
```

### 2. Add Test Case

Add corresponding test in `ai-assistant.test.ts`:

```typescript
test('should handle new functionality', async () => {
  const userMessage = 'Your test query';
  
  mockOpenAIResponse('Expected AI response');
  
  const response = await aiHandler.processUserMessage(userMessage);
  
  expectSuccessResponse(response, 'Expected AI response');
});
```

### 3. Update Component Tests

If the functionality affects the UI, add tests to `AISidePanel.test.tsx`:

```typescript
test('should handle new UI interaction', async () => {
  // Test UI behavior
});
```

### 4. Update API Tests

If the functionality affects API responses, add tests to `ai-chat.test.ts`:

```typescript
test('should handle new API response', async () => {
  // Test API behavior
});
```

## Continuous Integration

The test suite is designed to run in CI/CD pipelines:

```yaml
# Example GitHub Actions workflow
- name: Run AI Tests
  run: |
    npm install
    npm run test:ai:coverage
```

## Troubleshooting

### Common Issues

1. **Jest not found**: Install Jest dependencies
2. **TypeScript errors**: Check tsconfig.json includes test files
3. **Mock failures**: Verify mock implementations match real interfaces
4. **API errors**: Check environment variables and network connectivity

### Debug Mode

Run tests with verbose output:
```bash
npm run test:ai -- --verbose
```

### Coverage Reports

Generate detailed coverage reports:
```bash
npm run test:ai:coverage
```

The coverage report will show:
- Line coverage
- Branch coverage
- Function coverage
- Statement coverage

## Best Practices

1. **Test Real Scenarios**: Use realistic user queries and expected responses
2. **Mock External Dependencies**: Don't rely on external APIs in tests
3. **Test Error Cases**: Include validation and error handling tests
4. **Maintain Test Data**: Keep mock data up to date with real data structures
5. **Document Changes**: Update this README when adding new test categories

## Contributing

When contributing to the AI Assistant:

1. **Write Tests First**: Add tests for new functionality
2. **Update Existing Tests**: Modify tests when changing behavior
3. **Run Full Suite**: Ensure all tests pass before submitting
4. **Update Documentation**: Keep this README current

This test suite ensures the AI Assistant remains reliable and functional as the codebase evolves. 