/* Shared lecturer-style contract: description + quantity, Pending -> Completed. */
class InputError extends Error {
  constructor(field, message) { super(message); this.details = [{ field, message }]; }
}
function exactObject(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new InputError('body', 'Use a JSON object.');
  for (const key of Object.keys(body))
    if (!allowed.includes(key)) throw new InputError(key, 'Field is not allowed.');
}
function validateCreate(body) {
  exactObject(body, ['description', 'quantity']);
  if (typeof body.description !== 'string')
    throw new InputError('description', 'Description must be text.');
  const description = body.description.trim();
  if (!description || [...description].length > 200)
    throw new InputError('description', 'Use 1–200 characters.');
  if (typeof body.quantity !== 'number' || !Number.isSafeInteger(body.quantity) ||
      body.quantity < 1 || body.quantity > 2147483647)
    throw new InputError('quantity', 'Use a positive whole number.');
  return { description, quantity: body.quantity };
}
// Share the ID check between completion and permanent deletion.
function validateRequestId(id) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
    throw new InputError('id', 'Use a valid UUID.');
  return id.toLowerCase();
}
function validateCompletion(body, id) {
  exactObject(body, ['status']);
  if (body.status !== 'Completed') throw new InputError('status', 'Use Completed.');
  return validateRequestId(id);
}
module.exports = { InputError, validateCreate, validateCompletion, validateRequestId };
