/** References are omitted for staff-managed companies, otherwise required from customers. */
export function getDocumentReference(value, customerProvidesReference) {
  if (!customerProvidesReference) return undefined

  const reference = typeof value === 'string' ? value.trim() : ''
  const length = Array.from(reference).length
  if (length < 3 || length > 255) {
    throw new Error('Please enter the reference number shown on your document (3–255 characters).')
  }
  return reference
}
