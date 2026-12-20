import { Channel } from 'amqplib';
import { ChatbotAskMessage, EXCHANGES, ROUTING_KEYS } from '@ai-workers/shared/types/messages';
import { publishMessage } from '@ai-workers/shared/config/rabbitmq';
import { createGroqService } from '../services/groq.service';
import { createSupabaseService } from '../services/supabase.service';
import { buildRagSynthesisSystemPrompt, buildRagSystemPrompt, formatConversationHistory, IELTS_TOOLS } from '../prompts/rag.prompt';

const TOOL_ROUTER_MODEL = process.env.GROQ_TOOL_ROUTER_MODEL || 'openai/gpt-oss-120b';
const CHAT_RESPONSE_MODEL = process.env.GROQ_CHAT_RESPONSE_MODEL || 'openai/gpt-oss-120b';

interface ToolCall {
  id?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
}

function parseToolCall(toolCall: ToolCall): { functionName: string; query: string } {
  const functionName = toolCall.function?.name || '';
  const rawArguments = toolCall.function?.arguments;

  if (!rawArguments) {
    return { functionName, query: '' };
  }

  try {
    const parsedArguments = JSON.parse(rawArguments);
    return {
      functionName,
      query: typeof parsedArguments?.query === 'string' ? parsedArguments.query : '',
    };
  } catch (error) {
    console.error(`Failed to parse tool arguments for ${functionName || 'unknown tool'}:`, rawArguments);
    return { functionName, query: '' };
  }
}

export async function processChatbotAsk(
  msg: ChatbotAskMessage,
  channel: Channel,
): Promise<void> {
  const groq = createGroqService();
  const supabase = createSupabaseService();

  try {
    // Step 1: Get system prompt with tools
    const systemPrompt = buildRagSystemPrompt();

    // Step 2: Build messages array
    const messages: Array<{
      role: 'system' | 'user' | 'assistant' | 'tool';
      content?: string | null;
      name?: string;
      tool_call_id?: string;
      tool_calls?: any[];
    }> = [
      systemPrompt as any
    ];

    // Add conversation history
    const historyText = formatConversationHistory(msg.conversationHistory);
    if (historyText) {
      messages.push({ role: 'user', content: historyText });
    }

    // Add current message
    messages.push({ role: 'user', content: msg.message });

    // Step 3: First LLM call - detect which skills needed
    const initialResponse = await groq.chatcompletion(
      messages,
      TOOL_ROUTER_MODEL,
      IELTS_TOOLS,
      'auto'
    );

    // Step 4: Check if LLM called any tools
    const toolCalls = initialResponse.choices[0]?.message?.tool_calls || [];

    if (toolCalls.length === 0) {
      // No tool calls - return direct response
      const reply = initialResponse.choices[0]?.message?.content || '';
      await publishReply(channel, msg.sessionId, msg.userId, reply);
      return;
    }

    // Step 5: Execute tool calls in parallel
    console.log(`🔧 Processing ${toolCalls.length} tool calls...`);

    const toolResults = await Promise.all(
      toolCalls.map(async (toolCall: ToolCall) => {
        const { functionName, query } = parseToolCall(toolCall);

        console.log(`  Calling ${functionName} with query: "${query}"`);

        try {
          let results: any[] = [];

          switch (functionName) {
            case 'search_reading':
              results = await supabase.searchReading(query);
              break;
            case 'search_listening':
              results = await supabase.searchListening(query);
              break;
            case 'search_speaking':
              results = await supabase.searchSpeaking(query);
              break;
            case 'search_writing':
              results = await supabase.searchWriting(query);
              break;
            default:
              console.error(`Unknown function: ${functionName}`);
          }

          console.log(`  ${functionName}: ${results.length} results`);

          return {
            tool_call_id: toolCall.id || `call_${functionName}`,
            role: 'tool' as const,
            name: functionName,
            content: formatToolResults(results)
          };
        } catch (error: any) {
          console.error(`  ${functionName} error:`, error.message);
          return {
            tool_call_id: toolCall.id || `call_${functionName}`,
            role: 'tool' as const,
            name: functionName,
            content: `Error: ${error.message}`
          };
        }
      })
    );

    // Step 6: Build clean synthesis messages (no tool definitions/tool_calls) to avoid Groq tool_use_failed
    const retrievedContext = toolResults
      .map((item) => item.content)
      .filter((text) => Boolean(text && text.trim()))
      .join('\n\n---\n\n');

    const finalMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      buildRagSynthesisSystemPrompt(),
    ];
    if (historyText) {
      finalMessages.push({ role: 'user', content: `Conversation history:\n${historyText}` });
    }
    finalMessages.push({
      role: 'user',
      content: `Retrieved IELTS knowledge:\n${retrievedContext || 'No matching documents found.'}\n\nUser question:\n${msg.message}`,
    });

    // Step 7: Second LLM call - generate final answer from retrieved context
    const finalResponse = await groq.chatcompletion(
      finalMessages,
      CHAT_RESPONSE_MODEL
    );

    const reply = finalResponse.choices[0]?.message?.content || '';

    // Step 8: Publish reply
    await publishReply(channel, msg.sessionId, msg.userId, reply);

    console.log(`✅ Chatbot reply published for session: ${msg.sessionId}`);

  } catch (error: any) {
    console.error('Chatbot processing error:', error);
    await publishReply(
      channel,
      msg.sessionId,
      msg.userId,
      'I apologize, but I encountered an error processing your message. Please try again.',
      error.message
    );
    throw error;
  }
}

function formatToolResults(results: any[]): string {
  if (results.length === 0) {
    return 'No relevant content found for this query.';
  }

  return results.map((r, i) => {
    const content = r.content || r.document || '';
    const source = r.metadata?.source || r.metadata?.file || 'unknown';
    return `[${i + 1}] Source: ${source}\n${content}`;
  }).join('\n\n');
}

async function publishReply(
  channel: Channel,
  sessionId: string,
  userId: string,
  reply: string,
  error?: string
): Promise<void> {
  await publishMessage(channel, EXCHANGES.CHATBOT, ROUTING_KEYS.REPLY, {
    sessionId,
    userId,
    reply,
    ...(error && { error })
  });
}
