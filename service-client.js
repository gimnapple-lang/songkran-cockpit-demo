"use strict";

const songkranServices = (() => {
  const available = location.hostname === "127.0.0.1" && location.protocol === "http:";
  let handshake;
  let catalogRequest;
  let sequence = 0;
  async function send(method, params, notification = false) {
    const body = { jsonrpc: "2.0", method, params };
    if (!notification) body.id = ++sequence;
    const request = await fetch("/mcp", {
      method: "POST", headers: {
        "Content-Type": "application/json", "Accept": "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-11-25",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(11000),
    });
    if (!request.ok) throw new Error("gateway_unavailable");
    if (notification) return;
    const message = await request.json();
    if (message.id !== body.id || message.error || message.result?.isError) throw new Error("provider_unavailable");
    return message.result;
  }
  async function call(name, target) {
    if (!available) throw new Error("local_gateway_required");
    handshake ??= send("initialize", { protocolVersion: "2025-11-25", capabilities: {},
      clientInfo: { name: "songkran-cockpit", version: "1.1.0" },
    }).then(() => send("notifications/initialized", {}, true)).catch(error => { handshake = null; throw error; });
    await handshake;
    const result = (await send("tools/call", { name, arguments: { target } })).structuredContent;
    if (!result || result.target !== target) throw new Error("target_mismatch");
    return result;
  }
  function catalog() {
    if (!available) throw new Error("local_gateway_required");
    catalogRequest ??= fetch("./service-catalog.json", { signal: AbortSignal.timeout(4500) }).then(response => {
      if (!response.ok) throw new Error("catalog_unavailable");
      return response.json();
    }).catch(error => {
      catalogRequest = null;
      throw error;
    });
    return catalogRequest;
  }
  return { available, call, catalog };
})();
