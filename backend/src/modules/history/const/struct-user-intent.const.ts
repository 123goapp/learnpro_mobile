export const structUserIntent = {
  type: 'json_schema',
  json_schema: {
    name: 'UserIntent',
    schema: {
      type: 'object',
      properties: {
        intent: {
          type: 'string',
          enum: ['attempt', 'off_topic', 'revisit', 'skip_req', 'clarify', 'null'],
        },
        quality: {
          type: ['string', 'null'],
          enum: ['correct', 'incorrect', 'null'],
        },
        word: {
          type: ['string', 'null'],
        },
        targetStepType: {
          type: ['string', 'null'],
          enum: ['vocabulary', 'blank', 'grammar', 'conversation', 'null'],
        },
      },
      required: ['intent', 'quality', 'word', 'targetStepType'],
      additionalProperties: false,
    },
    strict: true,
  },
} as const;
