// ============================================================
// DeepSeek Chat Exporter — Microsoft Edge 真实浏览器端到端测试
// 运行方式: node tests/edge-e2e.test.js
// 可选环境变量: HEADLESS=false 可视化观察 Edge 窗口执行过程
// ============================================================

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');

function requirePlaywright() {
  try {
    return require('playwright');
  } catch {
    const globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return require(path.join(globalRoot, 'playwright'));
  }
}

const { chromium } = requirePlaywright();

const EXT_DIR = path.resolve(__dirname, '..');
const SESSION_URL = 'https://chat.deepseek.com/a/chat/s/00000000-0000-4000-8000-000000000001';
const HEADLESS = process.env.HEADLESS !== 'false';

let passed = 0;
let failed = 0;

function check(name, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.error(`  FAIL  ${name}${detail ? ` (${detail})` : ''}`);
  }
}

async function readDownloadText(download) {
  const filePath = await download.path();
  const text = fs.readFileSync(filePath, 'utf8');
  await download.delete().catch(() => {});
  return { filename: download.suggestedFilename(), text };
}

async function reloadPopupForActiveTab(activePage, popupPage) {
  await activePage.bringToFront();
  await popupPage.evaluate(() => location.reload());
  await popupPage.waitForFunction(() => {
    const t = document.getElementById('statusText')?.textContent || '';
    return t && t !== '检测中...' && t !== 'Checking...';
  }, { timeout: 5000 });
}

async function main() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-exporter-edge-e2e-'));
  let ctx;
  let cdp;

  let mode = 'api'; // 'api' | 'dom'

  try {
    ctx = await chromium.launchPersistentContext(userDataDir, {
      channel: 'msedge',
      headless: HEADLESS,
      acceptDownloads: true,
      ignoreDefaultArgs: ['--disable-extensions'],
      args: ['--enable-unsafe-extension-debugging'],
    });

    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://chat.deepseek.com' });

    await ctx.route('https://example.com/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!DOCTYPE html><html><head><title>Example</title></head><body>Not DeepSeek</body></html>',
      })
    );

    await ctx.route('https://chat.deepseek.com/**', (route) => {
      const url = route.request().url();
      if (url.includes('/api/v0/chat/history_messages')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            code: 0,
            data: {
              biz_data: {
                chat_session: {
                  id: '00000000-0000-4000-8000-000000000001',
                  title: 'Edge E2E 测试会话',
                },
                chat_messages: [
                  {
                    message_id: 1,
                    role: 'USER',
                    fragments: [
                      { type: 'REQUEST', content: '请解释一下快速排序的复杂度' },
                      {
                        type: 'FILE',
                        files: [
                          {
                            id: 'img-1',
                            file_name: 'diagram.png',
                            file_size: 2048,
                            is_image: true,
                            width: 800,
                            height: 600,
                            signed_path: '/files/diagram.png',
                            status: 'SUCCESS',
                          },
                        ],
                      },
                    ],
                  },
                  {
                    message_id: 2,
                    role: 'ASSISTANT',
                    thinking_elapsed_secs: 4.2,
                    fragments: [
                      { type: 'THINK', content: '先分析平均和最坏时间复杂度。' },
                      { type: 'RESPONSE', content: '平均时间复杂度为 O(n log n)。\n\n```js\nconsole.log("ok");\n```' },
                    ],
                  },
                ],
              },
            },
          }),
        });
      }

      if (mode === 'dom') {
        return route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: `<!DOCTYPE html>
<html><head><title>DOM 兜底会话 - DeepSeek</title></head>
<body>
  <script>localStorage.removeItem('userToken');</script>
  <div class="_6d215eb ds-scroll-area" style="height:300px;overflow:auto;">
    <div class="_81e7b5e"><div class="_72b6158">DOM 用户提问内容</div></div>
    <div class="_81e7b5e _19d617c">
      <div class="ef46fbc6"><div class="fae5876e">DOM 思考内容</div></div>
      <div class="_72b6158">DOM AI 回复内容</div>
    </div>
  </div>
</body></html>`,
        });
      }

      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!DOCTYPE html>
<html><head><title>Edge E2E 测试会话 - DeepSeek</title></head>
<body>
  <script>localStorage.setItem('userToken', JSON.stringify({ value: 'e2e-mock-token' }));</script>
  <div id="app">DeepSeek Session</div>
</body></html>`,
      });
    });

    cdp = await ctx.browser().newBrowserCDPSession();
    const { id: extId } = await cdp.send('Extensions.loadUnpacked', { path: EXT_DIR });
    assert.ok(extId, 'Extensions.loadUnpacked 未返回扩展 ID');
    console.log(`\n[Edge] 已加载未打包扩展: ${extId} (headless=${HEADLESS})`);

    const pageErrors = [];
    const workPage = await ctx.newPage();
    const popupPage = await ctx.newPage();
    popupPage.on('pageerror', (e) => pageErrors.push(e.message));

    // ---- 1. 扩展弹窗基础加载与图标检查 ----
    console.log('\n[1] 扩展弹窗加载与资源校验');
    await popupPage.goto(`chrome-extension://${extId}/popup.html`);
    const logoLoaded = await popupPage.evaluate(() => {
      const img = document.querySelector('img.brand-logo');
      return !!img && img.complete && img.naturalWidth === 128;
    });
    check('弹窗标题正确', (await popupPage.title()) === 'DeepSeek Chat Exporter');
    check('版本号显示 v2.4.0', (await popupPage.textContent('.ver')) === 'v2.4.0');
    check('新版鲸鱼图标正常加载 (128px)', logoLoaded);
    check('具备下载 MD / 复制 MD / 打印 PDF 按钮',
      (await popupPage.locator('#btnExportMd').count()) === 1 &&
      (await popupPage.locator('#btnCopyMd').count()) === 1 &&
      (await popupPage.locator('#btnExportPdf').count()) === 1
    );
    check('具备 3 个选项开关',
      (await popupPage.locator('#optThinking').count()) === 1 &&
      (await popupPage.locator('#optAiOnly').count()) === 1 &&
      (await popupPage.locator('#optFloating').count()) === 1
    );

    // ---- 2. 非 DeepSeek 页面禁用校验 ----
    console.log('\n[2] 非 chat.deepseek.com 页面禁用校验');
    await workPage.goto('https://example.com/');
    await reloadPopupForActiveTab(workPage, popupPage);
    check('状态显示未匹配页面', (await popupPage.textContent('#statusText')) === '未匹配页面');
    check('导出/复制/PDF/调试按钮均禁用',
      (await popupPage.isDisabled('#btnExportMd')) &&
      (await popupPage.isDisabled('#btnCopyMd')) &&
      (await popupPage.isDisabled('#btnExportPdf')) &&
      (await popupPage.isDisabled('#btnDebug'))
    );

    // ---- 3. API 模式完整导出 Markdown + 真实文件下载 ----
    console.log('\n[3] API 模式：状态识别与真实 .md 文件下载');
    mode = 'api';
    await workPage.goto(SESSION_URL);
    await workPage.waitForTimeout(300);
    await reloadPopupForActiveTab(workPage, popupPage);

    check('状态显示 API 就绪', (await popupPage.textContent('#statusText')) === 'API 就绪');
    check('通道提示为 API 模式', (await popupPage.getAttribute('#channelInfo', 'class')).includes('api'));
    check('导出按钮已启用', !(await popupPage.isDisabled('#btnExportMd')));

    const mdDlPromise = workPage.waitForEvent('download');
    await popupPage.click('#btnExportMd');
    const mdDl = await readDownloadText(await mdDlPromise);

    check('下载文件名符合 .md 规范', /^deepseek_Edge_E2E_测试会话_\d{8}T\d{6}\.md$/.test(mdDl.filename), mdDl.filename);
    check('Markdown 包含标题', mdDl.text.includes('# Edge E2E 测试会话'));
    check('Markdown 包含用户非 TEXT 类型消息', mdDl.text.includes('请解释一下快速排序的复杂度'));
    check('Markdown 包含图片附件', mdDl.text.includes('![diagram.png](https://chat.deepseek.com/files/diagram.png)'));
    check('Markdown 包含思考过程与耗时', mdDl.text.includes('思考 4.2 秒') && mdDl.text.includes('先分析平均和最坏时间复杂度。'));
    check('Markdown 包含 AI 回复与代码块', mdDl.text.includes('平均时间复杂度为 O(n log n)。') && mdDl.text.includes('```js'));

    await popupPage.waitForFunction(() => document.getElementById('result')?.classList.contains('success'));
    const apiResultText = await popupPage.textContent('#resultBody');
    check('弹窗展示用户/AI 消息统计与文件名', apiResultText.includes('已导出 2 条消息（用户 1 / AI 1）') && apiResultText.includes(mdDl.filename));

    // ---- 4. 一键复制 Markdown + 选项过滤（关闭思考 + 仅 AI 回答）+ 持久化 ----
    console.log('\n[4] 复制 Markdown 与过滤开关持久化校验');
    await popupPage.click('#btnCopyMd');
    await popupPage.waitForFunction(() => document.getElementById('statusText')?.textContent === '已复制');
    await workPage.bringToFront();
    const clipFull = await workPage.evaluate(() => navigator.clipboard.readText());
    check('剪贴板完整复制含提问、思考与 AI 回复',
      clipFull.includes('请解释一下快速排序的复杂度') &&
      clipFull.includes('先分析平均和最坏时间复杂度。') &&
      clipFull.includes('平均时间复杂度为 O(n log n)。')
    );

    await popupPage.uncheck('#optThinking');
    await popupPage.check('#optAiOnly');
    await reloadPopupForActiveTab(workPage, popupPage);
    check('选项开关持久化恢复正常',
      !(await popupPage.isChecked('#optThinking')) &&
      (await popupPage.isChecked('#optAiOnly'))
    );

    await popupPage.click('#btnCopyMd');
    await popupPage.waitForFunction(() => document.getElementById('result')?.classList.contains('success'));
    await workPage.bringToFront();
    const clipFiltered = await workPage.evaluate(() => navigator.clipboard.readText());
    check('仅 AI + 关思考过滤生效',
      !clipFiltered.includes('请解释一下快速排序的复杂度') &&
      !clipFiltered.includes('先分析平均和最坏时间复杂度。') &&
      clipFiltered.includes('平均时间复杂度为 O(n log n)。')
    );
    const filteredResult = await popupPage.textContent('#resultBody');
    check('仅 AI 导出提示无误且不误报用户消息缺失',
      filteredResult.includes('已复制 1 条消息到剪贴板（仅 AI 回复）') &&
      !filteredResult.includes('未采集到任何用户消息')
    );

    // 恢复默认开关
    await popupPage.check('#optThinking');
    await popupPage.uncheck('#optAiOnly');

    // ---- 5. 打印 / 导出 PDF 渲染校验 ----
    console.log('\n[5] 打印 / PDF 预览 iframe 生成校验');
    await popupPage.click('#btnExportPdf');
    await popupPage.waitForFunction(() => document.getElementById('result')?.classList.contains('success'));
    await workPage.waitForSelector('#ds-exporter-print-frame', { state: 'attached', timeout: 5000 });
    const printSrcdoc = await workPage.getAttribute('#ds-exporter-print-frame', 'srcdoc');
    check('打印 iframe 注入完整 HTML 与打印白底样式',
      !!printSrcdoc &&
      printSrcdoc.includes('Edge E2E 测试会话') &&
      printSrcdoc.includes('@media print') &&
      printSrcdoc.includes('--bg: #ffffff') &&
      printSrcdoc.includes('平均时间复杂度为 O(n log n)。')
    );

    // ---- 6. 页面内悬浮入口与显示隐藏联动 ----
    console.log('\n[6] 页面右上角悬浮胶囊（Shadow DOM）、登录页隐藏与同步');
    const fabInfo = await workPage.evaluate(() => {
      const root = document.getElementById('ds-exporter-fab-root');
      const sr = root?.shadowRoot;
      const label = sr?.querySelector('.fab-label')?.textContent || '';
      const rect = root?.getBoundingClientRect();
      return { mounted: !!root && !!sr, display: root ? getComputedStyle(root).display : '', label, top: rect ? rect.top : -1 };
    });
    check('页面悬浮胶囊挂载于 Shadow DOM、带「导出」文字且位于右上角可见区',
      fabInfo.mounted && fabInfo.display !== 'none' && fabInfo.label === '导出' && fabInfo.top >= 40 && fabInfo.top <= 90
    );

    const fabDlPromise = workPage.waitForEvent('download');
    await workPage.evaluate(() => {
      const sr = document.getElementById('ds-exporter-fab-root').shadowRoot;
      sr.getElementById('dsFabBtn').click();
      sr.querySelector('[data-act="markdown"]').click();
    });
    const fabDl = await readDownloadText(await fabDlPromise);
    check('悬浮按钮触发真实 .md 下载成功', fabDl.text.includes('# Edge E2E 测试会话'));

    // 测试悬浮面板内快捷过滤芯片（含思考 / 仅 AI）及页面暗色自动识别
    await workPage.evaluate(() => {
      document.body.style.backgroundColor = '#181a20';
      const sr = document.getElementById('ds-exporter-fab-root').shadowRoot;
      sr.getElementById('dsFabBtn').click(); // 打开面板同时触发 syncThemeAndState
    });
    const fabThemeAndChips = await workPage.evaluate(() => {
      const sr = document.getElementById('ds-exporter-fab-root').shadowRoot;
      const isDark = sr.getElementById('dsWrap').classList.contains('dark');
      const tOn = sr.getElementById('dsChipThink').classList.contains('on');
      const aOff = !sr.getElementById('dsChipAi').classList.contains('on');
      sr.getElementById('dsChipAi').click();
      const aOn = sr.getElementById('dsChipAi').classList.contains('on');
      sr.getElementById('dsChipAi').click(); // 还原
      sr.getElementById('dsFabBtn').click(); // 关闭面板
      document.body.style.backgroundColor = '';
      return { isDark, tOn, aOff, aOn };
    });
    check('悬浮面板自动适配深色网页背景且快捷过滤芯片可切换',
      fabThemeAndChips.isDark && fabThemeAndChips.tOn && fabThemeAndChips.aOff && fabThemeAndChips.aOn
    );

    await popupPage.uncheck('#optFloating');
    await workPage.waitForFunction(() => getComputedStyle(document.getElementById('ds-exporter-fab-root')).display === 'none');
    check('弹窗关闭开关后立即隐藏页面悬浮按钮', true);

    await reloadPopupForActiveTab(workPage, popupPage);
    check('重新打开弹窗同步读取到悬浮按钮已隐藏状态', !(await popupPage.isChecked('#optFloating')));
    await popupPage.check('#optFloating');
    await workPage.waitForFunction(() => getComputedStyle(document.getElementById('ds-exporter-fab-root')).display === 'block');
    check('弹窗重新开启开关后悬浮按钮恢复显示', true);

    await workPage.goto('https://chat.deepseek.com/sign_in');
    await workPage.waitForTimeout(250);
    const hiddenOnSignIn = await workPage.evaluate(() => getComputedStyle(document.getElementById('ds-exporter-fab-root')).display === 'none');
    check('登录页 (/sign_in) 自动隐藏悬浮按钮', hiddenOnSignIn);
    await workPage.goto(SESSION_URL);
    await workPage.waitForTimeout(250);
    await reloadPopupForActiveTab(workPage, popupPage);

    // ---- 7. 调试原始数据 JSON 下载 ----
    console.log('\n[7] 导出原始数据（排查用）真实 JSON 下载');
    const dbgDlPromise = workPage.waitForEvent('download');
    await popupPage.click('#btnDebug');
    const dbgDl = await readDownloadText(await dbgDlPromise);
    check('调试文件名符合规范', /^deepseek_debug_\d{8}T\d{6}\.json$/.test(dbgDl.filename), dbgDl.filename);
    const dbgJson = JSON.parse(dbgDl.text);
    check('调试 JSON 版本与消息数正确', dbgJson.exporterVersion === '2.4.0' && dbgJson.messageCount === 2);
    check('调试 JSON 记录角色序列', JSON.stringify(dbgJson.rolesInOrder) === JSON.stringify(['USER', 'ASSISTANT']));

    // ---- 8. DOM 兜底模式测试 ----
    console.log('\n[8] DOM 兜底模式采集与降级提示');
    mode = 'dom';
    await workPage.goto(SESSION_URL);
    await workPage.waitForTimeout(300);
    await reloadPopupForActiveTab(workPage, popupPage);

    check('状态显示 DOM 模式', (await popupPage.textContent('#statusText')) === 'DOM 模式');
    check('通道提示为 DOM 警告态', (await popupPage.getAttribute('#channelInfo', 'class')).includes('dom'));

    const domDlPromise = workPage.waitForEvent('download');
    await popupPage.click('#btnExportMd');
    const domDl = await readDownloadText(await domDlPromise);
    check('DOM 模式导出包含用户与 AI 消息', domDl.text.includes('DOM 用户提问内容') && domDl.text.includes('DOM AI 回复内容'));
    check('DOM 模式导出包含思考内容', domDl.text.includes('DOM 思考内容'));
    await popupPage.waitForFunction(() => document.getElementById('result')?.classList.contains('warn'));
    check('DOM 模式弹窗提示 warn 状态', (await popupPage.getAttribute('#result', 'class')).includes('warn'));

    // ---- 9. 浅色 / 深色模式与布局溢出校验 ----
    console.log('\n[9] 浅色 / 深色主题适配与无溢出校验');
    await popupPage.emulateMedia({ colorScheme: 'light' });
    const lightBg = await popupPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await popupPage.emulateMedia({ colorScheme: 'dark' });
    const darkBg = await popupPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const overflow = await popupPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    check('浅色/深色模式背景色正常切换', lightBg !== darkBg, `light=${lightBg}, dark=${darkBg}`);
    check('弹窗无横向滚动溢出', !overflow);
    check('弹窗运行期间无 JS 异常', pageErrors.length === 0, pageErrors.join('; '));

    console.log(`\n结果: ${passed} 通过 / ${failed} 失败\n`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    if (cdp) await cdp.detach().catch(() => {});
    if (ctx) {
      for (const p of ctx.pages()) await p.close().catch(() => {});
      await Promise.race([ctx.close(), new Promise((r) => setTimeout(r, 3000))]);
    }
    try { fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
}

main().catch((err) => {
  console.error('E2E 执行异常:', err);
  process.exit(1);
});
