// Run with node tools/test_pixel256.cjs after building the 256 px wardrobe.
// Read only the delivered files, independently of the generator and its masks.
'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {PNG} = require('pngjs')

const root = path.join(__dirname, '..', 'wardrobe-256')
const read = file => fs.readFileSync(path.join(root, file))
const size = 256
const manifest = JSON.parse(read('parts.json'))
const {layers, slots, presets, requires = {}} = manifest
const html = read('index.html').toString('utf8')
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
const embedded = scripts.find(([, attrs]) => /\bid=["']assets["']/.test(attrs))
assert(embedded, 'Missing #assets JSON')
const {images, ...metadata} = JSON.parse(embedded[2])
assert.deepEqual(metadata, manifest, 'Viewer and parts.json disagree')
assert.deepEqual(manifest.canvas, [size, size])
assert.deepEqual(Object.keys(images).sort(), layers.map(l => l.id).sort())
const viewCode = scripts.find(([, , code]) => /^\s*function visibleHeight\s*\(/.test(code))
assert(viewCode, 'Missing viewer layer selection function')
const viewHeight = new Function(viewCode[2] + '\nreturn visibleHeight')()

const names = Object.keys(slots)
function checkNames(ids) {
  assert.equal(new Set(ids).size, ids.length, 'Duplicate slot')
  for (const id of ids) assert(names.includes(id), 'Unknown slot ' + id)
}
for (const [child, parents] of Object.entries(requires)) checkNames([child, ...parents])
for (const name of ['base', 'light', 'casual', 'original']) assert(Array.isArray(presets[name]), name)
assert(layers.some(l => l.slot === 'body'))
for (const slot of names) assert(layers.some(l => l.slot === slot), 'Unused slot ' + slot)

function decode(bytes, label) {
  const {width, height, data} = PNG.sync.read(bytes)
  assert.equal(width, size, label)
  assert.equal(height, size, label)
  const pixels = new Uint32Array(size * size)
  let count = 0
  for (let i = 0; i < pixels.length; i++) {
    const alpha = data[4 * i + 3]
    if (alpha === 0) continue
    assert.equal(alpha, 255, label + ' has partial transparency at pixel ' + i)
    pixels[i] = data.readUInt32BE(4 * i)
    count++
  }
  assert(count > 0 && count < pixels.length, label + ' missing art or transparency')
  return pixels
}

// Store only opaque pixels, in ascending row order for clipping at boot tops.
const art = layers.map(layer => {
  const {id, file, slot, hideWhen = [], clipWhen = {}} = layer
  if (slot !== 'body') checkNames([slot])
  checkNames(hideWhen)
  checkNames(Object.keys(clipWhen))
  for (const y of Object.values(clipWhen)) assert(Number.isInteger(y) && y >= 0 && y <= size)
  const bytes = read(file)
  assert(bytes.equals(Buffer.from(images[id], 'base64')), 'Stale embedded PNG ' + file)
  const pixels = decode(bytes, file)
  const opaque = []
  pixels.forEach((value, i) => { if (value) opaque.push(i) })
  return {layer, pixels, opaque: Uint32Array.from(opaque)}
})

function valid(active) {
  for (const id of active) {
    if (requires[id]?.some(parent => !active.has(parent))) return false
  }
  return true
}

function height(layer, active) {
  if (layer.slot !== 'body' && !active.has(layer.slot)) return 0
  if (layer.hideWhen?.some(id => active.has(id))) return 0
  let h = size
  for (const [id, y] of Object.entries(layer.clipWhen || {})) {
    if (active.has(id)) h = Math.min(h, y)
  }
  return h
}

// The padded silhouette prevents flood fill from wrapping at row boundaries.
const stride = size + 2
const silhouette = new Uint8Array(stride * stride)
const padded = Uint32Array.from({length: size * size}, (_, i) => i + 2 * (i >> 8) + stride + 1)
function compose(active, rgba) {
  silhouette.fill(0)
  for (const {layer, pixels, opaque} of art) {
    const h = height(layer, active)
    assert.equal(viewHeight(layer, active), h, 'Viewer rule differs for ' + layer.id)
    if (!h) continue
    const limit = size * h
    for (let j = 0; j < opaque.length && opaque[j] < limit; j++) {
      const i = opaque[j]
      silhouette[padded[i]] = 1
      if (rgba) rgba[i] = pixels[i]
    }
  }
}

// Diagonal strokes count as connected. Report locations before failing so
// neighboring pixels can be checked against the current fixed-pose silhouette.
const adjacent = [-stride - 1, -stride, -stride + 1, -1, 1, stride - 1, stride, stride + 1]
const queue = new Uint32Array(size * size)
function position(i) { return '(' + (i % stride - 1) + ',' + (Math.floor(i / stride) - 1) + ')' }
function inspect() {
  const pieces = []
  const holes = []
  const a = silhouette
  for (let i = stride + 1; i < a.length - stride - 1; i++) {
    if (!a[i] && a[i-1] && a[i+1] && a[i-stride] && a[i+stride]) holes.push(position(i))
    if (a[i] !== 1) continue
    a[i] = 2
    queue[0] = i
    let length = 1
    for (let j = 0; j < length; j++) {
      for (let d = 0; d < adjacent.length; d++) {
        const k = queue[j] + adjacent[d]
        if (a[k] !== 1) continue
        a[k] = 2
        queue[length++] = k
      }
    }
    pieces.push({start: position(i), area: length})
  }
  assert(pieces.length, 'Empty outfit')
  pieces.sort((a, b) => b.area - a.area)
  const detached = pieces.slice(1).map(p => p.area + 'px@' + p.start)
  return {detached, holes}
}

const samples = items => [items.length, ...items.slice(0, 3)].join(' ')
const summary = ({detached, holes}) =>
  'detached ' + samples(detached) + ' | 1px holes ' + samples(holes)

for (const [name, ids] of Object.entries(presets)) {
  checkNames(ids)
  const active = new Set(ids)
  assert(valid(active), 'Unmet preset dependency in ' + name)
  const pixels = new Uint32Array(size * size)
  compose(active, pixels)
  const expected = decode(read(name + '.png'), name)
  const diff = pixels.findIndex((value, i) => value !== expected[i])
  if (diff !== -1) assert.fail(name + ' differs at ' + position(padded[diff]))
  console.log(name + ' matched | ' + summary(inspect()))
}

let tested = 0, detached = 0, holes = 0
const examples = {detached: {count: 0}, holes: {count: 0}}
for (let bits = 0; bits < 2 ** names.length; bits++) {
  const active = new Set(names.filter((_, i) => bits & (1 << i)))
  if (!valid(active)) continue
  compose(active)
  const report = inspect()
  tested++
  if (report.detached.length) detached++
  if (report.holes.length) holes++
  for (const key of Object.keys(examples)) {
    if (report[key].length > examples[key].count) {
      examples[key] = {
        count: report[key].length,
        line: 'Review [' + [...active].join(',') + '] ' + summary(report)
      }
    }
  }
}
console.log(art.length + ' layers, ' + tested + ' valid outfits checked. ' +
  detached + ' with detached pieces, ' + holes + ' with 1px holes.')
for (const line of new Set(Object.values(examples).map(e => e.line))) {
  if (line) console.log(line)
}

// Anchor and seam regression tests use canvas coordinates, independent of
// the generator's profile curves. Check coverage, not one specific palette.
const byId = Object.fromEntries(art.map(a => [a.layer.id, a.pixels]))
const offset = (x,y) => y*size + x
function overlap(a,b,x1,y1,x2,y2,minimum) {
  let count = 0
  for (let y=y1; y<=y2; y++) for (let x=x1; x<=x2; x++) {
    const i=offset(x,y)
    if (byId[a][i] && byId[b][i]) count++
  }
  assert(count>=minimum, a+' / '+b+' seam too small: '+count)
}
overlap('shirt','body',125,53,133,58,35)
for (let y=75; y<=129; y++) {
  overlap('coat','shirt',107,y,115,y,1)
  overlap('coat','shirt',129,y,136,y,1)
}
overlap('coat','shirt',130,84,135,124,140)
overlap('armor','coat',139,63,148,80,135)
overlap('gloveL','coat',101,120,107,127,36)
overlap('gloveR','coat',145,120,152,128,48)
overlap('bootL','body',114,149,124,151,29)
overlap('bootR','body',128,150,138,151,19)
for (let x=110; x<=144; x++){
  const i=offset(x,151)
  if (byId.body[i]) assert(byId.bootL[i]||byId.bootR[i], 'Uncovered boot seam at x='+x)
}
const strip = PNG.sync.read(read(manifest.strip.file))
assert.equal(strip.width,manifest.strip.frames.length*size)
assert.equal(strip.height,size)
for (const [n,key] of manifest.strip.frames.entries()){
  const preset = PNG.sync.read(read(key+'.png'))
  let bottom=-1
  for (let y=0; y<size; y++){
    const begin=(y*strip.width+n*size)*4
    const row=strip.data.subarray(begin,begin+size*4)
    assert(row.equals(preset.data.subarray(y*size*4,(y+1)*size*4)),key+' atlas mismatch')
    if (row.some(Boolean)) bottom=y
  }
  assert.equal(bottom+1,manifest.footAnchor[1],key+' ground contact')
}
assert.equal(detached,0,'Detached component in at least one outfit')
assert.equal(holes,0,'New pinhole in at least one outfit')
console.log('Garment seams, sprite frames and ground contact matched.')

