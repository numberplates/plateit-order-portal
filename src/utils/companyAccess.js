/**
 * Build a company route predicate; an omitted or blank setting is unrestricted.
 */
export function createCompanyAllowlist(value = '') {
  if (!value.trim()) return () => true

  const normalise = id => {
    const text = String(id ?? '').trim()
    if (!/^\d+$/.test(text)) return null
    const canonical = text.replace(/^0+/, '')
    return canonical || null
  }
  // A non-empty but invalid setting denies all companies instead of allowing all.
  const allowed = new Set(value.split(',').map(normalise).filter(Boolean))
  return id => {
    const canonical = normalise(id)
    return canonical !== null && allowed.has(canonical)
  }
}
