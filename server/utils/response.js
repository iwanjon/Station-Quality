/** Sends the standard failure body: `{ success: false, message, ...extra }`. */
export const sendFailure = (res, status, message, extra = {}) =>
  res.status(status).json({ success: false, message, ...extra });
