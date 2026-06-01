declare module 'openai/index.js' {
  export interface OpenAIClientOptions {
    apiKey?: string;
  }

  export interface ChatCompletionMessage {
    role: string;
    content: string;
  }

  export interface ChatCompletionRequest {
    model: string;
    messages: ChatCompletionMessage[];
    response_format?: unknown;
    temperature?: number;
    max_completion_tokens?: number;
  }

  export interface ChatCompletionChoice {
    message: {
      content: string;
    };
  }

  export interface ChatCompletionResponse {
    choices: ChatCompletionChoice[];
  }

  export default class OpenAI {
    constructor(options?: OpenAIClientOptions);
    chat: {
      completions: {
        create(request: ChatCompletionRequest): Promise<ChatCompletionResponse>;
      };
    };
  }
}
