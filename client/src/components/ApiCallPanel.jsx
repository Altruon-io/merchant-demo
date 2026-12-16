/**
 * ApiCallPanel — the educational "View API call" drawer of the /ecom storefront.
 *
 * Shows the exact session-creation call our backend made to Altruon (the
 * server echoes the body it posted and Altruon's answer), and lets the
 * presenter edit the body and re-create the session: change a price, a
 * quantity, the tax, the currency, drop `paymentMethod`… and watch the
 * checkout rebuild from it — or see Altruon's validation error.
 *
 * The secret key never reaches the browser: it is shown masked, and added
 * by the demo backend.
 */

import React, { useEffect, useState } from "react";
import "./ApiCallPanel.css";

/** JSON → HTML with token colors. Input is escaped first, so this is XSS-safe. */
function highlightJson(value) {
  const json = JSON.stringify(value, null, 2) ?? "";
  const escaped = json.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return escaped.replace(
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(\.\d+)?([eE][+-]?\d+)?)/g,
    (match) => {
      let cls = "json-number";
      if (match.startsWith('"')) cls = match.endsWith(":") ? "json-key" : "json-string";
      else if (match === "true" || match === "false") cls = "json-boolean";
      else if (match === "null") cls = "json-null";
      return `<span class="${cls}">${match}</span>`;
    }
  );
}

function CopyButton({ value }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="api-btn ghost"
      onClick={() => {
        navigator.clipboard?.writeText(JSON.stringify(value, null, 2));
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

export default function ApiCallPanel({
  open,
  onClose,
  apiBaseUrl,
  request,
  response,
  failed,
  edited,
  busy,
  onSend,
  onReset,
}) {
  const [tab, setTab] = useState("request");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [parseError, setParseError] = useState(null);

  // A new call landed: leave edit mode and show it.
  useEffect(() => {
    setEditing(false);
    setParseError(null);
  }, [request]);

  // Show the error answer right away when a call fails.
  useEffect(() => {
    if (failed) setTab("response");
  }, [failed, response]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const startEditing = () => {
    setDraft(JSON.stringify(request ?? {}, null, 2));
    setParseError(null);
    setTab("request");
    setEditing(true);
  };

  const send = () => {
    let parsed;
    try {
      parsed = JSON.parse(draft);
    } catch (e) {
      setParseError(`Invalid JSON: ${e.message}`);
      return;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      setParseError("The body must be a JSON object.");
      return;
    }
    onSend(parsed);
  };

  return (
    <div className="api-panel-backdrop" onClick={onClose}>
      <aside
        className="api-panel"
        role="dialog"
        aria-label="Session creation API call"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="api-panel-head">
          <div>
            <h3>Session creation call</h3>
            <p>
              Server to server, with your <strong>secret key</strong>. Altruon computes the amount
              from <code>basketItems</code> and <code>tax</code>.
            </p>
          </div>
          <button type="button" className="api-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="api-endpoint">
          <span className="api-method">POST</span>
          <span className="api-url">{(apiBaseUrl || "https://{your-site}.api.altruon.io") + "/api/session/v1/create"}</span>
        </div>
        <div className="api-headers">
          <div>
            <span>Content-Type:</span> application/json
          </div>
          <div>
            <span>x-secret-key:</span> sk_••••••••••••
          </div>
        </div>

        <div className="api-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "request"}
            className={tab === "request" ? "active" : ""}
            onClick={() => setTab("request")}
          >
            Request{edited && <span className="api-pill">edited</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "response"}
            className={tab === "response" ? "active" : ""}
            onClick={() => setTab("response")}
            disabled={editing}
          >
            Response
            {response && <span className={`api-pill ${failed ? "error" : "ok"}`}>{failed ? "error" : "200"}</span>}
          </button>
        </div>

        <div className="api-body">
          {tab === "request" && editing && (
            <>
              <textarea
                className="api-editor"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setParseError(null);
                }}
                spellCheck={false}
                autoFocus
              />
              {parseError && <div className="api-error">{parseError}</div>}
            </>
          )}
          {tab === "request" && !editing && (
            request ? (
              <pre className="api-code" dangerouslySetInnerHTML={{ __html: highlightJson(request) }} />
            ) : (
              <p className="api-empty">Creating the session…</p>
            )
          )}
          {tab === "response" && (
            response ? (
              <pre className="api-code" dangerouslySetInnerHTML={{ __html: highlightJson(response) }} />
            ) : (
              <p className="api-empty">No response yet.</p>
            )
          )}
        </div>

        <footer className="api-panel-foot">
          {editing ? (
            <>
              <button type="button" className="api-btn" onClick={send} disabled={busy}>
                {busy ? "Sending…" : "Send & reload checkout"}
              </button>
              <button type="button" className="api-btn ghost" onClick={() => setEditing(false)} disabled={busy}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button type="button" className="api-btn" onClick={startEditing} disabled={!request || busy}>
                Edit request
              </button>
              {tab === "request" && request && <CopyButton value={request} />}
              {tab === "response" && response && <CopyButton value={response} />}
              {edited && (
                <button type="button" className="api-btn ghost" onClick={onReset} disabled={busy}>
                  Reset to default
                </button>
              )}
            </>
          )}
        </footer>
        <p className="api-footnote">
          Shopper details (name, email, address) are added later from the browser with{" "}
          <code>altruon.setCustomer()</code> and <code>altruon.setAddresses()</code>, just before payment.
        </p>
      </aside>
    </div>
  );
}
