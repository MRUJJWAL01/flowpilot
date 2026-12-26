import { setTimeout as pause } from 'node:timers/promises'

export async function waitUntil(check, description, timeout = 12000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    try { if (await check()) return } catch { /* The page may be changing documents. */ }
    await pause(75)
  }
  throw new Error('Timed out: ' + description)
}
export class BrowserClient {
  constructor(socket) {
    this.socket = socket
    this.sequence = 0
    this.pending = new Map()
    this.listeners = new Map()
    socket.addEventListener('message', ({ data }) => {
      const event = JSON.parse(data)
      if (event.id) {
        const request = this.pending.get(event.id)
        if (!request) return
        this.pending.delete(event.id)
        clearTimeout(request.timer)
        if (event.error) request.reject(new Error('Browser protocol request failed'))
        else request.resolve(event.result)
      } else this.listeners.get(event.method)?.forEach((handler) => handler(event.params))
    })
  }
  static async open(target) {
    const socket = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true })
      socket.addEventListener('error', reject, { once: true })
    })
    const client = new BrowserClient(socket)
    await Promise.all([client.send('Page.enable'), client.send('Runtime.enable'), client.send('Network.enable')])
    return client
  }
  on(method, callback) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set())
    this.listeners.get(method).add(callback)
  }
  send(method, params = {}) {
    const id = ++this.sequence
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('Browser protocol timed out')) }, 15000)
      this.pending.set(id, { resolve, reject, timer })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true })
    if (result.exceptionDetails) throw new Error('Browser evaluation failed')
    return result.result.value
  }
  async navigate(url) {
    const previous = await this.evaluate('performance.timeOrigin')
    const result = await this.send('Page.navigate', { url })
    if (result.errorText) throw new Error('Browser navigation failed')
    if (result.loaderId) await waitUntil(() => this.evaluate('performance.timeOrigin !== ' + previous + ' && document.readyState === "complete"'), 'new browser document')
  }
  async reload() {
    const previous = await this.evaluate('performance.timeOrigin')
    await this.send('Page.reload')
    await waitUntil(() => this.evaluate('performance.timeOrigin !== ' + previous + ' && document.readyState === "complete"'), 'reloaded browser document')
  }
  async text() { return this.evaluate('document.body.innerText') }
  async heading(text) {
    await waitUntil(() => this.evaluate('document.querySelector("h1")?.textContent === ' + JSON.stringify(text)), text + ' heading')
  }
  async fill(selector, value) {
    await this.evaluate('(() => { const input = document.querySelector(' + JSON.stringify(selector) +
      '); if (!input) throw new Error("Missing input"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ' +
      JSON.stringify(value) + '); input.dispatchEvent(new Event("input", {bubbles:true})); input.dispatchEvent(new Event("change", {bubbles:true})); })()')
  }
  async click(selector, text) {
    const position = await this.evaluate('(() => { const controls = [...document.querySelectorAll(' + JSON.stringify(selector) +
      ')]; const input = controls.find((element) => ' + (text ? 'element.textContent.trim() === ' + JSON.stringify(text) + ' && ' : '') +
      'element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0); if(!input) return null; input.scrollIntoView({block:"center"}); const box=input.getBoundingClientRect(); return {x:box.x+box.width/2,y:box.y+box.height/2}; })()')
    if (!position) throw new Error('Missing control: ' + (text || selector))
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...position })
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...position })
  }
  async key(key, keyCode) {
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: keyCode })
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: keyCode })
  }
  async viewport(width) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
  }
  close() { this.socket.close() }
}
