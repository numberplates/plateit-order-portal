<template>
  <section class="order-documents portal-card">
    <div class="card-header card-header-split">
      <div>
        <h2 class="section-title">Documents</h2>
      </div>

      <div class="status-group">
        <div
          v-if="refreshing"
          class="loading-spinner loading-spinner-small"
        ></div>
      </div>
    </div>

    <div class="card-body">
      <AppAlert
        :color="documentNotice.color"
        class="documents-complete-notice"
        :description="documentNotice.description"
      />
      <ul v-if="tableRows.length" class="document-cards" aria-label="Required documents">
        <li v-for="row in tableRows" :key="row.id" class="document-card"
          :class="{ 'needs-action': row.isMissing || row.status === 'rejected' }">
          <div class="document-card-heading">
            <h3 class="document-type section-title">{{ formatDocumentType(row.resource.type) }}</h3>
            <span class="document-status status-badge" :class="getStatusBadge(row.status).className">
              {{ row.isMissing || row.status === 'rejected' ? 'Action needed' : getStatusBadge(row.status).label }}
            </span>
          </div>
          <dl class="document-card-details">
            <div v-if="row.resource.type === 'id'" class="document-customer-name">
              <dt>Name</dt><dd>{{ customerName || '—' }}</dd>
            </div>
            <div v-if="row.resource.type === 'entitlement' && getDocumentRegistration(row.resource)" class="document-registration">
              <dt>Registration</dt><dd>{{ getDocumentRegistration(row.resource) }}</dd>
            </div>
            <div v-if="row.resource.subtype" class="document-subtype">
              <dt>Document</dt><dd>{{ getDocumentSubtype(row.resource) }}</dd>
            </div>
            <div v-if="row.resource.document_reference" class="document-reference">
              <dt>Reference</dt><dd>{{ row.resource.document_reference }}</dd>
            </div>
          </dl>
          <p v-if="row.isMissing" class="supporting-text">Please upload this document.</p>
          <template v-else-if="row.status === 'rejected'">
            <p v-if="row.resource.rejection_reason" class="document-reason rejection-reason">
              REJECTED: {{ formatRejectionReason(row.resource.rejection_reason) }}
            </p>
          </template>
          <div v-if="row.isMissing || row.status === 'rejected'" class="document-action">
            <button type="button" class="portal-button portal-button-primary" :disabled="refreshing" @click="openUpload(row.resource)">
              <ButtonIcon name="upload" />
              {{ row.isMissing ? 'Upload Document' : 'Replace Document' }}
              <span class="sr-only"> — {{ formatDocumentType(row.resource.type) }} {{ getDocumentRegistration(row.resource) ?? '' }}</span>
            </button>
          </div>
        </li>
      </ul>
      <div v-else class="muted">
        No documents.
      </div>
    </div>
  </section>

  <DocumentUploadModal
    :open="isUploadOpen"
    :order-id="order.id"
    :requirement="uploadRequirement"
    :document="replacementDocument"
    @close="isUploadOpen = false"
    @saved="handleSaved"
    @unauthorized="emit('unauthorized')"
  />
</template>

<script setup>
import ButtonIcon from './ButtonIcon.vue'
import AppAlert from './AppAlert.vue'
import { getDocumentNotice } from '../utils/documentNotice'
import { computed, ref } from 'vue'
import DocumentUploadModal from './DocumentUploadModal.vue'
import { useOrderDocuments } from '../composables/useOrderDocuments'
import { snakeCaseToTitleCase } from '../utils/formatters'

const props = defineProps({
  order: {
    type: Object,
    required: true
  },
  refreshing: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits([
  'saved',
  'unauthorized'
])

const isUploadOpen = ref(false)
const uploadResource = ref(null)

const customerName = computed(() => {
  return [props.order.customer?.first_name, props.order.customer?.last_name]
    .filter(Boolean)
    .join(' ')
})

const documents = computed(() => {
  return props.order.documents ?? []
})

const documentRequirements = computed(() => {
  return props.order.documents_missing ?? []
})

const {
  tableRows,
  getStatusBadge,
  formatDocumentType,
  getDocumentSubtype,
  getDocumentRegistration,
  getUploadRequirement,
  getReplacementDocument
} = useOrderDocuments(
  documents,
  documentRequirements
)

const documentNotice = computed(() => getDocumentNotice(tableRows.value, props.order.system_order_document_status?.description))

const badgeClass = computed(() => {
  const classes = {
    1: 'badge-neutral',
    2: 'badge-error',
    3: 'badge-warning',
    4: 'badge-success'
  }

  return classes[
    props.order.system_order_document_status?.id
  ] ?? classes[1]
})

const uploadRequirement = computed(() => {
  return getUploadRequirement(
    uploadResource.value
  )
})

const replacementDocument = computed(() => {
  return getReplacementDocument(
    uploadResource.value
  )
})

/**
 * Opens the upload modal for a missing or rejected document.
 *
 * @param {object} document
 * @returns {void}
 */
function openUpload(document) {
  uploadResource.value = document
  isUploadOpen.value = true
}

/**
 * Handles a successful upload and asks the parent to refresh the order.
 *
 * @param {object} document
 * @returns {void}
 */
function handleSaved(document) {
  isUploadOpen.value = false
  uploadResource.value = null

  emit('saved', document)
}

/**
 * Formats a rejection reason for display.
 *
 * @param {string|null|undefined} reason
 * @returns {string}
 */
function formatRejectionReason(reason) {
  return reason
    ? snakeCaseToTitleCase(reason)
    : '—'
}
</script>
