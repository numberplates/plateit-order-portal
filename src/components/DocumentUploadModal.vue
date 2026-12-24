<template>
  <AppModal
    :open="open"
    :title="title"
    :description="description"
    content-class="portal-upload-modal"
    @close="closeModal"
  >
    <form class="upload-flow" @submit.prevent="handleStepSubmit">
      <ol class="upload-steps" aria-label="Document upload progress">
        <li class="upload-step" :class="{ 'is-current': step === 'details', 'is-complete': step !== 'details' }"
          :aria-current="step === 'details' ? 'step' : undefined">
          <span class="upload-step-number" aria-hidden="true">1</span>
          <span>Document Details<span v-if="step !== 'details'" class="sr-only"> — completed</span></span>
        </li>
        <li class="upload-step" :class="{ 'is-current': step !== 'details' }"
          :aria-current="step !== 'details' ? 'step' : undefined">
          <span class="upload-step-number" aria-hidden="true">2</span>
          <span>Photo & Upload</span>
        </li>
      </ol>
      <div ref="stepContent" class="upload-flow-content" tabindex="-1">
        <h3 class="section-title" tabindex="-1" ref="stepHeading">{{ stepTitle }}</h3>
        <p v-if="requirement?.registration" class="field-context">
          <strong>Registration:</strong> {{ requirement.registration }}
        </p>

        <template v-if="step === 'details'">
          <div class="form-field">
            <label for="document-subtype" class="field-label">Document Type</label>
            <select id="document-subtype" v-model="state.subtype" class="portal-input" required>
              <option :value="null" disabled>Select document type</option>
              <option v-for="option in availableSubtypeOptions" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
          </div>
          <div v-if="customerProvidesReference" class="form-field document-reference-field">
            <label for="document-reference" class="field-label">Document Reference Number</label>
            <input id="document-reference" v-model="state.documentReference" class="portal-input"
              type="text" minlength="3" maxlength="255" required aria-describedby="document-reference-hint" />
            <p id="document-reference-hint" class="supporting-text">
              Enter the unique reference number or ID printed on the document you are providing.
            </p>
          </div>
        </template>

        <template v-else-if="step === 'photo'">
          <p class="supporting-text">Make sure the whole document is visible and the text is readable.</p>
          <label v-if="!selectedFile" class="document-dropzone">
            <span class="dropzone-title">Choose or take a document photo</span>
            <span class="supporting-text">You can also select a PDF.</span>
            <input class="sr-only" type="file" accept="image/*,.pdf" @change="chooseFile" />
          </label>
          <template v-else>
            <img v-if="isImage" :src="photoUrl" class="upload-photo-preview" alt="Selected document photo" />
            <p class="file-name">{{ selectedFile.name }}</p>
            <div class="form-actions">
              <button type="button" class="portal-button portal-button-secondary" :disabled="isSubmitting" @click="clearPhoto">Change Photo</button>
              <button v-if="isImage" type="button" class="portal-button portal-button-secondary" :disabled="isSubmitting" @click="step = 'edit'">Adjust Photo</button>
            </div>
          </template>
        </template>

        <DocumentImageEditor v-else ref="imageEditor" v-model:file="selectedFile" />
        <AppAlert v-if="errorMessage" color="error" :description="errorMessage" role="alert" />
      </div>

      <div class="form-actions upload-flow-actions">
        <button type="button" class="portal-button portal-button-secondary" :disabled="isSubmitting || isProcessing" @click="goBack">
          {{ step === 'details' ? 'Cancel' : 'Back' }}
        </button>
        <button type="submit" class="portal-button portal-button-primary"
          :disabled="isSubmitting || isProcessing || (step !== 'details' && !selectedFile)">
          <ButtonIcon v-if="step === 'photo'" name="upload" />
          {{ isSubmitting ? 'Uploading…' : isProcessing ? 'Preparing…' : step === 'details' ? 'Continue' : step === 'edit' ? 'Done' : 'Upload Document' }}
        </button>
      </div>
    </form>
  </AppModal>
</template>

<script setup>
import AppModal from './AppModal.vue'
import ButtonIcon from './ButtonIcon.vue'
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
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

const step = ref('details')
const stepContent = ref(null)
const stepHeading = ref(null)
const isProcessing = ref(false)
const photoUrl = ref(null)
const isImage = computed(() => selectedFile.value?.type?.startsWith('image/'))
const stepTitle = computed(() => ({ details: 'Document Details', photo: 'Choose and check your photo', edit: 'Adjust your photo (optional)' })[step.value])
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
  step.value = 'details'
  state.subtype = isReplacement.value
    ? props.document?.subtype ?? null
    : null

  state.documentReference = isReplacement.value
    ? props.document?.document_reference ?? ''
    : ''
  selectedFile.value = null
  errorMessage.value = null
}

watch(selectedFile, (file) => {
  if (photoUrl.value) URL.revokeObjectURL(photoUrl.value)
  photoUrl.value = file?.type?.startsWith('image/') ? URL.createObjectURL(file) : null
})

onBeforeUnmount(() => {
  if (photoUrl.value) URL.revokeObjectURL(photoUrl.value)
})

watch(step, async () => {
  errorMessage.value = null
  await nextTick()
  if (stepContent.value) stepContent.value.scrollTop = 0
  stepHeading.value?.focus({ preventScroll: true })
})

function closeModal() {
  if (!isSubmitting.value && !isProcessing.value) emit('close')
}

function clearPhoto() {
  selectedFile.value = null
  errorMessage.value = null
}

function chooseFile(event) {
  selectedFile.value = event.target.files?.[0] ?? null
  errorMessage.value = null
}

function goBack() {
  if (step.value === 'details') closeModal()
  else step.value = step.value === 'edit' ? 'photo' : 'details'
}

async function handleStepSubmit() {
  if (isSubmitting.value || isProcessing.value) return
  if (step.value === 'details') {
    try {
      if (!state.subtype) throw new Error('Please select a document type.')
      getDocumentReference(state.documentReference, customerProvidesReference.value)
      step.value = 'photo'
    } catch (error) {
      errorMessage.value = error.message
    }
    return
  }
  if (step.value === 'edit') {
    try {
      isProcessing.value = true
      errorMessage.value = null
      const canvas = imageEditor.value?.getCanvas()
      if (!canvas) throw new Error('Please wait for the photo to load before finishing.')
      selectedFile.value = await processImage(canvas, selectedFile.value)
      step.value = 'photo'
    } catch (error) {
      errorMessage.value = resolveMessage(error, 'The photo could not be prepared.')
    } finally {
      isProcessing.value = false
    }
    return
  }
  await handleSubmit()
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
    const uploadFile = await processImage(null, selectedFile.value)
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
