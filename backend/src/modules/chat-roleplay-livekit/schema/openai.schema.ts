export const structGPTCheckImprove = {
  type: 'json_schema',
  json_schema: {
    name: 'CheckImprove',
    isImprove: {
      type: 'boolean',
    },
    require: ['isImprove'],
  },
};

// export const structGPTBlock = {
//   type: 'json_schema',
//   json_schema: {
//     name: 'BlockContent',
//     schema: {
//       type: 'object',
//       properties: {
//         content: { type: 'string' },
//       },
//       required: ['content'],
//     },
//   },
// };
