// Talks to this app's own server.
export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.status = status;
  }
}

/** "free" or "paid". When in doubt, the stricter privacy words are used. */
export async function getPlan() {
  try {
    const { plan } = await (await fetch("/api/settings")).json();
    return plan === "paid" ? "paid" : "free";
  } catch {
    return "free";
  }
}

export async function getSuggestions(code, input, signal) {
  let response, answer;
  try {
    response = await fetch("/api/suggest", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", "X-Access-Code": encodeURIComponent(code) },
      body: JSON.stringify(input),
    });
    answer = await response.json();
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError("No connection. Your photo is still here.");
  }
  if (!response.ok) throw new ApiError(answer.error, response.status);
  return answer;
}
