// Debug script to test OpenAI function calling
// Using built-in fetch (Node.js 18+)
require('dotenv').config();

async function testOpenAIFunctionCalling() {
  const apiKey = process.env.NEXT_PUBLIC_OPENAI_API_KEY;
  
  if (!apiKey) {
    console.error('❌ OpenAI API key not found');
    return;
  }

  console.log('🔍 Testing OpenAI Function Calling...\n');

  const tools = [
    {
      type: 'function',
      function: {
        name: 'list_payees',
        description: 'List payees with optional search',
        parameters: {
          type: 'object',
          properties: {
            searchTerm: {
              type: 'string',
              description: 'Search term to filter payees'
            }
          },
          required: []
        }
      }
    }
  ];

  const systemPrompt = `You are an AI assistant for managing payees.

IMPORTANT: You MUST use the available functions to perform operations. Do not just provide text responses for operations.

Available functions:
- list_payees: Use this to search or list payees (use searchTerm parameter for filtering)

When users ask to search, list, or find payees, ALWAYS use the list_payees function with appropriate searchTerm.

Examples:
- "Search payees with name Adobe" → Use list_payees with searchTerm: "Adobe"
- "Show me all payees" → Use list_payees with no searchTerm

ALWAYS use functions for operations, not just text responses.`;

  const requestBody = {
    model: 'gpt-4',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: 'Search payees with name Adobe' }
    ],
    tools: tools,
    tool_choice: 'auto',
    temperature: 0.7,
    max_tokens: 1000
  };

  console.log('📤 Request Body:');
  console.log(JSON.stringify(requestBody, null, 2));
  console.log('\n');

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error('❌ OpenAI API Error:', errorData);
      return;
    }

    const data = await response.json();
    console.log('📥 OpenAI Response:');
    console.log(JSON.stringify(data, null, 2));
    console.log('\n');

    const assistantMessage = data.choices[0]?.message;
    
    if (assistantMessage.function_call) {
      console.log('✅ Function Call Detected!');
      console.log('Function Name:', assistantMessage.function_call.name);
      console.log('Function Arguments:', assistantMessage.function_call.arguments);
    } else {
      console.log('❌ No Function Call - Only Text Response');
      console.log('Content:', assistantMessage.content);
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

testOpenAIFunctionCalling().catch(console.error); 