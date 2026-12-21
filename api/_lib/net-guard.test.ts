import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, test } from 'node:test'
import { BlockedAddressError, DnsError, isPublicAddress, requestPinned, resolvePublic } from './net-guard.ts'

// Every address form from the December 2026 report, plus the usual private ranges.
const blocked = [
  '127.0.0.1',
  '127.255.255.254',
  '10.1.2.3',
  '172.16.0.1',
  '192.168.1.1',
  '100.64.0.1',
  '169.254.169.254',
  '0.0.0.0',
  '192.0.0.1',
  '192.0.2.1',
  '198.18.0.1',
  '198.19.255.255',
  '224.0.0.1',
  '255.255.255.255',
  '::',
  '::1',
  '::ffff:127.0.0.1',
  '::ffff:7f00:1',
  '::ffff:a9fe:a9fe',
  '::ffff:10.0.0.1',
  '::127.0.0.1',
  '64:ff9b::7f00:1',
  '64:ff9b::a9fe:a9fe',
  '64:ff9b:1::7f00:1',
  'fec0::1',
  'fe80::1',
  'fe80::1%eth0',
  'fe90::1',
  'febf::1',
  'fc00::1',
  'fd12:3456::1',
  'ff02::1',
  '2002:7f00:1::1',
  '2002:808:808::1',
  '2001:0:7f00:1::1',
  '2001:db8::1',
  '5f00::1',
  '100::1',
  '[::1]',
  'not-an-ip',
  '',
  '1.2.3',
  '256.1.1.1',
  '1:2:3:4:5:6:7:8:9',
]

const allowed = [
  '8.8.8.8',
  '1.1.1.1',
  '93.184.215.14',
  '2606:4700:4700::1111',
  '2001:4860:4860::8888',
  '2a00:1450:4001:80b::200e',
  '::ffff:8.8.8.8',
  '64:ff9b::808:808',
]

describe('isPublicAddress', () => {
  for (const ip of blocked) test(`blocks ${ip || '(empty)'}`, () => assert.equal(isPublicAddress(ip), false))
  for (const ip of allowed) test(`allows ${ip}`, () => assert.equal(isPublicAddress(ip), true))

  test('blocks mapped and metadata addresses in the form the URL parser produces', () => {
    for (const literal of ['http://[::ffff:127.0.0.1]/', 'http://[::ffff:169.254.169.254]/', 'http://[64:ff9b::127.0.0.1]/']) {
      const host = new URL(literal).hostname
      assert.notEqual(host, literal, 'URL keeps a hostname')
      assert.equal(isPublicAddress(host), false, `${literal} -> ${host}`)
    }
  })
})

describe('resolvePublic', () => {
  test('refuses a name when any DNS answer is private', async () => {
    const lookup = async () => [
      { address: '8.8.8.8', family: 4 },
      { address: '10.0.0.5', family: 4 },
    ]
    await assert.rejects(resolvePublic('mixed.example', lookup), BlockedAddressError)
  })

  test('refuses a name that resolves to a hex mapped address', async () => {
    const lookup = async () => [{ address: '::ffff:7f00:1', family: 6 }]
    await assert.rejects(resolvePublic('mapped.example', lookup), BlockedAddressError)
  })

  test('reports a name with no answers as a DNS error', async () => {
    await assert.rejects(resolvePublic('none.example', async () => []), DnsError)
    await assert.rejects(
      resolvePublic('fail.example', async () => {
        throw new Error('ENOTFOUND')
      }),
      DnsError,
    )
  })

  test('checks IP literals without a lookup', async () => {
    let called = false
    const lookup = async () => {
      called = true
      return []
    }
    assert.deepEqual(await resolvePublic('[2606:4700:4700::1111]', lookup), { address: '2606:4700:4700::1111', family: 6 })
    await assert.rejects(resolvePublic('[::ffff:7f00:1]', lookup), BlockedAddressError)
    assert.equal(called, false)
  })

  test('resolves once, so a rebinding answer is never used', async () => {
    const answers = ['93.184.215.14', '127.0.0.1']
    let calls = 0
    const lookup = async () => [{ address: answers[calls++] ?? '127.0.0.1', family: 4 }]
    const target = await resolvePublic('rebind.example', lookup)
    assert.deepEqual(target, { address: '93.184.215.14', family: 4 })
    assert.equal(calls, 1)
  })
})

describe('requestPinned', () => {
  test('connects to the pinned address and keeps the hostname in the Host header', async () => {
    // A local server stands in for the pinned address. The URL's hostname does not exist,
    // so the request can only succeed by connecting to the address it was given.
    let seenHost: string | undefined
    const server = http.createServer((req, res) => {
      seenHost = req.headers.host
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end('<title>pinned</title>')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const { port } = server.address() as AddressInfo
      const url = new URL(`http://pinned-host.invalid:${port}/`)
      const res = await requestPinned(url, { address: '127.0.0.1', family: 4 }, {
        headers: { 'user-agent': 'test' },
        signal: AbortSignal.timeout(5000),
      })
      assert.equal(res.status, 200)
      assert.equal(res.headers.get('content-type'), 'text/html')
      assert.equal(await new Response(res.body).text(), '<title>pinned</title>')
      assert.equal(seenHost, `pinned-host.invalid:${port}`)
    } finally {
      server.close()
    }
  })
})
