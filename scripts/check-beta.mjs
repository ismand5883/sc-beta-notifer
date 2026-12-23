import fs from "node:fs/promises";
import path from "node:path";

const SNAPCHAT_URL = "https://www.snapchat.com/beta";

const FALLBACK_TESTFLIGHT =
  "https://testflight.apple.com/join/p7hGbZUR";

const OUTPUT = path.resolve("docs/status.json");

const TIMEOUT = 25000;

async function fetchPage(url) {
  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    TIMEOUT
  );

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; SnapchatBetaMonitor/1.0)",
        "Accept":
          "text/html,application/xhtml+xml"
      }
    });

    return {
      ok: response.ok,
      status: response.status,
      url: response.url,
      html: await response.text()
    };
  } finally {
    clearTimeout(timeout);
  }
}

function extractInviteCount(html) {
  const match = html.match(
    /<span[^>]*data-testid=["']betaSlots["'][^>]*>([\s\S]*?)<\/span>/i
  );

  if (!match) {
    return null;
  }

  const text = match[1]
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&");

  const number = text.match(
    /([\d,]+)\s+Beta invites?/i
  );

  if (!number) {
    return null;
  }

  return Number(number[1].replace(/,/g, ""));
}

function extractTestFlightUrl(html) {
  const match = html.match(
    /https?:\/\/testflight\.apple\.com\/join\/[A-Za-z0-9]+/i
  );

  return match
    ? match[0]
    : FALLBACK_TESTFLIGHT;
}

function classifyTestFlight(html, httpStatus) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .toLowerCase();

  const fullPhrases = [
    "this beta is full",
    "beta is full",
    "this beta is currently full",
    "enrollment is currently full",
    "no longer accepting testers",
    "unable to accept new testers"
  ];

  const availablePhrases = [
    "join the beta",
    "accept invitation",
    "start testing",
    "view in testflight"
  ];

  if (fullPhrases.some(p => text.includes(p))) {
    return {
      status: "full",
      reason: "Apple's page indicates that the beta is full."
    };
  }

  if (availablePhrases.some(p => text.includes(p))) {
    return {
      status: "available",
      reason: "Apple's page contains a recognizable enrollment action."
    };
  }

  if (httpStatus === 404 || httpStatus === 410) {
    return {
      status: "unknown",
      reason: `TestFlight returned HTTP ${httpStatus}.`
    };
  }

  return {
    status: "unknown",
    reason: "Could not confidently determine enrollment status."
  };
}

async function readPrevious() {
  try {
    return JSON.parse(
      await fs.readFile(OUTPUT, "utf8")
    );
  } catch {
    return null;
  }
}

async function main() {
  const previous = await readPrevious();

  const checkedAt = new Date().toISOString();

  let inviteCount = null;

  let testFlightUrl = FALLBACK_TESTFLIGHT;

  let enrollment = {
    status: "unknown",
    reason: "Check has not completed."
  };

  let error = null;

  try {
    const snapchat = await fetchPage(SNAPCHAT_URL);

    if (!snapchat.ok) {
      throw new Error(
        `Snapchat returned HTTP ${snapchat.status}`
      );
    }

    inviteCount = extractInviteCount(snapchat.html);

    testFlightUrl = extractTestFlightUrl(
      snapchat.html
    );

    const apple = await fetchPage(testFlightUrl);

    enrollment = classifyTestFlight(
      apple.html,
      apple.status
    );

  } catch (e) {
    error = e.message;

    enrollment = {
      status: "unknown",
      reason: error
    };
  }

  const previousStatus =
    previous?.enrollment?.status ?? "unknown";

  const changed =
    previousStatus !== enrollment.status;

  const becameAvailable =
    previousStatus !== "available" &&
    enrollment.status === "available";

  const history = Array.isArray(previous?.history)
    ? previous.history
    : [];

  if (changed) {
    history.unshift({
      at: checkedAt,
      from: previousStatus,
      to: enrollment.status
    });
  }

  const result = {
    checkedAt,
    source: SNAPCHAT_URL,
    inviteCount,
    testFlightUrl,
    enrollment,
    previousStatus,
    changed,
    becameAvailable,
    error,
    history: history.slice(0, 50)
  };

  await fs.mkdir(
    path.dirname(OUTPUT),
    { recursive: true }
  );

  await fs.writeFile(
    OUTPUT,
    JSON.stringify(result, null, 2) + "\n"
  );

  console.log(
    JSON.stringify(result, null, 2)
  );
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
