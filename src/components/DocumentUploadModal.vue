<template>
  <AppModal
    :open="open"
    :title="title"
    :description="description"
    content-class="portal-upload-modal"
    @close="emit('close')"
  >
    <form class="modal-form" @submit.prevent="handleSubmit">
      <div
        v-if="requirement?.registration"
        class="field-context"
      >
        <strong>Registration:</strong>
        {{ requirement.registration }}
      </div>

      <div class="form-field">
        <label class="field-label">File</label>

        <DocumentImageEditor
          ref="imageEditor"
          v-model:file="selectedFile"
        />
      </div>

      <div class="form-field">
        <label
          for="document-subtype"
          class="field-label"
        >
          Document
        </label>

        <select
          id="document-subtype"
          v-model="state.subtype"
          class="portal-input"
          required
        >
          <option :value="null" disabled>Select document type</option>
          <option
            v-for="option in availableSubtypeOptions"
            :key="option.value"
            :value="option.value"
          >
            {{ option.label }}
          </option>
        </select>
      </div>

      <div v-if="customerProvidesReference" class="form-field document-reference-field">
        <label for="document-reference" class="field-label">Document Reference Number</label>
        <input
          id="document-reference"
          v-model="state.documentReference"
          class="portal-input"
          type="text"
          minlength="3"
          maxlength="255"
          required
          :disabled="isSubmitting"
          aria-describedby="document-reference-hint"
        />
        <p id="document-reference-hint" class="supporting-text">
          Enter the unique reference number or ID printed on the document you are uploading.
        </p>
      </div>

      <AppAlert
        v-if="errorMessage"
        color="error"
        :description="errorMessage"
      />

      <div class="form-actions">
        <button
          type="button"
          class="portal-button portal-button-secondary"
          :disabled="isSubmitting"
          @click="emit('close')"
        >
          <ButtonIcon name="close" />
          Cancel
        </button>

        <button
          type="submit"
          class="portal-button portal-button-primary"
          :disabled="isSubmitting"
        >
          <ButtonIcon name="upload" />
          {{ isSubmitting ? 'Uploading…' : 'Upload Document' }}
        </button>
      </div>
    </form>
  </AppModal>
</template>

<script setup>
import AppModal from './AppModal.vue'
import ButtonIcon from './ButtonIcon.vue'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getCompanyConfig } from '../config/companies'
import { getDocumentReference } from '../utils/documentReference'
import AppAlert from './AppAlert.vue'
import DocumentImageEditor from './DocumentImageEditor.vue'
import { apiFetch } from '../utils/apiFetch'
import { uploadFileToStorage } from '../utils/storageUpload'
import { resolveMessage } from '../utils/resolveMessage'
import { useDocumentOptions } from '../composables/useDocumentOptions'
import { useImageProcessor } from '../composables/useImageProcessor'

const props = defineProps({
  open: {
    type: Boolean,
    default: false
  },
  orderId: {
    type: [Number, String],
    required: true
  },
  requirement: {
    type: Object,
    default: null
  },
  document: {
    type: Object,
    default: null
  }
})

const emit = defineEmits([
  'close',
  'saved',
  'unauthorized'
])

const route = useRoute()
const customerProvidesReference = computed(() =>
  getCompanyConfig(Number(route.params.companyId)).customerProvidesDocumentReference === true
)

const imageEditor = ref(null)
const selectedFile = ref(null)
const isSubmitting = ref(false)
const errorMessage = ref(null)

const { getSubtypeOptions } = useDocumentOptions()
const { processImage } = useImageProcessor()

const state = reactive({
  subtype: null,
  documentReference: ''
})

const isReplacement = computed(() => props.document?.status === 'rejected')
const title = computed(() => isReplacement.value ? 'Replace Document' : 'Upload Document')
const description = computed(() => isReplacement.value
  ? 'Upload a replacement file for the rejected document.'
  : 'Upload a document required by this order.')
const availableSubtypeOptions = computed(() => getSubtypeOptions(props.requirement?.type))

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) resetForm()
  }
)

/**
 * Resets the upload form for the current requirement.
 *
 * @returns {void}
 */
function resetForm() {
  state.subtype = isReplacement.value
    ? props.document?.subtype ?? null
    : null

  state.documentReference = isReplacement.value
    ? props.document?.document_reference ?? ''
    : ''
  selectedFile.value = null
  errorMessage.value = null
}

/**
 * Processes, uploads and confirms the selected document image.
 *
 * @returns {Promise<void>}
 */
async function handleSubmit() {
  if (!state.subtype) {
    errorMessage.value = 'Please select a document type.'
    return
  }

  if (!selectedFile.value) {
    errorMessage.value = 'Please select an image.'
    return
  }

  try {
    isSubmitting.value = true
    errorMessage.value = null

    const documentReference = getDocumentReference(state.documentReference, customerProvidesReference.value)
    const canvas = imageEditor.value?.getCanvas() ?? null
    const uploadFile = await processImage(canvas, selectedFile.value)
    const upload = await requestUploadUrl(uploadFile)

    await uploadFileToStorage(
      upload.url,
      upload.headers,
      uploadFile
    )

    const document = await confirmUpload(upload.path, documentReference)

    emit('saved', document)
    emit('close')
  } catch (error) {
    if (error?.status === 401) {
      errorMessage.value = ''
        + 'Access to this page has expired. '
        + 'Please refresh the page, re-enter your order details and try again.'

      emit('unauthorized')
      return
    }

    errorMessage.value = resolveMessage(
      error,
      'The document could not be uploaded.'
    )
  } finally {
    isSubmitting.value = false
  }
}

/**
 * Requests a temporary pre-signed upload URL from the API.
 *
 * @param {File} file
 * @returns {Promise<object>}
 */
async function requestUploadUrl(file) {
  const body = {
    type: props.requirement.type,
    subtype: state.subtype,
    mime_type: file.type,
    size: file.size
  }

  if (props.requirement.registration) {
    body.registration = props.requirement.registration
  }

  return apiFetch(
    `/v3/orders/${props.orderId}/documents/upload`,
    {
      method: 'POST',
      body
    }
  )
}

/**
 * Confirms that the temporary upload completed successfully.
 *
 * @param {string} path
 * @param {string|undefined} documentReference
 * @returns {Promise<object>}
 */
async function confirmUpload(path, documentReference) {
  const body = {
    type: props.requirement.type,
    subtype: state.subtype,
    path
  }

  if (props.requirement.registration) {
    body.registration = props.requirement.registration
  }

  if (documentReference !== undefined) {
    body.document_reference = documentReference
  }

  return apiFetch(
    `/v3/orders/${props.orderId}/documents`,
    {
      method: 'POST',
      body
    }
  )
}
</script>
