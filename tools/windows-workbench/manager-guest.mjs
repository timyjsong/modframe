import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

// Electron hosts the plugin in a separate guest. Playwright's main page does
// not expose its content frame. Limit this test connection to the spawned app.
export async function openManagerGuest(endpoint, pid, title = 'Mod Manager') {
  assert.equal(new URL(endpoint).hostname, '127.0.0.1');
  const socket = new WebSocket(endpoint);
  const requests = new Map();
  const contexts = new Map();
  let sequence = 0;
  function call(method, params = {}, sessionId) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        requests.delete(id);
        reject(new Error('Development guest timed out during ' + method));
      }, 10000);
      requests.set(id, (message) => {
        clearTimeout(timer);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      requests.get(message.id)?.(message);
      requests.delete(message.id);
    } else if (message.method === 'Runtime.executionContextCreated') {
      const context = message.params.context;
      if (context.auxData?.isDefault)
        contexts.set(message.sessionId + ':' + context.id, [message.sessionId, context.id]);
    } else if (message.method === 'Runtime.executionContextDestroyed') {
      contexts.delete(message.sessionId + ':' + message.params.executionContextId);
    }
  });
  async function evaluate([sessionId, contextId], expression) {
    const { result, exceptionDetails } = await call(
      'Runtime.evaluate',
      { contextId, expression, returnByValue: true, awaitPromise: true },
      sessionId,
    );
    if (exceptionDetails) throw new Error('Cannot read the Mod Manager guest control.');
    return result.value;
  }
  try {
    await once(socket, 'open', { signal: AbortSignal.timeout(10000) });
    const { processInfo } = await call('SystemInfo.getProcessInfo');
    assert.ok(
      processInfo.some((p) => p.type === 'browser' && p.id === pid),
      'Unexpected development process.',
    );
    const attached = new Set();
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      const { targetInfos } = await call('Target.getTargets');
      for (const target of targetInfos) {
        if (!['iframe', 'webview', 'page'].includes(target.type) || attached.has(target.targetId))
          continue;
        try {
          const { sessionId } = await call('Target.attachToTarget', {
            targetId: target.targetId,
            flatten: true,
          });
          await call('Runtime.enable', {}, sessionId);
          attached.add(target.targetId);
        } catch {
          /* A guest can be replaced while opening the page. */
        }
      }
      for (const context of contexts.values()) {
        const ready = await evaluate(
          context,
          'document.title === ' + JSON.stringify(title) + ' && (document.documentElement.dataset.managerReady === "true" || !!document.querySelector("#mods .entry"))',
        ).catch(() => false);
        if (ready) {
          const element = (selector) => 'document.querySelector(' + JSON.stringify(selector) + ')';
          return {
            inspect: (callback) => evaluate(context, '(' + callback.toString() + ')()'),
            setInputFiles: async (selector, files) => {
              const { result, exceptionDetails } = await call('Runtime.evaluate', {
                contextId: context[1], expression: element(selector), returnByValue: false,
              }, context[0]);
              assert.ok(!exceptionDetails && result.objectId, 'Development file input is missing.');
              try {
                await call('DOM.setFileInputFiles', { objectId: result.objectId, files }, context[0]);
              } finally {
                await call('Runtime.releaseObject', { objectId: result.objectId }, context[0]);
              }
            },
            screenshot: async () => {
              // A guest click can finish before Electron paints its new page.
              await evaluate(
                context,
                'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
              );
              const { data } = await call('Page.captureScreenshot', { format: 'png' }, context[0]);
              return Buffer.from(data, 'base64');
            },
            viewport: async (width, height) => {
              assert.ok(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0);
              await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, context[0]);
              // Electron's test guest wraps the app in an iframe. CDP resizes
              // the outer target but can leave that frame at its original size.
              // Resize only this owned test frame, never the dashboard's CSS.
              await evaluate(context, `(() => { const frame = window.frameElement; if (frame) { frame.style.width = '${width}px'; frame.style.height = '${height}px'; } })()`);
              await evaluate(context, 'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
              assert.equal(await evaluate(context, 'innerWidth'), width, 'The app iframe must match the test viewport.');
              assert.equal(await evaluate(context, 'innerHeight'), height, 'The app iframe must match the test viewport.');
            },
            hover: async (selector) => {
              const point = await evaluate(context, '(() => { const el = ' + element(selector) + '; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()');
              await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point }, context[0]);
            },
            click: async (selector) => {
              const deadline = Date.now() + 10000;
              while (Date.now() < deadline) {
                const ready = await evaluate(
                  context,
                  '(() => { const el = ' +
                    element(selector) +
                    '; return !!el && !el.disabled && el.getClientRects().length > 0; })()',
                );
                if (ready) return evaluate(context, element(selector) + '.click()');
                await delay(50);
              }
              throw Error('Mod Manager control was not ready: ' + selector);
            },
            text: (selector) => evaluate(context, element(selector) + '.textContent'),
            checked: (selector) => evaluate(context, element(selector) + '.checked'),
            fill: (selector, value) =>
              evaluate(context, element(selector) + '.value = ' + JSON.stringify(value)),
            count: (selector) =>
              evaluate(
                context,
                'document.querySelectorAll(' + JSON.stringify(selector) + ').length',
              ),
            attribute: (selector, name) =>
              evaluate(context, element(selector) + '.getAttribute(' + JSON.stringify(name) + ')'),
            // Exercise the app protocol through the guest's own parent transport.
            // Never change native layout state through the debugging connection.
            requestDisplayMode: (mode) => {
              assert.ok(['inline', 'fullscreen'].includes(mode));
              return evaluate(context, '(' + (function (mode) {
                const id = 'sidebar-test-' + crypto.randomUUID();
                return new Promise((resolve, reject) => {
                  function onMessage(event) {
                    if (event.source !== window.parent || event.data?.id !== id) return;
                    clearTimeout(timer);
                    window.removeEventListener('message', onMessage);
                    resolve({ result: event.data.result, error: event.data.error });
                  }
                  const timer = setTimeout(() => {
                    window.removeEventListener('message', onMessage);
                    reject(new Error('The host did not answer the display-mode request.'));
                  }, 7000);
                  window.addEventListener('message', onMessage);
                  window.parent.postMessage({ jsonrpc: '2.0', id, method: 'ui/request-display-mode', params: { mode } }, '*');
                });
              }).toString() + ')(' + JSON.stringify(mode) + ')');
            },
            close: () => socket.close(),
          };
        }
      }
      await delay(250);
    }
    throw new Error('Mod Manager did not render its catalog in the development guest.');
  } catch (error) {
    socket.close();
    throw error;
  }
}
