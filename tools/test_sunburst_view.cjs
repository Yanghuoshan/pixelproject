'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { test } = require('node:test');

const templatePath = path.join(__dirname, 'sunburst_view.html');
const marker = '__ATELIER_DATA__';
const template = fs.existsSync(templatePath) ? fs.readFileSync(templatePath, 'utf8') : '';

function loadChromium() {
  try { return require('playwright').chromium; } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
  }
  const cli = process.env.PATH.split(path.delimiter).map(dir => path.join(dir, 'playwright-cli')).find(file => fs.existsSync(file));
  assert.ok(cli, '本测试需要 Playwright 或提供 Playwright 的 playwright-cli');
  return createRequire(fs.realpathSync(cli))('playwright').chromium;
}

const option = (label, ...layers) => ({ label, layers });
const data = {
  canvas: [256, 256], anchor: [128, 241], model: 'gpt-image-2.6-sunburst',
  default: { outer: 'field', ornament: 'ribbon' },
  slots: {
    outer: { label: '外套', options: { none: option('只穿内搭'), field: option('重装外套', 'field'), flight: option('短款飞行夹克', 'flight') } },
    ornament: { label: '头饰', options: { none: option('无头饰'), ribbon: option('紫缎耳结', 'ribbon'), clip: option('青色发扣', 'clip') } }
  },
  // Deliberately interleave slots to distinguish manifest order from slot order.
  order: ['base', 'field', 'ribbon', 'flight', 'clip']
};
const colors = { base: [1, 2, 3], field: [50, 60, 70], ribbon: [100, 110, 120], flight: [130, 140, 150], clip: [180, 190, 200] };

function verifyTemplate() {
  assert.equal(template.split(marker).length - 1, 1, '模板必须含唯一的数据占位符');
}

async function pixel(page, x, y) {
  return page.locator('#sprite').evaluate((canvas, [x, y]) => [...canvas.getContext('2d').getImageData(x, y, 1, 1).data], [x, y]);
}

test('独立离线模板只需要注入一次清单', verifyTemplate);

test('文档内联空站点图标，不依赖 favicon.ico', () => {
  const head = template.split('</head>')[0];
  assert.ok(/<link\s+rel="icon"\s+href="data:,"\s*>/.test(head));
});

test('页脚可直接打开同目录下的离线制作流程', () => {
  const footer = template.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/)?.[1] ?? '';
  assert.ok(/<a\b[^>]*\bhref="workflow\.html"[^>]*>制作流程与检查<\/a>/.test(footer));
});

test('真实浏览器：九套组合、整数缩放、移动视口及带 Alpha 的下载', async () => {
  verifyTemplate();
  const chromium = loadChromium();
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1260, height: 900 }, acceptDownloads: true });
    const errors = [], external = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => { if (/^https?:/.test(req.url())) external.push(req.url()); });
    const images = await page.evaluate(colors => Object.fromEntries(Object.entries(colors).map(([id, rgb]) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = `rgb(${rgb.join(',')})`;
      ctx.fillRect(20, 20, 2, 2);
      ctx.fillRect(40 + Object.keys(colors).indexOf(id), 40, 1, 1);
      return [id, canvas.toDataURL()];
    })), colors);
    await page.setContent(template.replace(marker, JSON.stringify({ ...data, images })));
    const download = page.getByRole('button', { name: '下载透明 PNG' });
    await page.waitForFunction(() => document.querySelector('#download')?.disabled === false);
    assert.deepEqual(await pixel(page, 20, 20), [...colors.ribbon, 255]);
    const opaque = id => [...colors[id], 255], clear = [0, 0, 0, 0];
    for (const [outer, coat] of Object.entries(data.slots.outer.options)) {
      await page.getByRole('radio', { name: coat.label, exact: true }).check();
      for (const [ornament, item] of Object.entries(data.slots.ornament.options)) {
        await page.getByRole('radio', { name: item.label, exact: true }).check();
        const ids = data.order.filter(id => ['base', outer, ornament].includes(id));
        assert.deepEqual(await pixel(page, 20, 20), opaque(ids.at(-1)));
        for (const [index, id] of Object.keys(colors).entries()) {
          assert.deepEqual(await pixel(page, 40 + index, 40), ids.includes(id) ? opaque(id) : clear);
        }
      }
    }
    for (const label of ['浅色', '深色', '棋盘格']) {
      const button = page.getByRole('button', { name: label, exact: true });
      await button.click();
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
      assert.deepEqual(await pixel(page, 0, 0), clear);
    }
    for (const [name, expected] of [['1× 原像素', 256], ['2× 放大', 512]]) {
      await page.getByRole('button', { name, exact: true }).click();
      assert.equal((await page.locator('#sprite').boundingBox()).width, expected);
    }
    await page.setViewportSize({ width: 350, height: 720 });
    await page.getByRole('button', { name: '2× 放大', exact: true }).click();
    assert.equal((await page.locator('#sprite').boundingBox()).width, 512);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const pendingDownload = page.waitForEvent('download');
    await download.click();
    const saved = await pendingDownload, chunks = [];
    for await (const chunk of await saved.createReadStream()) chunks.push(chunk);
    const png = Buffer.concat(chunks);
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.ok(saved.suggestedFilename().endsWith('.png'));
    const savedPixels = await page.evaluate(async url => {
      const image = new Image(); image.src = url; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
      return [image.width, image.height, ...ctx.getImageData(0, 0, 1, 1).data, ...ctx.getImageData(20, 20, 1, 1).data];
    }, 'data:image/png;base64,' + png.toString('base64'));
    assert.deepEqual(savedPixels, [256, 256, ...clear, ...opaque('clip')]);
    assert.deepEqual(external, []); assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
