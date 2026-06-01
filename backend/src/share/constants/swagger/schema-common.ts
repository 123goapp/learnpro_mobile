export const exampleErrorAuthorize = {
  type: 'object',
  properties: {
    statusCode: { type: 'number', example: 401 },
    message: {
      type: 'string',
      example: 'Authorize empty | Token expired | Token invalid',
    },
  },
};

export const exampleError400 = {
  type: 'object',
  properties: {
    statusCode: { type: 'number', example: 400 },
    message: { type: 'string', example: 'message' },
  },
};

export const exampleError422 = {
  type: 'object',
  properties: {
    statusCode: { type: 'number', example: 422 },
    message: { type: 'string', example: 'message' },
  },
};

export const exampleSuccess200 = {
  type: 'object',
  properties: {
    data: { type: 'object' },
    statusCode: { type: 'number', example: 200 },
    message: { type: 'string', example: 'Success!' },
  },
};
export const exampleError500 = {
  type: 'object',
  properties: {
    statusCode: { type: 'number', example: 500 },
    message: { type: 'string', example: 'Internal server error' },
  },
};

export const exampleError403 = {
  type: 'object',
  properties: {
    statusCode: { type: 'number', example: 403 },
    message: { type: 'string', example: 'Forbidden' },
  },
};

export const exampleError404 = {
  type: 'object',
  properties: {
    statusCode: { type: 'number', example: 404 },
    message: { type: 'string', example: 'Not Found' },
  },
};
export const exampleError405 = {
  type: 'object',
  properties: {
    statusCode: { type: 'number', example: 404 },
    message: { type: 'string', example: 'Method Not Allowed' },
  },
};

export const exampleListCategory = {
  type: 'object',
  properties: {
    data: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', example: '123' },
          name: { type: 'string', example: 'cate01' },
          status: { type: 'number', example: 0 },
        },
      },
    },
    total: { type: 'number', example: 20 },
  },
};
