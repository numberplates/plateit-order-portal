import { getDocumentNotice } from '../src/utils/documentNotice.js'
import { getDocumentReference } from '../src/utils/documentReference.js'
import { createCompanyAllowlist } from '../src/utils/companyAccess.js'
import { createRouter, createMemoryHistory } from 'vue-router'
import { getLoginDetails } from '../src/utils/loginDetails.js'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

async function loadUtility(name, env = {}, response = new Response(null, { status: 204 })) {
  const requests = []
  const context = vm.createContext({
    URL, FormData,
    window: { location: { origin: 'https://portal.example.com' } },
    fetch: async (url, options) => {
      requests.push({ url: String(url), ...options })
      return response
    }
  })
  const module = new vm.SourceTextModule(
    await readFile(new URL(`../src/utils/${name}.js`, import.meta.url), 'utf8'),
    { context, initializeImportMeta(meta) { meta.env = env } }
  )
  await module.link(() => new vm.SyntheticModule(['scopedAuth'], function () {
    this.setExport('scopedAuth', { token: { value: 'scoped-token' } })
  }, { context }))
  await module.evaluate()
  return { ...module.namespace, requests }
}

for (const [base, expected] of [
  [undefined, 'https://api.plateit.co.uk/v3/orders/123'],
  ['https://api.plateit.co.uk', 'https://api.plateit.co.uk/v3/orders/123'],
  ['/api', 'https://portal.example.com/api/v3/orders/123'],
  ['/api/', 'https://portal.example.com/api/v3/orders/123'],
  ['https://proxy.example.com/plateit', 'https://proxy.example.com/plateit/v3/orders/123']
]) {
  const { apiFetch, requests } = await loadUtility('apiFetch', { VITE_API_URL: base },
    new Response('{"id":123}', { headers: { 'content-type': 'application/json' } }))
  assert.equal((await apiFetch('/v3/orders/123', { query: { with: ['documents'] } })).id, 123)
  const url = new URL(requests[0].url)
  assert.equal(url.origin + url.pathname, expected)
  assert.equal(url.searchParams.get('with[0]'), 'documents')
  assert.equal(requests[0].headers.Authorization, 'Bearer scoped-token')
}

const file = new File(['document image bytes'], 'document.jpg', { type: 'image/jpeg' })
const signedUrl = 'https://storage.example.com/image?signature=abc%2Fdef&expires=123'
const storageHeaders = { 'Content-Type': 'image/jpeg', 'x-amz-meta-test': 'signed value' }
{
  const { uploadFileToStorage, requests } = await loadUtility('storageUpload')
  await uploadFileToStorage(signedUrl, storageHeaders, file)
  assert.equal(requests[0].url, signedUrl)
  assert.equal(requests[0].method, 'PUT')
  assert.equal(requests[0].body, file)
  assert.equal(requests[0].headers, storageHeaders)
  assert.equal(requests[0].headers.Authorization, undefined)
}
for (const proxy of ['/uploads', 'https://proxy.example.com/uploads']) {
  const { uploadFileToStorage, requests } = await loadUtility('storageUpload', { VITE_UPLOAD_PROXY_URL: proxy })
  await uploadFileToStorage(signedUrl, storageHeaders, file)
  const request = requests[0]
  assert.equal(request.url, new URL(proxy, 'https://portal.example.com').href)
  assert.equal(request.method, 'POST')
  assert.equal(request.headers.Authorization, 'Bearer scoped-token')
  assert.equal(request.headers['Content-Type'], undefined)
  assert.deepEqual(JSON.parse(request.body.get('upload')), { url: signedUrl, headers: storageHeaders })
  assert.equal(await request.body.get('file').text(), await file.text())
  assert.equal(request.body.get('file').name, 'document.jpg')
}
for (const [status, body, expectedMessage] of [
  [401, '{"message":"Session expired."}', 'Session expired.'],
  [413, 'Request too large', 'The file upload failed with status 413.'],
  [502, '', 'The file upload failed with status 502.']
]) {
  const { uploadFileToStorage } = await loadUtility('storageUpload', { VITE_UPLOAD_PROXY_URL: '/uploads' }, new Response(body, { status }))
  await assert.rejects(uploadFileToStorage(signedUrl, storageHeaders, file), error => error.status === status && error.message === expectedMessage)
}
{
  const { uploadFileToStorage } = await loadUtility('storageUpload', {}, new Response('', { status: 401 }))
  await assert.rejects(uploadFileToStorage(signedUrl, storageHeaders, file), error => error.status === undefined)
}
console.log('API base paths, direct/proxied uploads, token boundaries and proxy errors passed.')

// Login references must survive both numeric-looking and alphanumeric input.
for (const [input, expected] of [[1234, '1234'], ['1234', '1234'], ['WEB-1234', 'WEB-1234'], ['001234', '001234'], ['9007199254740993', '9007199254740993'], ['  WEB-1234  ', 'WEB-1234']]) {
  assert.deepEqual(getLoginDetails(input, ' john@example.com '), { order_id: expected, email: 'john@example.com' })
}
for (const reference of ['', '   ', null, undefined]) assert.equal(getLoginDetails(reference, 'john@example.com'), null)
for (const email of ['', ' ', 'john', 'john@', '@example.com', 'john@example', 'john @example.com', 'john@@example.com']) assert.equal(getLoginDetails('WEB-1234', email), null)
console.log('Login reference preservation and validation checks passed.')

for (const value of [undefined, '', '  ']) {
  const allowed = createCompanyAllowlist(value)
  assert.equal(allowed('1234'), true)
}
const allowed = createCompanyAllowlist('1, 2, 001234, 2, invalid')
for (const id of ['1', 2, '1234', '001234']) assert.equal(allowed(id), true)
for (const id of ['3', '12345', '0', 'abc', undefined]) assert.equal(allowed(id), false)
assert.equal(createCompanyAllowlist('invalid,0')('1'), false)

// Exercise the real route definitions and guard with Vue Router's memory history.
const mainSource = await readFile(new URL('../src/main.js', import.meta.url), 'utf8')
async function makeRouter(allowlist, defaultCompany) {
  let router
  const context = vm.createContext({})
  const module = new vm.SourceTextModule(mainSource, {
    context,
    initializeImportMeta(meta) { meta.env = { VITE_ALLOWED_COMPANY_IDS: allowlist, VITE_COMPANY_ID: defaultCompany } }
  })
  await module.link(specifier => {
    const exports = specifier === 'vue'
      ? { createApp: () => ({ use() { return this }, mount() {} }) }
      : specifier === 'vue-router'
        ? { createWebHistory: createMemoryHistory, createRouter: options => (router = createRouter(options)) }
        : specifier.endsWith('/companyAccess')
          ? { createCompanyAllowlist }
          : specifier.endsWith('.css') ? {} : { default: { name: specifier } }
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
    }, { context })
  })
  await module.evaluate()
  return router
}
for (const [list, company, requested, expected] of [
  [undefined, undefined, '/c1234', 'order-status-login'],
  ['', undefined, '/c1234/status/123', 'order-status-overview'],
  ['1234', undefined, '/c1234', 'order-status-login'],
  ['1234', undefined, '/c1234/status', 'order-status-login'],
  ['1234', undefined, '/c1234/status/123', 'order-status-overview'],
  ['1', undefined, '/c1234', 'home'],
  ['1', undefined, '/c1234/status', 'home'],
  ['1', undefined, '/c1234/status/123', 'home'],
    ['1234', '1234', '/', 'order-status-login'],
  ['1', '1', '/c1234', 'order-status-login'],
  ['1', undefined, '/unavailable', 'not-found']
]) {
  const router = await makeRouter(list, company)
  await router.push(requested)
  assert.equal(router.currentRoute.value.name, expected, JSON.stringify({ list, company, requested }))
  if (expected === 'home') {
    assert.equal(router.currentRoute.value.path, '/')
    assert.equal(router.currentRoute.value.params.companyId, undefined)
    assert.equal(router.currentRoute.value.matched[0].components.default.name, './views/HomeView.vue')
  }
}
console.log('Company allowlist parsing, login/order guards and default-company redirects passed.')

assert.equal(getDocumentReference('', false), undefined)
assert.equal(getDocumentReference('old reference', false), undefined)
assert.equal(getDocumentReference('  00123456789  ', true), '00123456789')
assert.equal(getDocumentReference('ABC', true), 'ABC')
assert.equal(getDocumentReference('A'.repeat(255), true).length, 255)
for (const value of ['', '   ', 'AB', null, undefined, 'A'.repeat(256)]) {
  assert.throws(() => getDocumentReference(value, true), /3–255 characters/)
}
console.log('Company-managed omission, customer reference validation and leading-zero preservation passed.')

// Notice priority must reflect the action still required, including mixed states.
const noticeFor = (...statuses) => getDocumentNotice(statuses.map((status) => ({ status, isMissing: status === 'missing' })))
assert.match(noticeFor('pending', 'approved', 'missing', 'rejected').description, /rejected/)
assert.match(noticeFor('approved', 'missing', 'pending').description, /need uploading/)
assert.match(noticeFor('pending', 'approved').description, /submitted/)
assert.match(noticeFor('approved', 'approved').description, /approved/)
assert.match(noticeFor().description, /No supporting documents/)
assert.match(noticeFor('unknown').description, /check the status/)
assert.equal(noticeFor('rejected').color, 'error')
console.log('Document notice states and mixed-state priority passed.')

const apiWording = 'API document status description.'
for (const status of ['missing', 'rejected', 'approved']) {
  assert.equal(getDocumentNotice([{ status }], apiWording).description, apiWording)
}
assert.equal(getDocumentNotice([], apiWording).description, apiWording)
assert.match(getDocumentNotice([{ status: 'pending' }, { status: 'approved' }], apiWording).description, /^API document status description\. Please keep an eye on your emails/)
assert.equal(getDocumentNotice([{ status: 'pending' }, { status: 'rejected' }], apiWording).description, apiWording)
console.log('API notice wording and pending-review email reminder passed.')
