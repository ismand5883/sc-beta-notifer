const STATUS_URL = "./status.json";

const POLL_INTERVAL = 60000;

const $ = id => document.getElementById(id);

let lastSeenStatus = null;

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function relativeTime(value) {
  if (!value) return "—";

  const seconds = Math.max(
    0,
    Math.floor(
      (Date.now() - new Date(value).getTime()) / 1000
    )
  );

  if (seconds < 60) return "Just now";

  if (seconds < 3600) {
    return `${Math.floor(seconds / 60)} min ago`;
  }

  if (seconds < 86400) {
    return `${Math.floor(seconds / 3600)} hr ago`;
  }

  return `${Math.floor(seconds / 86400)} days ago`;
}

function renderHistory(history) {
  const container = $("history");

  container.replaceChildren();

  if (!Array.isArray(history) || history.length === 0) {
    container.textContent = "No status changes recorded.";
    return;
  }

  for (const item of history.slice(0, 8)) {
    const row = document.createElement("div");

    row.className = "history-row";

    const label = document.createElement("span");

    label.textContent =
      `${item.from.toUpperCase()} → ${item.to.toUpperCase()}`;

    const time = document.createElement("time");

    time.textContent = formatDate(item.at);

    row.append(label, time);

    container.append(row);
  }
}

async function loadStatus(notify = true) {
  try {
    const response = await fetch(
      `${STATUS_URL}?t=${Date.now()}`,
      { cache: "no-store" }
    );

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();

    const status =
      data.enrollment?.status ?? "unknown";

    const titles = {
      available: "Spots may be open!",
      full: "Currently full",
      unknown: "Status unknown"
    };

    $("statusTitle").textContent =
      titles[status] ?? titles.unknown;

    $("statusReason").textContent =
      data.enrollment?.reason ?? "No details available.";

    $("statusPill").textContent =
      status.toUpperCase();

    $("statusPill").className =
      `pill ${
        ["available", "full"].includes(status)
          ? status
          : "unknown"
      }`;

    $("inviteCount").textContent =
      Number.isFinite(data.inviteCount)
        ? data.inviteCount.toLocaleString()
        : "Not found";

    $("lastChecked").textContent =
      relativeTime(data.checkedAt);

    $("updatedAt").textContent =
      `Exact check: ${formatDate(data.checkedAt)}`;

    $("joinButton").href =
      data.testFlightUrl ||
      "https://testflight.apple.com/join/p7hGbZUR";

    renderHistory(data.history);

    if (
      notify &&
      lastSeenStatus &&
      lastSeenStatus !== "available" &&
      status === "available"
    ) {
      await showNotification();
    }

    lastSeenStatus = status;

  } catch (error) {
    $("statusTitle").textContent = "Can't load status";

    $("statusReason").textContent =
      error.message;

    $("statusPill").textContent = "OFFLINE";

    $("statusPill").className = "pill unknown";
  }
}

async function enableNotifications() {
  if (!("Notification" in window)) {
    $("notificationStatus").textContent =
      "Notifications are not supported.";

    return;
  }

  if (!("serviceWorker" in navigator)) {
    $("notificationStatus").textContent =
      "Service workers are not supported.";

    return;
  }

  const permission =
    await Notification.requestPermission();

  updateNotificationStatus();

  if (permission === "granted") {
    $("notificationStatus").textContent =
      "Notifications are enabled on this device.";
  }
}

function updateNotificationStatus() {
  if (!("Notification" in window)) return;

  const permission = Notification.permission;

  if (permission === "granted") {
    $("notificationStatus").textContent =
      "Notifications allowed.";

    $("notificationButton").textContent =
      "Notifications enabled";

  } else if (permission === "denied") {
    $("notificationStatus").textContent =
      "Notifications blocked. Check iOS Settings.";

  } else {
    $("notificationStatus").textContent =
      "Notifications are not enabled.";
  }
}

async function showNotification() {
  if (
    !("Notification" in window) ||
    Notification.permission !== "granted"
  ) {
    return;
  }

  try {
    const registration =
      await navigator.serviceWorker.ready;

    await registration.showNotification(
      "Snapchat Beta may have open spots!",
      {
        body:
          "Enrollment appears to be available. Check TestFlight now!",

        icon: "./icon.svg",

        badge: "./icon.svg",

        tag: "snapchat-beta-available",

        data: {
          url:
            "https://testflight.apple.com/join/p7hGbZUR"
        }
      }
    );

  } catch (error) {
    console.error(
      "Notification failed:",
      error
    );
  }
}

$("refreshButton").addEventListener(
  "click",
  () => loadStatus(false)
);

$("notificationButton").addEventListener(
  "click",
  enableNotifications
);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js")
    .catch(console.error);
}

updateNotificationStatus();

loadStatus(false);

setInterval(
  () => loadStatus(true),
  POLL_INTERVAL
);

document.addEventListener(
  "visibilitychange",
  () => {
    if (!document.hidden) {
      loadStatus(true);
    }
  }
);
