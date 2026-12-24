/** Summarises document actions, giving rejected uploads the highest priority. */
function getFallbackNotice(rows) {
  if (rows.some((row) => row.status === 'rejected')) {
    return { color: 'error', description: 'One or more documents have been rejected. Please upload replacements.' }
  }
  if (rows.some((row) => row.isMissing || row.status === 'missing')) {
    return { color: 'warning', description: 'One or more documents still need uploading.' }
  }
  if (!rows.length) {
    return { color: 'neutral', description: 'No supporting documents are required for this order.' }
  }
  if (rows.every((row) => row.status === 'approved')) {
    return { color: 'success', description: 'All required documents have been approved. No further action is needed.' }
  }
  if (rows.every((row) => ['pending', 'approved'].includes(row.status))) {
    return { color: 'success', description: 'All required documents have been submitted. Please keep an eye on your emails while we review them.' }
  }
  return { color: 'neutral', description: 'Please check the status of your documents below.' }
}

/** Uses the API wording, with an email reminder only when awaiting review. */
export function getDocumentNotice(rows, apiDescription) {
  const notice = getFallbackNotice(rows)
  if (typeof apiDescription !== 'string' || !apiDescription.trim()) return notice

  const awaitingReview = rows.some((row) => row.status === 'pending')
    && rows.every((row) => !row.isMissing && ['pending', 'approved'].includes(row.status))

  return {
    color: notice.color,
    description: awaitingReview
      ? `${apiDescription.trim()} Please keep an eye on your emails for updates or any further requests.`
      : apiDescription
  }
}
