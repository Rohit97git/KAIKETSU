// Every successful response has the same shape:
// { success: true, message?, data, meta? }
export const sendSuccess = (res, { status = 200, message, data = null, meta } = {}) => {
  const body = { success: true };
  if (message) body.message = message;
  body.data = data;
  if (meta) body.meta = meta;
  return res.status(status).json(body);
};

export const sendCreated = (res, options) => sendSuccess(res, { ...options, status: 201 });
