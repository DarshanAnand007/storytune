// Sends one photo and one message to Google Gemini and returns its answer.
const URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
// Tried in this order when one is busy, slow or gives a broken answer.
const TRIES = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];
const TIMEOUT_MS = 15_000;
const GIVE_UP_AFTER_MS = 20_000; // No new try starts after this.

export class AiError extends Error {
  constructor(message, status, tryNext = false) {
    super(message);
    this.status = status;
    this.tryNext = tryNext;
  }
}

/** read turns the answer into its final form, and throws if the answer cannot be used. */
export async function askGemini(key, request, read) {
  const started = Date.now();
  let problem;
  for (const model of TRIES) {
    if (Date.now() - started > GIVE_UP_AFTER_MS) break;
    try {
      const answer = await send(key, model, request);
      try {
        return read(JSON.parse(answer));
      } catch {
        throw new AiError("No good answer came back for this photo. Try again, or try another photo.", 502, true);
      }
    } catch (error) {
      if (!error.tryNext) throw error;
      problem = error;
    }
  }
  throw problem;
}

async function send(key, model, { rules, message, image, schema }) {
  let response, reply;
  try {
    response = await fetch(URL, {
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "Content-Type": "application/json", "x-goog-api-key": key, "Api-Revision": "2026-05-20" },
      body: JSON.stringify({
        model,
        store: false,
        system_instruction: rules,
        generation_config: { thinking_level: "low" },
        input: [
          { type: "text", text: message },
          { type: "image", mime_type: "image/jpeg", data: image },
        ],
        response_format: { type: "text", mime_type: "application/json", schema },
      }),
    });
    reply = await response.json();
  } catch (error) {
    if (error.name === "TimeoutError") throw new AiError("Google took too long. Please try again.", 504, true);
    throw new AiError("Google could not be reached. Please try again.", 502, true);
  }

  if (!response.ok) {
    console.error("Gemini answered", response.status); // Only the number: the text could repeat what was sent.
    const { status } = response;
    if (status === 429) throw new AiError("The free limit is used up for now. Try again in a few minutes.", 429, true);
    if (status >= 500) throw new AiError("Google is very busy. Try again in a minute.", 503, true);
    if (status === 401 || status === 403) throw new AiError("Google did not accept the server's key.", 502);
    throw new AiError("Google could not use this photo. Try another one.", 502);
  }

  return (reply.steps ?? [])
    .filter((step) => step.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");
}
