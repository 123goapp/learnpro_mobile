export const structGeminiImprove = {
  responseMimeType: 'application/json',
  responseSchema: {
    type: 'object',
    properties: {
      improved_sentence: {
        type: 'string',
        description: 'better version',
      },
      explanation: {
        type: 'string',
        description: 'explain why the improvement is better in about 20 words',
      },
    },
  },
} as const;

// {
//      "improved_sentence": "<better version>",
//      "explanation": "<explain why the improvement is better in about 20 words>"
//      }
