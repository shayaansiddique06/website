/* Two read-only tools for AI agents working in the browser (WebMCP): search_site and ask_site.
   They call the same public /ploy-ai/ addresses other agents use, and match the tools on the
   Ploy pages. Browsers without WebMCP skip this file; nothing on the page changes. */
(function () {
  var current = window.toolManager;
  var early = document.modelContext || navigator.modelContext;
  var isCurrent = !!current && typeof current.registerTool === "function";
  var manager = isCurrent ? current : early;
  if (!manager || typeof manager.registerTool !== "function") return;
  if (window.__ployWebMcpRegistered) return;
  window.__ployWebMcpRegistered = true;

  function readJson(res) {
    return res.json().catch(function () { return { error: "unavailable" }; });
  }

  var tools = [
    {
      name: "search_site",
      description: "Search the Millennium Research website. Returns the most relevant passages with their page URLs and relevance scores. Use it to find what the site says about a topic; it does not write an answer.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "What to look for, in plain words.", minLength: 1, maxLength: 500 }
        },
        required: ["query"]
      },
      execute: function (input) {
        var q = String((input && input.query) || "").slice(0, 500);
        return fetch("/ploy-ai/search?source=webmcp&limit=5&q=" + encodeURIComponent(q), {
          headers: { Accept: "application/json" }
        }).then(readJson);
      }
    },
    {
      name: "ask_site",
      description: "Ask a question about Millennium Research. Answers from the website's own pages, with source URLs. Pass the returned conversationId to ask a follow-up.",
      inputSchema: {
        type: "object",
        properties: {
          question: { type: "string", description: "The question, in plain words.", minLength: 1, maxLength: 2000 },
          conversationId: { type: "string", description: "Optional id returned by an earlier ask_site call." }
        },
        required: ["question"]
      },
      execute: function (input) {
        var body = {
          message: String((input && input.question) || "").slice(0, 2000),
          source: "webmcp"
        };
        if (input && typeof input.conversationId === "string") body.conversationId = input.conversationId;
        return fetch("/ploy-ai/ask?source=webmcp", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(body)
        }).then(readJson);
      }
    }
  ];

  var controller = typeof AbortController === "function" ? new AbortController() : null;
  tools.forEach(function (tool) {
    var definition = { name: tool.name, annotations: { readOnlyHint: true }, execute: tool.execute };
    if (isCurrent) {
      definition.naturalLanguageProperties = {
        description: tool.description,
        inputSchema: tool.inputSchema,
        outputSchema: { type: "object" }
      };
    } else {
      definition.description = tool.description;
      definition.inputSchema = tool.inputSchema;
    }
    try {
      var result = controller
        ? manager.registerTool(definition, { signal: controller.signal })
        : manager.registerTool(definition);
      if (result && typeof result.catch === "function") result.catch(function () {});
    } catch (e) { /* the page works without it */ }
  });

  window.addEventListener("pagehide", function (event) {
    if (!event.persisted && controller) controller.abort();
  });
})();
